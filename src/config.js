import 'dotenv/config';
import {
  DEFAULT_AI_TIMEOUT_MS,
  DEFAULT_GEMINI_BASE_URL,
  DEFAULT_GEMINI_MODEL,
  isAllowedGeminiBaseUrl,
  isValidGeminiModel,
  normalizeGeminiBaseUrl,
  normalizeGeminiModel
} from './services/geminiAdvisor.js';

const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim();
const SUPABASE_ANON_KEY = (process.env.SUPABASE_ANON_KEY || '').trim();
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const RAZORPAY_KEY_ID = (process.env.RAZORPAY_KEY_ID || '').trim();
const RAZORPAY_KEY_SECRET = (process.env.RAZORPAY_KEY_SECRET || '').trim();
const RAZORPAY_WEBHOOK_SECRET = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
const AI_API_KEY = (process.env.AI_API_KEY || '').trim();
const AI_BASE_URL = normalizeGeminiBaseUrl(process.env.AI_BASE_URL || DEFAULT_GEMINI_BASE_URL);
const AI_MODEL = normalizeGeminiModel(process.env.AI_MODEL || DEFAULT_GEMINI_MODEL);
const AI_TIMEOUT_MS = Math.min(Math.max(Number(process.env.AI_TIMEOUT_MS) || DEFAULT_AI_TIMEOUT_MS, 1000), 60_000);
const AI_CONFIG_ISSUE = !isAllowedGeminiBaseUrl(AI_BASE_URL)
  ? 'AI_INVALID_BASE_URL'
  : !isValidGeminiModel(AI_MODEL)
    ? 'AI_INVALID_MODEL'
    : null;
const EMAIL_PROVIDER_KEY = (process.env.EMAIL_API_KEY || process.env.SMTP_HOST || '').trim();
const SMS_PROVIDER_KEY = (process.env.SMS_API_KEY || process.env.TWILIO_AUTH_TOKEN || '').trim();
const ADMIN_EMAILS = (process.env.ADMIN_EMAILS || '')
  .split(',')
  .map(e => e.trim().toLowerCase())
  .filter(Boolean);

export const config = {
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  appBaseUrl: (process.env.APP_BASE_URL || '').trim().replace(/\/$/, ''),
  allowedOrigins: (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(o => o.trim())
    .filter(Boolean),
  supabase: {
    url: SUPABASE_URL,
    anonKey: SUPABASE_ANON_KEY,
    serviceRoleKey: SUPABASE_SERVICE_ROLE_KEY,
    ready: Boolean(
      SUPABASE_URL &&
      SUPABASE_ANON_KEY &&
      SUPABASE_SERVICE_ROLE_KEY &&
      !SUPABASE_URL.includes('YOUR_PROJECT')
    )
  },
  razorpay: {
    keyId: RAZORPAY_KEY_ID,
    keySecret: RAZORPAY_KEY_SECRET,
    webhookSecret: RAZORPAY_WEBHOOK_SECRET,
    ready: Boolean(RAZORPAY_KEY_ID && RAZORPAY_KEY_SECRET),
    webhookReady: Boolean(RAZORPAY_WEBHOOK_SECRET)
  },
  ai: {
    provider: 'google_gemini',
    providerLabel: 'Google Gemini Developer API',
    apiKey: AI_API_KEY,
    baseUrl: AI_BASE_URL,
    model: AI_MODEL,
    defaultModel: DEFAULT_GEMINI_MODEL,
    timeoutMs: AI_TIMEOUT_MS,
    configIssue: AI_CONFIG_ISSUE,
    ready: Boolean(AI_API_KEY && !AI_CONFIG_ISSUE)
  },
  messaging: {
    emailConfigured: Boolean(EMAIL_PROVIDER_KEY),
    smsConfigured: Boolean(SMS_PROVIDER_KEY)
  },
  adminEmails: ADMIN_EMAILS,
  plans: {
    free: {
      id: 'free',
      name: 'Free Explorer',
      audience: 'For single-site evaluation and local calculations',
      currency: 'INR',
      amountPaise: 0,
      priceDisplay: 'Free',
      billingCycle: 'No billing',
      plantLimit: 1,
      features: [
        'Single plant profile (browser-local)',
        'Carbon Calculator with Scope 1, 2 & 3 categories',
        'India & International compliance reference library',
        'Document OCR upload preview (up to 10 MB)',
        'Printable Green Passport draft record'
      ]
    },
    starter: {
      id: 'starter',
      name: 'Starter',
      audience: 'For SMEs and MSMEs starting plant-level reporting',
      currency: 'INR',
      amountPaise: Number(process.env.PLAN_STARTER_AMOUNT_PAISE || 0),
      priceDisplay: process.env.PLAN_STARTER_PRICE_LABEL || 'Custom / Configure in env',
      billingCycle: 'Monthly (configurable)',
      plantLimit: 3,
      features: [
        'Up to 3 plant profiles with cloud persistence (when Supabase is configured)',
        'Saved OCR extraction review history',
        'Plant-specific compliance gap assessments',
        'CSV, Excel-compatible & PDF report exports',
        'QR-referenced Green Passport records'
      ]
    },
    professional: {
      id: 'professional',
      name: 'Professional',
      audience: 'For multi-plant manufacturers and sustainability teams',
      currency: 'INR',
      amountPaise: Number(process.env.PLAN_PRO_AMOUNT_PAISE || 499900),
      priceDisplay: process.env.PLAN_PRO_PRICE_LABEL || '₹4,999 / month (proposed)',
      billingCycle: 'Monthly (proposed baseline from original prototype)',
      plantLimit: 15,
      features: [
        'Up to 15 plants under one company account',
        'Role-based team access (Company Admin, Plant Manager, Consultant)',
        'Green AI Assistant with plant-context queries (requires AI_API_KEY)',
        'Versioned emission factor overrides and audit trail',
        'Consolidated multi-plant analytics and compliance summaries'
      ]
    },
    enterprise: {
      id: 'enterprise',
      name: 'Enterprise',
      audience: 'For large industrial groups and advisory firms',
      currency: 'INR',
      amountPaise: 0,
      priceDisplay: 'Custom quote',
      billingCycle: 'Annual agreement',
      plantLimit: 999,
      features: [
        'Unlimited plants and multi-entity hierarchies',
        'Dedicated onboarding for Indian & international frameworks',
        'Custom emission factor governance and SSO integration roadmap',
        'Extended audit log retention and support SLA'
      ]
    }
  }
};

export function getPublicFeatureFlags() {
  return {
    cloudDatabase: config.supabase.ready,
    authentication: config.supabase.ready,
    aiAdvisor: config.ai.ready,
    aiProvider: 'google_gemini',
    aiProviderLabel: config.ai.providerLabel,
    aiModel: config.ai.ready ? config.ai.model : null,
    aiDefaultModel: config.ai.defaultModel,
    aiConfigIssue: config.ai.configIssue,
    payment: config.razorpay.ready,
    paymentWebhook: config.razorpay.webhookReady,
    documentOCR: true,
    emailProvider: config.messaging.emailConfigured,
    smsProvider: config.messaging.smsConfigured
  };
}
