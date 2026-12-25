import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Razorpay from 'razorpay';
import QRCode from 'qrcode';
import multer from 'multer';

import { config, getPublicFeatureFlags } from './src/config.js';
import { DEFAULT_EMISSION_FACTORS, UNIT_CONVERSIONS } from './src/data/emissionFactors.js';
import { INDIA_COMPLIANCE_RULES } from './src/data/indiaCompliance.js';
import { INTERNATIONAL_COMPLIANCE_FRAMEWORKS } from './src/data/internationalCompliance.js';
import { calculateEmission, convertUnit, summarizeEmissions } from './src/engines/carbonEngine.js';
import { assessPlantCompliance } from './src/engines/complianceEngine.js';
import { processUploadedDocument } from './src/engines/ocrEngine.js';
import {
  cleanText,
  createRateLimiter,
  documentUpload,
  escapeHtml,
  isValidBaseUrl,
  isValidEmail,
  safeUrl,
  timingSafeEqualHex,
  validateUuid
} from './src/middleware/security.js';
import {
  requireRole,
  requireUser,
  resolveUserRole,
  supabaseAdmin,
  supabasePublic,
  writeAuditLog
} from './src/services/supabase.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

// Strict security headers; allows local assets, QR data URIs, and Google Fonts
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", 'https://checkout.razorpay.com'],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      imgSrc: ["'self'", 'data:', 'blob:'],
      connectSrc: ["'self'", 'https://api.razorpay.com'],
      frameSrc: ["'self'", 'https://api.razorpay.com', 'https://checkout.razorpay.com'],
      objectSrc: ["'none'"],
      frameAncestors: ["'self'", 'https://*.google.com', 'https://*.run.app']
    }
  },
  crossOriginEmbedderPolicy: false,
  frameguard: false // Required for AI Studio iframe preview
}));

app.use(morgan('tiny'));

// Capture raw body strictly for Razorpay webhook HMAC verification BEFORE JSON parsing
app.post(
  '/api/payments/webhook',
  express.raw({ type: 'application/json', limit: '512kb' }),
  async (req, res) => {
    if (!config.razorpay.webhookReady) {
      return res.status(503).json({ error: 'Payment webhook secret is not configured.' });
    }
    const sig = String(req.headers['x-razorpay-signature'] || '');
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
    if (!rawBody.length || !sig) {
      return res.status(400).json({ error: 'Missing webhook payload or signature.' });
    }
    const expected = crypto
      .createHmac('sha256', config.razorpay.webhookSecret)
      .update(rawBody)
      .digest('hex');

    if (!timingSafeEqualHex(expected, sig)) {
      return res.status(400).json({ error: 'Invalid webhook signature.' });
    }

    let event;
    try {
      event = JSON.parse(rawBody.toString('utf8'));
    } catch {
      return res.status(400).json({ error: 'Malformed JSON webhook body.' });
    }

    const eventType = event?.event || '';
    const paymentEntity = event?.payload?.payment?.entity;
    const orderId = paymentEntity?.order_id;
    const paymentId = paymentEntity?.id;
    const eventId = String(req.headers['x-razorpay-event-id'] || event?.id || '');

    if (config.supabase.ready && paymentId && orderId) {
      // Idempotency check: skip already reconciled webhook event IDs
      if (eventId) {
        const { data: existingEvent } = await supabaseAdmin
          .from('payments')
          .select('id')
          .eq('webhook_event_id', eventId)
          .maybeSingle();
        if (existingEvent) {
          return res.json({ received: true, duplicate: true });
        }
      }

      // Look up authoritative server-recorded order (never trust client/webhook notes over DB order)
      const { data: dbOrder, error: orderLookupError } = await supabaseAdmin
        .from('payment_orders')
        .select('*')
        .eq('order_id', orderId)
        .maybeSingle();

      if (orderLookupError || !dbOrder) {
        console.error('Webhook order lookup failed or unknown order:', orderId);
        return res.status(422).json({ error: 'Order record not found for webhook reconciliation.' });
      }

      const paidAmount = Number(paymentEntity?.amount || 0);
      const paidCurrency = String(paymentEntity?.currency || '');

      if (eventType === 'payment.failed') {
        const { error: failErr } = await supabaseAdmin
          .from('payments')
          .upsert({
            user_id: dbOrder.user_id,
            order_id: orderId,
            payment_id: paymentId,
            plan_id: dbOrder.plan_id,
            amount_paise: paidAmount,
            currency: paidCurrency || dbOrder.currency,
            status: 'failed',
            webhook_event_id: eventId || null,
            reconciled_at: new Date().toISOString()
          }, { onConflict: 'payment_id' });
        if (failErr) return res.status(500).json({ error: 'Could not record failed payment.' });
        await writeAuditLog({ userId: dbOrder.user_id, action: 'razorpay.payment.failed', entityType: 'payment', entityId: paymentId, metadata: { orderId } });
        return res.json({ received: true });
      }

      if (eventType === 'payment.captured' || eventType === 'order.paid') {
        if (paidAmount < Number(dbOrder.amount_paise) || paidCurrency !== dbOrder.currency) {
          await writeAuditLog({ userId: dbOrder.user_id, action: 'razorpay.amount_mismatch', entityType: 'payment', entityId: paymentId, metadata: { orderId, paidAmount, expected: dbOrder.amount_paise, paidCurrency } });
          return res.status(422).json({ error: 'Captured amount or currency does not match order record.' });
        }

        const { error: payErr } = await supabaseAdmin
          .from('payments')
          .upsert({
            user_id: dbOrder.user_id,
            order_id: orderId,
            payment_id: paymentId,
            plan_id: dbOrder.plan_id,
            amount_paise: paidAmount,
            currency: paidCurrency,
            status: 'captured_verified',
            webhook_event_id: eventId || null,
            reconciled_at: new Date().toISOString()
          }, { onConflict: 'payment_id' });
        if (payErr) return res.status(500).json({ error: 'Could not persist verified payment.' });

        await supabaseAdmin
          .from('payment_orders')
          .update({ status: 'paid', updated_at: new Date().toISOString() })
          .eq('order_id', orderId);

        const endDate = new Date();
        endDate.setDate(endDate.getDate() + 30);
        const { error: subErr } = await supabaseAdmin
          .from('subscriptions')
          .upsert({
            user_id: dbOrder.user_id,
            plan_id: dbOrder.plan_id,
            status: 'active',
            current_period_start: new Date().toISOString(),
            current_period_end: endDate.toISOString(),
            updated_at: new Date().toISOString()
          }, { onConflict: 'user_id' });
        if (subErr) return res.status(500).json({ error: 'Payment captured but subscription activation failed.' });

        await writeAuditLog({ userId: dbOrder.user_id, action: `razorpay.${eventType}`, entityType: 'payment', entityId: paymentId, metadata: { orderId, planId: dbOrder.plan_id } });
      }
    }

    res.json({ received: true });
  }
);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));

// Rate limiters
const apiLimiter = createRateLimiter({ windowMs: 60_000, max: 180 });
const authLimiter = createRateLimiter({ windowMs: 15 * 60_000, max: 40, message: 'Too many authentication attempts. Wait a few minutes.' });
const scanLimiter = createRateLimiter({ windowMs: 60_000, max: 15, message: 'Document scan rate limit reached. Try again in a minute.' });
const aiLimiter = createRateLimiter({ windowMs: 60_000, max: 20, message: 'AI Assistant rate limit reached. Try again in a minute.' });

app.use('/api', apiLimiter);

// Active emission factor registry (in-memory overlay merged with defaults; persisted in Supabase when configured)
let runtimeCustomFactors = [];
function getActiveFactors() {
  const map = new Map(DEFAULT_EMISSION_FACTORS.map(f => [f.key, f]));
  for (const f of runtimeCustomFactors) {
    map.set(f.key, f);
  }
  return [...map.values()];
}

const razorpay = config.razorpay.ready
  ? new Razorpay({ key_id: config.razorpay.keyId, key_secret: config.razorpay.keySecret })
  : null;

// Static assets — strictly limited to /public so server code & secrets are never exposed
app.use(express.static(PUBLIC_DIR, { maxAge: '1h', dotfiles: 'ignore' }));

// --- HEALTH & PUBLIC CONFIG ---
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'ChainLegender AI Carbon Intelligence Platform',
    timestamp: new Date().toISOString(),
    features: getPublicFeatureFlags(),
    note: 'Emission factors are traceable reference values; verify jurisdiction-specific factors before statutory reporting.'
  });
});

app.get('/api/config/public', (_req, res) => {
  res.json({
    features: getPublicFeatureFlags(),
    plans: Object.values(config.plans),
    unitConversions: UNIT_CONVERSIONS,
    emissionFactorCount: getActiveFactors().length,
    indiaRuleCount: INDIA_COMPLIANCE_RULES.length,
    internationalFrameworkCount: INTERNATIONAL_COMPLIANCE_FRAMEWORKS.length
  });
});

async function loadActiveFactors() {
  let factors = getActiveFactors();
  if (config.supabase.ready) {
    try {
      const { data } = await supabaseAdmin
        .from('emission_factors')
        .select('*')
        .order('created_at', { ascending: true });
      if (Array.isArray(data) && data.length) {
        const map = new Map(factors.map(f => [f.key, f]));
        for (const row of data) {
          map.set(row.key, {
            id: row.id,
            key: row.key,
            label: row.label,
            scope: row.scope,
            category: row.category,
            unit: row.unit,
            factor: Number(row.factor),
            geography: row.geography,
            validityYear: row.validity_year,
            version: row.version,
            sourceTitle: row.source_title,
            sourceUrl: row.source_url,
            authority: row.authority,
            verificationStatus: row.verification_status,
            methodology: row.methodology || '',
            note: row.notes
          });
        }
        factors = [...map.values()];
      }
    } catch {
      // Fall back cleanly to built-in registry if table not migrated yet
    }
  }
  return factors;
}

// --- EMISSION FACTORS & CARBON ENGINE ---
app.get('/api/emission-factors', async (_req, res) => {
  const factors = await loadActiveFactors();
  res.json({ factors, unitConversions: UNIT_CONVERSIONS });
});

app.post('/api/carbon/calculate', async (req, res) => {
  const outcome = calculateEmission(req.body, await loadActiveFactors());
  if (!outcome.ok) return res.status(outcome.status || 400).json({ error: outcome.error });
  // Return both new structured payload and legacy fields for backward compatibility
  const r = outcome.result;
  res.json({
    ...r,
    kgCO2e: r.kgCO2e,
    factorNote: r.factorNote
  });
});

app.post('/api/carbon/convert', (req, res) => {
  const { value, fromUnit, toUnit } = req.body || {};
  const result = convertUnit(value, cleanText(fromUnit, 20), cleanText(toUnit, 20));
  if (!result.ok) return res.status(400).json({ error: result.error });
  res.json(result);
});

app.post('/api/carbon/summary', (req, res) => {
  const { records = [], plant = null } = req.body || {};
  if (!Array.isArray(records) || records.length > 2000) {
    return res.status(400).json({ error: 'records must be an array of up to 2000 items.' });
  }
  res.json(summarizeEmissions(records, plant));
});

// --- COMPLIANCE INTELLIGENCE (STRICTLY SEPARATED) ---
app.get('/api/compliance/india', (_req, res) => {
  res.json({
    jurisdiction: 'India',
    type: 'Statutory & Official Indian Regulatory Reference',
    rules: INDIA_COMPLIANCE_RULES,
    disclaimer: 'Do not assume every regulation applies to every plant. Verify thresholds and amendments against official government gazette notifications.'
  });
});

app.get('/api/compliance/international', (_req, res) => {
  res.json({
    jurisdiction: 'International / Regional',
    type: 'Voluntary Standards, Reporting Frameworks, Certification Schemes, Targets & EU Regulations',
    frameworks: INTERNATIONAL_COMPLIANCE_FRAMEWORKS,
    disclaimer: 'Voluntary standards and frameworks are NOT statutory legal requirements unless explicitly mandated by applicable law in the plant or importer jurisdiction.'
  });
});

app.post('/api/compliance/assess', (req, res) => {
  const { plant, emissionsSummary = null } = req.body || {};
  if (!plant || typeof plant !== 'object') {
    return res.status(400).json({ error: 'Provide a valid plant object for compliance screening.' });
  }
  const assessment = assessPlantCompliance(plant, emissionsSummary);
  res.json(assessment);
});

// --- DOCUMENT OCR & INTELLIGENCE ---
app.post('/api/scan', scanLimiter, documentUpload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Upload a file using form field "file".' });
    }
    const outcome = await processUploadedDocument(req.file);
    if (!outcome.ok) {
      return res.status(outcome.status || 422).json({
        error: outcome.error,
        extractionMethod: outcome.extractionMethod,
        extractedText: outcome.extractedText || '',
        billAnalysis: outcome.billAnalysis
      });
    }
    res.json({
      success: true,
      message: 'Document text extracted. Review and confirm every value before saving.',
      ...outcome
    });
  } catch (err) {
    console.error('Document scan error:', err?.message || err);
    res.status(500).json({ error: 'Document scanning failed. Try a clearer file or enter values manually.' });
  }
});

// --- GREEN AI ASSISTANT ---
app.post('/api/advisor', aiLimiter, async (req, res) => {
  const { audits = [], plant = null, question = '' } = req.body || {};
  if (!Array.isArray(audits) || audits.length > 500) {
    return res.status(400).json({ error: 'audits must be an array of up to 500 entries.' });
  }

  const cleanAudits = audits
    .map(a => ({
      name: cleanText(a?.name || 'Audit', 100),
      source: cleanText(a?.source || a?.label || 'unknown', 60),
      scope: cleanText(a?.scope || '', 20),
      quantity: Number(a?.quantity) || 0,
      unit: cleanText(a?.unit || '', 30),
      kgCO2e: Number(a?.kg ?? a?.kgCO2e ?? a?.kg_co2e) || 0,
      period: cleanText(a?.period || '', 20)
    }))
    .filter(a => a.quantity >= 0 && a.kgCO2e >= 0);

  const summary = summarizeEmissions(cleanAudits, plant);
  const safeQuestion = cleanText(question, 1000);

  if (!config.ai.ready) {
    const tips = [];
    const topCategory = Object.entries(summary.byCategory).sort((a, b) => b[1] - a[1])[0];
    if (topCategory) {
      tips.push(`Highest recorded emissions category: ${topCategory[0]} (${topCategory[1].toFixed(2)} kg CO₂e). Review original invoices and efficiency measures here first.`);
    } else {
      tips.push('No audit entries provided yet. Add electricity, fuel, or process activity data to receive structured data observations.');
    }
    if (summary.missingDataWarnings.length) {
      tips.push(`Missing-data check: ${summary.missingDataWarnings[0]}`);
    }
    return res.json({
      configured: false,
      mode: 'not_configured',
      providerMessage: 'Live Green AI Assistant is not configured on this server. Set AI_API_KEY (and optionally AI_BASE_URL, AI_MODEL) in server environment variables to enable live AI analysis.',
      totalKgCO2e: summary.totalKgCO2e,
      dataCompletenessPercent: summary.dataCompletenessPercent,
      ruleBasedObservations: tips,
      advice: tips,
      disclaimer: 'AI provider is NOT configured. The observations above are deterministic calculations from your entered data — not LLM output and not legal or regulatory advice.'
    });
  }

  if (!isValidBaseUrl(config.ai.baseUrl)) {
    return res.status(500).json({ error: 'Configured AI_BASE_URL is invalid or blocked by security policy.' });
  }

  try {
    const response = await fetch(`${config.ai.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.ai.apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: config.ai.model,
        temperature: 0.2,
        messages: [
          {
            role: 'system',
            content:
              'You are ChainLegender AI Green Assistant. Provide cautious, practical carbon accounting and energy-efficiency guidance strictly grounded in the supplied plant and audit data. Always: (1) distinguish confirmed facts from estimates, (2) state calculation assumptions and missing data, (3) cite official authorities (e.g., BEE, CEA, CPCB, MoEFCC, GHG Protocol, ISO 14064) only where relevant without fabricating numeric thresholds or deadlines, (4) never claim statutory compliance, carbon credits, or third-party certification. Write clean plain text.'
          },
          {
            role: 'user',
            content: JSON.stringify({
              question: safeQuestion || 'Review my current plant emissions profile, identify missing data, and suggest prioritized reduction actions.',
              plantContext: plant ? {
                name: cleanText(plant.name, 100),
                industry: cleanText(plant.industry, 80),
                country: cleanText(plant.country, 60),
                state: cleanText(plant.state, 60),
                productionCapacity: cleanText(plant.production_capacity || plant.productionCapacity, 60),
                reportingYear: cleanText(plant.reporting_year || plant.reportingYear, 20)
              } : null,
              emissionsSummary: summary,
              recordsSample: cleanAudits.slice(0, 60)
            })
          }
        ]
      })
    });

    const data = await response.json();
    if (!response.ok) {
      return res.status(502).json({ error: 'AI provider returned an error. Verify server AI_API_KEY, AI_BASE_URL, and AI_MODEL.' });
    }

    res.json({
      configured: true,
      mode: 'ai_api',
      model: config.ai.model,
      totalKgCO2e: summary.totalKgCO2e,
      dataCompletenessPercent: summary.dataCompletenessPercent,
      advice: data.choices?.[0]?.message?.content || 'No response returned by AI provider.',
      disclaimer: 'AI-generated guidance based on supplied data. Independently verify calculations, emission factors, and regulatory obligations before acting.'
    });
  } catch {
    res.status(502).json({ error: 'Could not reach the configured AI provider.' });
  }
});

// --- AUTHENTICATION (SUPABASE AUTH PROXY — NO FAKE AUTH) ---
app.post('/api/auth/signup', authLimiter, async (req, res) => {
  if (!config.supabase.ready) {
    return res.status(503).json({ error: 'Account registration requires Supabase configuration (SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY).', code: 'SUPABASE_NOT_CONFIGURED' });
  }
  const { email, password, fullName = '', companyName = '' } = req.body || {};
  if (!isValidEmail(email) || typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ error: 'Provide a valid email and a password of at least 8 characters.' });
  }
  const { data, error } = await supabasePublic.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: {
      data: { full_name: cleanText(fullName, 100), company_name: cleanText(companyName, 120) }
    }
  });
  if (error) return res.status(400).json({ error: error.message });

  if (data?.user?.id) {
    const initialRole = config.adminEmails.includes(email.trim().toLowerCase()) ? 'platform_admin' : 'user';
    await supabaseAdmin.from('profiles').upsert({
      id: data.user.id,
      email: email.trim().toLowerCase(),
      full_name: cleanText(fullName, 100),
      company_name: cleanText(companyName, 120),
      role: initialRole
    }, { onConflict: 'id' });
    await writeAuditLog({ userId: data.user.id, action: 'auth.signup', entityType: 'user', entityId: data.user.id });
  }

  res.status(201).json({
    user: data.user ? { id: data.user.id, email: data.user.email } : null,
    session: data.session ? { accessToken: data.session.access_token, expiresAt: data.session.expires_at } : null,
    emailVerificationRequired: !data.session,
    message: data.session ? 'Account created and signed in.' : 'Account created. Check your email to verify your address before signing in.'
  });
});

app.post('/api/auth/login', authLimiter, async (req, res) => {
  if (!config.supabase.ready) {
    return res.status(503).json({ error: 'Sign-in requires Supabase configuration on the server.', code: 'SUPABASE_NOT_CONFIGURED' });
  }
  const { email, password } = req.body || {};
  if (!isValidEmail(email) || !password) {
    return res.status(400).json({ error: 'Enter a valid email and password.' });
  }
  const { data, error } = await supabasePublic.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password: String(password)
  });
  if (error || !data?.session) {
    return res.status(401).json({ error: error?.message || 'Invalid email or password.' });
  }
  const role = await resolveUserRole(data.user);
  await writeAuditLog({ userId: data.user.id, action: 'auth.login', entityType: 'user', entityId: data.user.id });
  res.json({
    user: {
      id: data.user.id,
      email: data.user.email,
      role,
      fullName: data.user.user_metadata?.full_name || '',
      companyName: data.user.user_metadata?.company_name || ''
    },
    accessToken: data.session.access_token,
    expiresAt: data.session.expires_at
  });
});

app.post('/api/auth/reset-password', authLimiter, async (req, res) => {
  if (!config.supabase.ready) {
    return res.status(503).json({ error: 'Password reset requires Supabase configuration.', code: 'SUPABASE_NOT_CONFIGURED' });
  }
  const { email } = req.body || {};
  if (!isValidEmail(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  const redirectTo = config.appBaseUrl ? `${config.appBaseUrl}/#login` : undefined;
  const { error } = await supabasePublic.auth.resetPasswordForEmail(email.trim().toLowerCase(), redirectTo ? { redirectTo } : undefined);
  if (error) return res.status(400).json({ error: 'Could not send password reset email. Check auth configuration.' });
  res.json({ ok: true, message: 'If an account matches this email, a reset link has been sent.' });
});

app.post('/api/auth/logout', requireUser, async (req, res) => {
  await writeAuditLog({ userId: req.user.id, action: 'auth.logout', entityType: 'user', entityId: req.user.id });
  res.json({ ok: true, message: 'Session ended.' });
});

app.get('/api/auth/me', requireUser, async (req, res) => {
  let profile = null;
  let subscription = null;
  try {
    const { data } = await supabaseAdmin.from('profiles').select('*').eq('id', req.user.id).maybeSingle();
    profile = data;
    const { data: sub } = await supabaseAdmin.from('subscriptions').select('*').eq('user_id', req.user.id).maybeSingle();
    subscription = sub;
  } catch {
    // Graceful fallback if schema partially applied
  }
  res.json({
    user: {
      id: req.user.id,
      email: req.user.email,
      role: req.userRole,
      fullName: profile?.full_name || req.user.user_metadata?.full_name || '',
      companyName: profile?.company_name || req.user.user_metadata?.company_name || '',
      phone: profile?.phone || ''
    },
    subscription: subscription || { plan_id: 'free', status: 'free' }
  });
});

app.patch('/api/auth/profile', requireUser, async (req, res) => {
  const { fullName, companyName, phone } = req.body || {};
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .upsert({
      id: req.user.id,
      email: req.user.email,
      full_name: cleanText(fullName, 100),
      company_name: cleanText(companyName, 120),
      phone: cleanText(phone, 30),
      role: req.userRole,
      updated_at: new Date().toISOString()
    }, { onConflict: 'id' })
    .select()
    .single();
  if (error) return res.status(500).json({ error: 'Could not update profile.' });
  res.json({ profile: data });
});

// --- MULTI-PLANT CLOUD MANAGEMENT ---
app.get('/api/plants', requireUser, async (req, res) => {
  const { data, error } = await supabaseAdmin
    .from('plants')
    .select('*')
    .eq('user_id', req.user.id)
    .order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: 'Could not load plants. Ensure updated schema.sql is applied.' });
  res.json({ plants: data || [] });
});

app.post('/api/plants', requireUser, async (req, res) => {
  const p = req.body || {};
  const name = cleanText(p.name, 120);
  if (!name) return res.status(400).json({ error: 'Plant name is required.' });
  const payload = {
    user_id: req.user.id,
    name,
    company_name: cleanText(p.companyName || p.company_name, 120),
    industry: cleanText(p.industry || 'manufacturing', 80),
    country: cleanText(p.country || 'India', 80),
    state: cleanText(p.state, 80),
    city: cleanText(p.city, 80),
    address: cleanText(p.address, 250),
    business_registration: cleanText(p.businessRegistration || p.business_registration, 100),
    production_capacity: cleanText(p.productionCapacity || p.production_capacity, 80),
    annual_production: Math.max(0, Number(p.annualProduction ?? p.annual_production) || 0),
    production_unit: cleanText(p.productionUnit || p.production_unit || 'tonnes', 30),
    employees: Math.max(0, Math.floor(Number(p.employees) || 0)),
    electricity_kwh: Math.max(0, Number(p.electricityKwh ?? p.electricity_kwh) || 0),
    fuel_consumption: cleanText(p.fuelConsumption || p.fuel_consumption, 200),
    water_consumption_m3: Math.max(0, Number(p.waterConsumptionM3 ?? p.water_consumption_m3) || 0),
    waste_generation_tonnes: Math.max(0, Number(p.wasteGenerationTonnes ?? p.waste_generation_tonnes) || 0),
    transportation_data: cleanText(p.transportationData || p.transportation_data, 200),
    reporting_year: cleanText(p.reportingYear || p.reporting_year, 20),
    applicable_framework: cleanText(p.applicableFramework || p.applicable_framework, 120),
    exports_to_eu: Boolean(p.exportsToEu ?? p.exports_to_eu),
    is_listed: Boolean(p.isListed ?? p.is_listed)
  };
  const { data, error } = await supabaseAdmin.from('plants').insert(payload).select().single();
  if (error) return res.status(500).json({ error: 'Could not save plant record.' });
  await writeAuditLog({ userId: req.user.id, action: 'plant.create', entityType: 'plant', entityId: data.id });
  res.status(201).json({ plant: data });
});

app.patch('/api/plants/:id', requireUser, async (req, res) => {
  if (!validateUuid(req.params.id)) return res.status(400).json({ error: 'Invalid plant ID.' });
  const p = req.body || {};
  const updates = { updated_at: new Date().toISOString() };
  if (p.name !== undefined) updates.name = cleanText(p.name, 120);
  if (p.companyName !== undefined || p.company_name !== undefined) updates.company_name = cleanText(p.companyName ?? p.company_name, 120);
  if (p.industry !== undefined) updates.industry = cleanText(p.industry, 80);
  if (p.country !== undefined) updates.country = cleanText(p.country, 80);
  if (p.state !== undefined) updates.state = cleanText(p.state, 80);
  if (p.city !== undefined) updates.city = cleanText(p.city, 80);
  if (p.productionCapacity !== undefined || p.production_capacity !== undefined) updates.production_capacity = cleanText(p.productionCapacity ?? p.production_capacity, 80);
  if (p.annualProduction !== undefined || p.annual_production !== undefined) updates.annual_production = Math.max(0, Number(p.annualProduction ?? p.annual_production) || 0);
  if (p.employees !== undefined) updates.employees = Math.max(0, Math.floor(Number(p.employees) || 0));
  if (p.electricityKwh !== undefined || p.electricity_kwh !== undefined) updates.electricity_kwh = Math.max(0, Number(p.electricityKwh ?? p.electricity_kwh) || 0);
  if (p.reportingYear !== undefined || p.reporting_year !== undefined) updates.reporting_year = cleanText(p.reportingYear ?? p.reporting_year, 20);
  if (p.exportsToEu !== undefined || p.exports_to_eu !== undefined) updates.exports_to_eu = Boolean(p.exportsToEu ?? p.exports_to_eu);
  if (p.isListed !== undefined || p.is_listed !== undefined) updates.is_listed = Boolean(p.isListed ?? p.is_listed);

  const { data, error } = await supabaseAdmin
    .from('plants')
    .update(updates)
    .eq('id', req.params.id)
    .eq('user_id', req.user.id)
    .select()
    .maybeSingle();
  if (error || !data) return res.status(404).json({ error: 'Plant not found or could not be updated.' });
  await writeAuditLog({ userId: req.user.id, action: 'plant.update', entityType: 'plant', entityId: data.id });
  res.json({ plant: data });
});

app.delete('/api/plants/:id', requireUser, async (req, res) => {
  if (!validateUuid(req.params.id)) return res.status(400).json({ error: 'Invalid plant ID.' });
  const { error } = await supabaseAdmin.from('plants').delete().eq('id', req.params.id).eq('user_id', req.user.id);
  if (error) return res.status(500).json({ error: 'Could not delete plant.' });
  await writeAuditLog({ userId: req.user.id, action: 'plant.delete', entityType: 'plant', entityId: req.params.id });
  res.json({ ok: true });
});

// --- AUDITS / EMISSION RECORDS (BACKWARD-COMPATIBLE, SERVER-AUTHORITATIVE MATH) ---
app.get('/api/audits', requireUser, async (req, res) => {
  let query = supabaseAdmin.from('audits').select('*').eq('user_id', req.user.id).order('created_at', { ascending: false }).limit(500);
  if (req.query.plantId && validateUuid(String(req.query.plantId))) {
    query = query.eq('plant_id', String(req.query.plantId));
  }
  const { data, error } = await query;
  if (error) return res.status(500).json({ error: 'Could not load audits.' });
  res.json({ audits: data || [] });
});

app.post('/api/audits', requireUser, async (req, res) => {
  const { name, source, quantity, unit, factor, period, plant_id, scope, category, status, factor_version, factor_source } = req.body || {};
  const qty = Number(quantity);
  const fac = Number(factor);
  if (!name || !source || !Number.isFinite(qty) || qty <= 0 || qty > 1e10 || !Number.isFinite(fac) || fac < 0 || fac > 1e6) {
    return res.status(400).json({ error: 'Provide valid audit name, source, positive quantity, and non-negative emission factor.' });
  }
  // Always compute kg_co2e strictly server-side so clients cannot forge low emissions
  const computedKg = Number((qty * fac).toFixed(4));

  let verifiedPlantId = null;
  if (plant_id) {
    if (!validateUuid(plant_id)) return res.status(400).json({ error: 'Invalid plant_id format.' });
    const { data: ownPlant } = await supabaseAdmin
      .from('plants')
      .select('id')
      .eq('id', plant_id)
      .eq('user_id', req.user.id)
      .maybeSingle();
    if (!ownPlant) return res.status(403).json({ error: 'Specified plant does not belong to this account.' });
    verifiedPlantId = ownPlant.id;
  }

  const payload = {
    user_id: req.user.id,
    name: cleanText(name, 100),
    source: cleanText(source, 60),
    quantity: qty,
    unit: cleanText(unit, 30),
    factor: fac,
    kg_co2e: computedKg,
    period: cleanText(period, 20),
    plant_id: verifiedPlantId,
    scope: ['scope_1', 'scope_2', 'scope_3'].includes(scope) ? scope : 'scope_2',
    category: cleanText(category, 80),
    status: status === 'user_confirmed_not_third_party_verified' ? status : 'estimated_not_verified',
    factor_version: cleanText(factor_version || '1.0.0', 20),
    factor_source: cleanText(factor_source, 200)
  };
  const { data, error } = await supabaseAdmin.from('audits').insert(payload).select().single();
  if (error) return res.status(500).json({ error: 'Could not save audit record.' });
  await writeAuditLog({ userId: req.user.id, action: 'audit.create', entityType: 'audit', entityId: data.id });
  res.status(201).json({ audit: data });
});

app.patch('/api/audits/:id', requireUser, async (req, res) => {
  if (!validateUuid(req.params.id)) return res.status(400).json({ error: 'Invalid audit ID.' });
  const { plant_id, period } = req.body || {};
  const updates = {};
  if (plant_id !== undefined) {
    if (plant_id === null || plant_id === '') {
      updates.plant_id = null;
    } else {
      if (!validateUuid(plant_id)) return res.status(400).json({ error: 'Invalid plant_id format.' });
      const { data: ownPlant } = await supabaseAdmin.from('plants').select('id').eq('id', plant_id).eq('user_id', req.user.id).maybeSingle();
      if (!ownPlant) return res.status(403).json({ error: 'Specified plant does not belong to this account.' });
      updates.plant_id = ownPlant.id;
    }
  }
  if (period !== undefined) updates.period = cleanText(period, 20);
  const { data, error } = await supabaseAdmin
    .from('audits')
    .update(updates)
    .eq('id', req.params.id)
    .eq('user_id', req.user.id)
    .select()
    .maybeSingle();
  if (error || !data) return res.status(404).json({ error: 'Audit record not found.' });
  res.json({ audit: data });
});

app.delete('/api/audits/:id', requireUser, async (req, res) => {
  if (!validateUuid(req.params.id)) return res.status(400).json({ error: 'Invalid audit ID.' });
  const { error } = await supabaseAdmin.from('audits').delete().eq('id', req.params.id).eq('user_id', req.user.id);
  if (error) return res.status(500).json({ error: 'Could not delete audit.' });
  res.json({ ok: true });
});

// --- GREEN PASSPORT & QR VERIFICATION ---
app.post('/api/passports/qr', async (req, res) => {
  const passportId = cleanText(req.body?.passportId || '', 80);
  if (!passportId) return res.status(400).json({ error: 'passportId is required.' });
  const base = config.appBaseUrl || `${req.protocol}://${req.get('host')}`;
  const isCloudUuid = validateUuid(passportId);
  const url = isCloudUuid ? `${base}/verify/${encodeURIComponent(passportId)}` : `${base}/#passport`;
  try {
    const qrDataUrl = await QRCode.toDataURL(url, { errorCorrectionLevel: 'M', margin: 2, width: 260, color: { dark: '#062117', light: '#f4fff9' } });
    res.json({
      qrDataUrl,
      verificationUrl: url,
      recordType: isCloudUuid ? 'cloud_record_lookup' : 'local_preview_not_cloud_registered',
      disclaimer: 'A Green Passport is a platform-generated sustainability record. It is NOT a government-issued carbon certificate, carbon credit, statutory approval, or third-party verified certification.'
    });
  } catch {
    res.status(500).json({ error: 'Could not generate QR code.' });
  }
});

app.post('/api/passports', requireUser, async (req, res) => {
  const { audit_ids = [], organization = 'Organization', period = '', plant_id = null } = req.body || {};
  if (!Array.isArray(audit_ids) || !audit_ids.length || audit_ids.length > 500) {
    return res.status(400).json({ error: 'Provide one or more audit_ids.' });
  }
  let verifiedPlantId = null;
  if (plant_id) {
    if (!validateUuid(plant_id)) return res.status(400).json({ error: 'Invalid plant_id.' });
    const { data: ownPlant } = await supabaseAdmin.from('plants').select('id').eq('id', plant_id).eq('user_id', req.user.id).maybeSingle();
    if (!ownPlant) return res.status(403).json({ error: 'Specified plant does not belong to this account.' });
    verifiedPlantId = ownPlant.id;
  }
  const { data: audits, error: auditError } = await supabaseAdmin
    .from('audits')
    .select('id,kg_co2e,scope,source,quantity,period')
    .eq('user_id', req.user.id)
    .in('id', audit_ids);
  if (auditError || !audits?.length) {
    return res.status(400).json({ error: 'No matching audits found for this user.' });
  }
  const summary = summarizeEmissions(audits);
  const id = crypto.randomUUID();
  const { data, error } = await supabaseAdmin.from('passports').insert({
    id,
    user_id: req.user.id,
    plant_id: verifiedPlantId,
    organization: cleanText(organization, 120),
    period: cleanText(period, 30),
    audit_ids: audits.map(a => a.id),
    total_kg_co2e: summary.totalKgCO2e,
    scope_1_kg_co2e: summary.scope1KgCO2e,
    scope_2_kg_co2e: summary.scope2KgCO2e,
    scope_3_kg_co2e: summary.scope3KgCO2e,
    data_completeness_pct: summary.dataCompletenessPercent,
    status: 'estimated_not_verified'
  }).select().single();
  if (error) return res.status(500).json({ error: 'Could not create passport record.' });

  const base = config.appBaseUrl || `${req.protocol}://${req.get('host')}`;
  const verificationUrl = `${base}/verify/${id}`;
  const qrDataUrl = await QRCode.toDataURL(verificationUrl, { errorCorrectionLevel: 'M', margin: 2, width: 320 });
  await writeAuditLog({ userId: req.user.id, action: 'passport.create', entityType: 'passport', entityId: id });
  res.status(201).json({
    passport: data,
    verificationUrl,
    qrDataUrl,
    warning: 'This verifies that a platform record exists in the database. It is NOT a government-issued certificate, carbon credit, or independent third-party audit.'
  });
});

app.get('/api/passports/:id', async (req, res) => {
  if (!config.supabase.ready) return res.status(503).json({ error: 'Cloud passport verification is not configured.' });
  if (!validateUuid(req.params.id)) return res.status(400).json({ error: 'Invalid passport ID format.' });
  const { data, error } = await supabaseAdmin
    .from('passports')
    .select('id,organization,period,total_kg_co2e,scope_1_kg_co2e,scope_2_kg_co2e,scope_3_kg_co2e,data_completeness_pct,status,created_at')
    .eq('id', req.params.id)
    .maybeSingle();
  if (error || !data) return res.status(404).json({ error: 'Passport record not found.' });
  res.json({ passport: data, verification: 'record_exists_not_independent_certification' });
});

app.get('/verify/:id', async (req, res) => {
  if (!config.supabase.ready) {
    return res.status(503).type('html').send('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Verification unavailable · ChainLegender AI</title></head><body style="margin:0;background:#07110d;color:#eef7f2;font:16px/1.5 system-ui;padding:32px"><main style="max-width:640px;margin:auto;border:1px solid #214034;border-radius:14px;padding:28px"><h1 style="color:#43d997;margin-top:0">Verification Not Configured</h1><p>Cloud passport verification requires Supabase configuration on the server.</p></main></body></html>');
  }
  if (!validateUuid(req.params.id)) {
    return res.status(400).send('Invalid passport ID.');
  }
  const { data, error } = await supabaseAdmin
    .from('passports')
    .select('id,organization,period,total_kg_co2e,scope_1_kg_co2e,scope_2_kg_co2e,scope_3_kg_co2e,data_completeness_pct,status,created_at')
    .eq('id', req.params.id)
    .maybeSingle();
  if (error || !data) return res.status(404).send('Passport record not found.');
  res.type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Green Passport Verification · ChainLegender AI</title></head><body style="margin:0;background:#07110d;color:#eef7f2;font:15px/1.6 system-ui;padding:28px"><main style="max-width:720px;margin:auto;border:1px solid #2a6349;background:#0c1c16;border-radius:14px;padding:32px"><div style="font-size:12px;color:#62e6aa;margin-bottom:8px">ChainLegender AI · Platform Sustainability Record</div><h1 style="margin:0 0 18px;font-size:28px">Green Passport Record Lookup</h1><dl style="display:grid;grid-template-columns:160px 1fr;gap:10px 16px;margin:0 0 24px"><dt style="color:#8ea99d">Passport ID</dt><dd style="margin:0;font-family:monospace">${escapeHtml(data.id)}</dd><dt style="color:#8ea99d">Organization</dt><dd style="margin:0">${escapeHtml(data.organization)}</dd><dt style="color:#8ea99d">Reporting period</dt><dd style="margin:0">${escapeHtml(data.period || 'Not specified')}</dd><dt style="color:#8ea99d">Total emissions</dt><dd style="margin:0;font-weight:700">${Number(data.total_kg_co2e).toFixed(2)} kg CO₂e</dd><dt style="color:#8ea99d">Scope breakdown</dt><dd style="margin:0">S1: ${Number(data.scope_1_kg_co2e || 0).toFixed(2)} · S2: ${Number(data.scope_2_kg_co2e || 0).toFixed(2)} · S3: ${Number(data.scope_3_kg_co2e || 0).toFixed(2)} kg CO₂e</dd><dt style="color:#8ea99d">Completeness</dt><dd style="margin:0">${Number(data.data_completeness_pct || 0)}%</dd><dt style="color:#8ea99d">Record status</dt><dd style="margin:0">${escapeHtml(data.status)}</dd><dt style="color:#8ea99d">Issued timestamp</dt><dd style="margin:0">${escapeHtml(data.created_at)}</dd></dl><p style="padding:14px;border:1px solid #6b5723;background:#231c0b;color:#f5d57d;border-radius:8px;font-size:13px;margin:0">Important notice: This page confirms only that a sustainability record exists in the ChainLegender AI database. It is NOT a government-issued carbon certificate, statutory approval, carbon credit, or independent third-party audit.</p></main></body></html>`);
});

// --- PAYMENTS & SUBSCRIPTIONS (RAZORPAY) ---
app.get('/api/payments/plans', (_req, res) => {
  res.json({
    configured: config.razorpay.ready,
    webhookConfigured: config.razorpay.webhookReady,
    plans: Object.values(config.plans)
  });
});

app.post('/api/payments/order', requireUser, async (req, res) => {
  if (!config.razorpay.ready) {
    return res.status(503).json({ error: 'Razorpay payment gateway is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET on the server.' });
  }
  const planId = cleanText(req.body?.plan, 30);
  const plan = config.plans[planId];
  if (!plan || plan.amountPaise <= 0) {
    return res.status(400).json({ error: 'This plan does not have an active online checkout price configured.' });
  }
  try {
    const order = await razorpay.orders.create({
      amount: plan.amountPaise,
      currency: plan.currency,
      receipt: `cl_${Date.now()}`,
      notes: { user_id: req.user.id, plan: plan.id }
    });
    const { error: orderSaveErr } = await supabaseAdmin.from('payment_orders').insert({
      user_id: req.user.id,
      order_id: order.id,
      plan_id: plan.id,
      amount_paise: order.amount,
      currency: order.currency,
      status: 'created'
    });
    if (orderSaveErr) {
      return res.status(500).json({ error: 'Payment order created at gateway but failed to record locally.' });
    }
    res.json({ orderId: order.id, amount: order.amount, currency: order.currency, keyId: config.razorpay.keyId, plan: plan.id });
  } catch {
    res.status(502).json({ error: 'Could not create Razorpay payment order.' });
  }
});

app.post('/api/payments/verify', requireUser, async (req, res) => {
  if (!config.razorpay.ready) {
    return res.status(503).json({ error: 'Payment gateway is not configured.' });
  }
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
  if (![razorpay_order_id, razorpay_payment_id, razorpay_signature].every(Boolean)) {
    return res.status(400).json({ error: 'Missing required payment verification fields.' });
  }

  // Enforce order ownership strictly via server-side payment_orders record
  const { data: dbOrder, error: orderErr } = await supabaseAdmin
    .from('payment_orders')
    .select('*')
    .eq('order_id', String(razorpay_order_id))
    .eq('user_id', req.user.id)
    .maybeSingle();

  if (orderErr || !dbOrder) {
    return res.status(403).json({ verified: false, error: 'Order not found or does not belong to the signed-in account.' });
  }

  const expected = crypto
    .createHmac('sha256', config.razorpay.keySecret)
    .update(`${dbOrder.order_id}|${razorpay_payment_id}`)
    .digest('hex');

  if (!timingSafeEqualHex(expected, String(razorpay_signature))) {
    return res.status(400).json({ verified: false, error: 'Payment signature verification failed.' });
  }

  const { error } = await supabaseAdmin.from('payments').upsert({
    user_id: req.user.id,
    order_id: dbOrder.order_id,
    payment_id: cleanText(razorpay_payment_id, 120),
    plan_id: dbOrder.plan_id,
    amount_paise: dbOrder.amount_paise,
    currency: dbOrder.currency,
    status: 'signature_verified_pending_webhook'
  }, { onConflict: 'payment_id' });

  if (error) {
    return res.status(500).json({ verified: false, error: 'Signature verified but could not persist payment record.' });
  }

  await writeAuditLog({ userId: req.user.id, action: 'payment.signature_verified', entityType: 'payment', entityId: String(razorpay_payment_id), metadata: { orderId: dbOrder.order_id, planId: dbOrder.plan_id } });
  res.json({
    verified: true,
    status: 'signature_verified_pending_webhook',
    message: 'Payment signature verified server-side. Subscription activates after webhook reconciliation.'
  });
});

app.get('/api/subscriptions/me', requireUser, async (req, res) => {
  const { data } = await supabaseAdmin.from('subscriptions').select('*').eq('user_id', req.user.id).maybeSingle();
  res.json({ subscription: data || { plan_id: 'free', status: 'free' } });
});

// --- ADMIN DASHBOARD (BACKEND RBAC PROTECTED) ---
app.get('/api/admin/overview', requireUser, requireRole('platform_admin'), async (_req, res) => {
  try {
    const [usersRes, companiesRes, plantsRes, docsRes, passportsRes, logsRes] = await Promise.all([
      supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }),
      supabaseAdmin.from('companies').select('id', { count: 'exact', head: true }),
      supabaseAdmin.from('plants').select('id', { count: 'exact', head: true }),
      supabaseAdmin.from('documents').select('id', { count: 'exact', head: true }),
      supabaseAdmin.from('passports').select('id', { count: 'exact', head: true }),
      supabaseAdmin.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(25)
    ]);
    res.json({
      counts: {
        users: usersRes.count || 0,
        companies: companiesRes.count || 0,
        plants: plantsRes.count || 0,
        documents: docsRes.count || 0,
        passports: passportsRes.count || 0
      },
      health: getPublicFeatureFlags(),
      recentLogs: logsRes.data || []
    });
  } catch {
    res.status(500).json({ error: 'Failed to load admin overview.' });
  }
});

app.get('/api/admin/users', requireUser, requireRole('platform_admin'), async (_req, res) => {
  const { data, error } = await supabaseAdmin.from('profiles').select('id,email,full_name,company_name,role,created_at').order('created_at', { ascending: false }).limit(100);
  if (error) return res.status(500).json({ error: 'Failed to load users.' });
  res.json({ users: data || [] });
});

app.get('/api/admin/plants', requireUser, requireRole('platform_admin'), async (_req, res) => {
  const { data, error } = await supabaseAdmin.from('plants').select('id,name,company_name,industry,country,state,reporting_year,user_id,created_at').order('created_at', { ascending: false }).limit(100);
  if (error) return res.status(500).json({ error: 'Failed to load plants.' });
  res.json({ plants: data || [] });
});

app.get('/api/admin/audit-logs', requireUser, requireRole('platform_admin'), async (_req, res) => {
  const { data, error } = await supabaseAdmin.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(100);
  if (error) return res.status(500).json({ error: 'Failed to load audit logs.' });
  res.json({ logs: data || [] });
});

app.post('/api/admin/emission-factors', requireUser, requireRole('platform_admin'), async (req, res) => {
  const f = req.body || {};
  const key = cleanText(f.key, 60).toLowerCase().replace(/[^a-z0-9_]/g, '_');
  const label = cleanText(f.label, 120);
  const unit = cleanText(f.unit, 30);
  const scope = ['scope_1', 'scope_2', 'scope_3'].includes(f.scope) ? f.scope : null;
  const factorVal = Number(f.factor);
  const sourceTitle = cleanText(f.sourceTitle, 200);
  const verifiedUrl = safeUrl(String(f.sourceUrl || '').trim());
  const methodology = cleanText(f.methodology || '', 300);

  if (!key || !label || !unit || !scope || !Number.isFinite(factorVal) || factorVal < 0 || !sourceTitle || !verifiedUrl) {
    return res.status(400).json({ error: 'Provide valid key, label, unit, scope, non-negative factor, official source title, and valid http(s) source URL.' });
  }
  const version = cleanText(f.version || '1.1.0', 20);
  const entry = {
    key,
    label,
    scope,
    category: cleanText(f.category || 'Custom Override', 80),
    unit,
    factor: factorVal,
    geography: cleanText(f.geography, 100),
    validity_year: cleanText(f.validityYear, 30),
    version,
    source_title: sourceTitle,
    source_url: verifiedUrl,
    authority: cleanText(f.authority, 120),
    methodology,
    verification_status: 'admin_updated_verify_source',
    notes: cleanText(f.note, 400),
    updated_by: req.user.id
  };

  if (config.supabase.ready) {
    const { data, error } = await supabaseAdmin.from('emission_factors').insert(entry).select().single();
    if (error) return res.status(500).json({ error: 'Could not persist emission factor update.' });
    await writeAuditLog({ userId: req.user.id, action: 'emission_factor.create', entityType: 'emission_factor', entityId: data.id, metadata: { key, version } });
    return res.status(201).json({ factor: data });
  }

  runtimeCustomFactors.push({
    ...entry,
    validityYear: entry.validity_year,
    sourceTitle: entry.source_title,
    sourceUrl: entry.source_url,
    verificationStatus: entry.verification_status,
    note: entry.notes
  });
  res.status(201).json({ factor: entry });
});

// Unknown API routes return clean JSON 404
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// SPA fallback strictly for extension-less navigation paths (return 404 for dotfiles / missing source paths)
app.get('/{*splat}', (req, res) => {
  const reqPath = req.path || '';
  if (reqPath.includes('/.') || reqPath.startsWith('/.') || path.extname(reqPath)) {
    return res.status(404).type('text/plain').send('Not found');
  }
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

// Centralized safe error handler (never leaks stack traces to ordinary clients)
app.use((err, _req, res, _next) => {
  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'File too large. Maximum allowed size is 10 MB.' });
  }
  if (err instanceof multer.MulterError || err?.message?.startsWith('Unsupported file type')) {
    return res.status(400).json({ error: err.message });
  }
  console.error('Unhandled server error:', err?.message || err);
  res.status(500).json({ error: 'An unexpected server error occurred.' });
});

// Export app for integration testing; listen only when run directly
const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  const flags = getPublicFeatureFlags();
  app.listen(config.port, '0.0.0.0', () => {
    console.log(
      `ChainLegender AI running at http://0.0.0.0:${config.port} | Supabase=${flags.cloudDatabase} | AI=${flags.aiAdvisor} | Razorpay=${flags.payment} | OCR=${flags.documentOCR}`
    );
  });
}

export { app };
