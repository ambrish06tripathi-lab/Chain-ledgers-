import { summarizeEmissions } from '../engines/carbonEngine.js';
import { assessPlantCompliance } from '../engines/complianceEngine.js';
import { cleanText } from '../middleware/security.js';

export const ALLOWED_GEMINI_HOST = 'generativelanguage.googleapis.com';
export const DEFAULT_GEMINI_BASE_URL = `https://${ALLOWED_GEMINI_HOST}/v1beta`;
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_AI_TIMEOUT_MS = 15_000;

export const ADVISOR_MODE_GEMINI = 'gemini_api';
export const ADVISOR_MODE_DETERMINISTIC = 'deterministic_only';
export const ADVISOR_LABEL_GEMINI = 'Live AI Response — Google Gemini';
export const ADVISOR_LABEL_DETERMINISTIC = 'AI provider unavailable — deterministic analysis only';

const GEMINI_DISCLAIMER = 'AI-generated guidance from Google Gemini based strictly on the supplied data. Independently verify calculations, emission factors, and statutory obligations before acting. This is NOT legal advice or a compliance certificate.';
const DETERMINISTIC_DISCLAIMER = 'Deterministic analysis only — no AI-generated output was produced. The summary and observations above are calculated strictly from your entered data and are NOT legal or regulatory advice.';

const SAFE_MODEL_RE = /^[a-zA-Z0-9._-]{2,100}$/;

const SYSTEM_INSTRUCTION = [
  'You are the ChainLegender AI Green Assistant for industrial carbon accounting and sustainability readiness.',
  'Follow these mandatory rules strictly:',
  '1. Base every claim strictly on the structured plant, emissions, missing-data, and compliance screening data provided in the user payload.',
  '2. NEVER invent emission factors, numeric legal thresholds, statutory deadlines, government approvals, certificates, or carbon credits.',
  '3. Clearly distinguish confirmed/user-entered facts from unverified estimates and AI-generated recommendations.',
  '4. Keep Indian statutory regulations (e.g., CCTS, BEE/PAT, CPCB/SPCB, EPA Form V, SEBI BRSR) strictly separate from international voluntary standards and EU regulations (e.g., GHG Protocol, ISO 14064, IFRS S2, EU CBAM, CSRD).',
  '5. If official thresholds or supporting activity data are missing or marked unverified, explicitly call them out as requiring manual review.',
  '6. Structure your response cleanly in plain text with short sections: Key Observations, Priority Reduction Actions, Missing Data & Evidence Gaps, and Compliance Review Notes.'
].join(' ');

export function normalizeGeminiBaseUrl(rawUrl) {
  const candidate = String(rawUrl || '').trim().replace(/\/+$/, '');
  return candidate || DEFAULT_GEMINI_BASE_URL;
}

export function normalizeGeminiModel(rawModel) {
  const cleaned = String(rawModel || '').trim().replace(/^models\//, '');
  return cleaned || DEFAULT_GEMINI_MODEL;
}

export function isValidGeminiModel(model) {
  return SAFE_MODEL_RE.test(normalizeGeminiModel(model));
}

export function isAllowedGeminiBaseUrl(rawUrl) {
  try {
    const parsed = new URL(normalizeGeminiBaseUrl(rawUrl));
    if (parsed.protocol !== 'https:') return false;
    if (parsed.hostname.toLowerCase() !== ALLOWED_GEMINI_HOST) return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== '443') return false;
    if (parsed.search || parsed.hash) return false;
    return true;
  } catch {
    return false;
  }
}

export function buildGeminiEndpoint(baseUrl, model) {
  const normalizedBase = normalizeGeminiBaseUrl(baseUrl);
  const normalizedModel = normalizeGeminiModel(model);
  if (!isAllowedGeminiBaseUrl(normalizedBase)) {
    throw Object.assign(
      new Error(`Configured AI_BASE_URL must use HTTPS with exact hostname ${ALLOWED_GEMINI_HOST} (default: ${DEFAULT_GEMINI_BASE_URL}).`),
      {
        code: 'AI_INVALID_BASE_URL',
        status: 500
      }
    );
  }
  if (!isValidGeminiModel(normalizedModel)) {
    throw Object.assign(new Error('Configured AI_MODEL contains unsupported characters.'), {
      code: 'AI_INVALID_MODEL',
      status: 500
    });
  }
  return `${normalizedBase}/models/${encodeURIComponent(normalizedModel)}:generateContent`;
}

function sanitizePlant(plant) {
  if (!plant || typeof plant !== 'object') return null;
  return {
    name: cleanText(plant.name, 100),
    companyName: cleanText(plant.companyName || plant.company_name, 120),
    industry: cleanText(plant.industry, 80),
    country: cleanText(plant.country, 60),
    state: cleanText(plant.state, 60),
    city: cleanText(plant.city, 60),
    productionCapacity: cleanText(plant.productionCapacity || plant.production_capacity, 60),
    annualProduction: Math.max(0, Number(plant.annualProduction ?? plant.annual_production) || 0),
    employees: Math.max(0, Math.floor(Number(plant.employees) || 0)),
    electricityKwh: Math.max(0, Number(plant.electricityKwh ?? plant.electricity_kwh) || 0),
    reportingYear: cleanText(plant.reportingYear || plant.reporting_year, 20),
    exportsToEu: Boolean(plant.exportsToEu ?? plant.exports_to_eu),
    isListed: Boolean(plant.isListed ?? plant.is_listed)
  };
}

function sanitizeComplianceSummary(assessment) {
  if (!assessment || typeof assessment !== 'object') return null;
  const pick = list => (Array.isArray(list) ? list : []).slice(0, 12).map(item => ({
    id: cleanText(item?.id, 40),
    name: cleanText(item?.name, 100),
    classification: cleanText(item?.classification, 80),
    status: cleanText(item?.status, 40),
    thresholds: cleanText(item?.thresholds, 160),
    authority: cleanText(item?.authority, 100)
  }));
  return {
    plantName: cleanText(assessment.plantName, 100),
    jurisdiction: cleanText(assessment.jurisdiction, 60),
    india: pick(assessment.india),
    international: pick(assessment.international)
  };
}

export function buildAdvisorContext({ question = '', audits = [], plant = null, complianceScreening = null }) {
  const cleanAudits = (Array.isArray(audits) ? audits : [])
    .slice(0, 500)
    .map(a => ({
      name: cleanText(a?.name || 'Audit', 100),
      source: cleanText(a?.source || a?.label || 'unknown', 60),
      scope: ['scope_1', 'scope_2', 'scope_3'].includes(a?.scope) ? a.scope : cleanText(a?.scope || '', 20),
      category: cleanText(a?.category || a?.label || a?.source || 'Other', 80),
      quantity: Number(a?.quantity) || 0,
      unit: cleanText(a?.unit || '', 30),
      kgCO2e: Number(a?.kg ?? a?.kgCO2e ?? a?.kg_co2e) || 0,
      period: cleanText(a?.period || '', 20),
      status: cleanText(a?.status || 'estimated_not_verified', 40)
    }))
    .filter(a => Number.isFinite(a.quantity) && a.quantity >= 0 && Number.isFinite(a.kgCO2e) && a.kgCO2e >= 0);

  const cleanPlant = sanitizePlant(plant);
  const summary = summarizeEmissions(cleanAudits, cleanPlant);

  // Authoritatively compute compliance screening server-side when plant details are present
  let complianceSummary = null;
  if (cleanPlant && cleanPlant.country) {
    complianceSummary = sanitizeComplianceSummary(assessPlantCompliance(cleanPlant, {
      electricityKwh: summary.byCategory?.['Purchased Electricity'] || cleanPlant.electricityKwh,
      totalKgCO2e: summary.totalKgCO2e
    }));
  } else if (complianceScreening) {
    complianceSummary = sanitizeComplianceSummary(complianceScreening);
  }

  const deterministicObservations = [];
  const topCategory = Object.entries(summary.byCategory).sort((a, b) => b[1] - a[1])[0];
  if (topCategory) {
    deterministicObservations.push(
      `Highest recorded emissions category: ${topCategory[0]} (${topCategory[1].toFixed(2)} kg CO₂e). Review original utility bills and efficiency options here first.`
    );
  } else {
    deterministicObservations.push(
      'No audit entries provided yet. Add electricity, fuel, or process activity data to receive structured observations.'
    );
  }
  if (summary.missingDataWarnings.length) {
    deterministicObservations.push(`Missing-data check: ${summary.missingDataWarnings[0]}`);
  }
  if (complianceSummary) {
    const inFlagged = complianceSummary.india.filter(r => r.status === 'potentially_applicable' || r.status === 'manual_review_required').length;
    const intlFlagged = complianceSummary.international.filter(r => r.status === 'potentially_applicable' || r.status === 'manual_review_required').length;
    deterministicObservations.push(
      `Compliance screening snapshot: ${inFlagged} Indian regulatory item(s) and ${intlFlagged} international framework(s) flagged for review.`
    );
  }

  const deterministicSummary = {
    totalKgCO2e: summary.totalKgCO2e,
    totalTCO2e: summary.totalTCO2e,
    scope1KgCO2e: summary.scope1KgCO2e,
    scope2KgCO2e: summary.scope2KgCO2e,
    scope3KgCO2e: summary.scope3KgCO2e,
    byCategory: summary.byCategory,
    dataCompletenessPercent: summary.dataCompletenessPercent,
    intensityPerUnit: summary.intensityPerUnit,
    missingDataWarnings: summary.missingDataWarnings,
    complianceSummary
  };

  return {
    safeQuestion: cleanText(question, 1000) || 'Review my current plant emissions profile, identify missing data, and suggest prioritized reduction actions.',
    cleanPlant,
    cleanAudits,
    deterministicSummary,
    deterministicObservations
  };
}

function classifyGeminiHttpError(status, payload) {
  const apiStatus = String(payload?.error?.status || '');
  const apiMessage = String(payload?.error?.message || '').toLowerCase();

  if (
    status === 401 ||
    status === 403 ||
    apiStatus === 'PERMISSION_DENIED' ||
    apiStatus === 'UNAUTHENTICATED' ||
    (status === 400 && (apiMessage.includes('api key') || apiMessage.includes('api_key_invalid')))
  ) {
    return {
      httpStatus: 502,
      code: 'AI_INVALID_API_KEY',
      error: 'Gemini API authentication failed. Verify AI_API_KEY in server environment variables.'
    };
  }
  if (status === 404 || apiStatus === 'NOT_FOUND') {
    return {
      httpStatus: 502,
      code: 'AI_MODEL_NOT_FOUND',
      error: 'Configured Gemini model was not found. Verify AI_MODEL is a supported Gemini model name.'
    };
  }
  if (status === 429 || apiStatus === 'RESOURCE_EXHAUSTED') {
    return {
      httpStatus: 429,
      code: 'AI_RATE_LIMIT',
      error: 'Gemini API quota or rate limit was exceeded. Please try again later or check API billing.'
    };
  }
  if (status === 503 || apiStatus === 'UNAVAILABLE') {
    return {
      httpStatus: 503,
      code: 'AI_SERVICE_UNAVAILABLE',
      error: 'Google Gemini API is temporarily overloaded or unavailable. Try again shortly or configure another supported AI_MODEL.'
    };
  }
  if (status === 400) {
    return {
      httpStatus: 502,
      code: 'AI_BAD_REQUEST',
      error: 'Gemini API rejected the request payload. Check AI_MODEL and input parameters.'
    };
  }
  return {
    httpStatus: 502,
    code: 'AI_PROVIDER_ERROR',
    error: 'Gemini API returned an upstream error. Please try again shortly.'
  };
}

export function extractGeminiText(payload) {
  const candidates = payload?.candidates;
  if (!Array.isArray(candidates) || !candidates.length) return '';
  const parts = candidates[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .filter(p => p && typeof p.text === 'string' && !p.thought)
    .map(p => p.text)
    .join('\n')
    .trim();
}

function buildDeterministicResponse({
  configured,
  reason,
  ctx,
  code = null,
  error = null,
  providerMessage = null
}) {
  return {
    configured: Boolean(configured),
    provider: 'google_gemini',
    mode: ADVISOR_MODE_DETERMINISTIC,
    source: ADVISOR_MODE_DETERMINISTIC,
    reason,
    statusLabel: ADVISOR_LABEL_DETERMINISTIC,
    ...(code ? { code } : {}),
    ...(error ? { error } : {}),
    ...(providerMessage ? { providerMessage } : {}),
    model: null,
    totalKgCO2e: ctx.deterministicSummary.totalKgCO2e,
    dataCompletenessPercent: ctx.deterministicSummary.dataCompletenessPercent,
    deterministicSummary: ctx.deterministicSummary,
    ruleBasedObservations: ctx.deterministicObservations,
    aiRecommendation: null,
    advice: ctx.deterministicObservations,
    disclaimer: DETERMINISTIC_DISCLAIMER
  };
}

function sanitizeLogMessage(value, secret = '') {
  let text = String(value || '').replace(/\s+/g, ' ').trim();
  if (secret) {
    text = text.split(secret).join('[REDACTED]');
  }
  text = text.replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED_KEY]');
  return text.slice(0, 240);
}

function logGeminiEvent(logger, level, event) {
  if (!logger) return;
  const fn = typeof logger[level] === 'function' ? logger[level] : logger.log;
  if (typeof fn !== 'function') return;
  try {
    fn.call(logger, `[gemini-advisor] ${JSON.stringify(event)}`);
  } catch { /* never let logging break advisor responses */ }
}

export async function callGeminiAdvisor({
  question = '',
  audits = [],
  plant = null,
  complianceScreening = null,
  aiConfig,
  fetchImpl = globalThis.fetch,
  logger = console
}) {
  const ctx = buildAdvisorContext({ question, audits, plant, complianceScreening });
  const apiKey = String(aiConfig?.apiKey || '').trim();
  const baseUrl = normalizeGeminiBaseUrl(aiConfig?.baseUrl);
  const model = normalizeGeminiModel(aiConfig?.model);
  const timeoutMs = Math.min(Math.max(Number(aiConfig?.timeoutMs) || DEFAULT_AI_TIMEOUT_MS, 1000), 60_000);

  if (!apiKey) {
    return {
      status: 200,
      body: buildDeterministicResponse({
        configured: false,
        reason: 'not_configured',
        providerMessage: 'Live Green AI Assistant is not configured on this server. Set AI_API_KEY (and optionally AI_MODEL, AI_BASE_URL) in server environment variables to enable Google Gemini responses.',
        ctx
      })
    };
  }

  let endpoint;
  try {
    endpoint = buildGeminiEndpoint(baseUrl, model);
  } catch (err) {
    return {
      status: err.status || 500,
      body: buildDeterministicResponse({
        configured: false,
        reason: 'configuration_error',
        code: err.code || 'AI_CONFIG_ERROR',
        error: err.message,
        ctx
      })
    };
  }

  const promptPayload = {
    question: ctx.safeQuestion,
    plantContext: ctx.cleanPlant,
    emissionsSummary: {
      totalKgCO2e: ctx.deterministicSummary.totalKgCO2e,
      totalTCO2e: ctx.deterministicSummary.totalTCO2e,
      scope1KgCO2e: ctx.deterministicSummary.scope1KgCO2e,
      scope2KgCO2e: ctx.deterministicSummary.scope2KgCO2e,
      scope3KgCO2e: ctx.deterministicSummary.scope3KgCO2e,
      byCategory: ctx.deterministicSummary.byCategory,
      intensityPerUnit: ctx.deterministicSummary.intensityPerUnit,
      dataCompletenessPercent: ctx.deterministicSummary.dataCompletenessPercent
    },
    missingDataChecks: ctx.deterministicSummary.missingDataWarnings,
    complianceScreening: ctx.deterministicSummary.complianceSummary,
    recordsSample: ctx.cleanAudits.slice(0, 60)
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();

  let response;
  try {
    response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: SYSTEM_INSTRUCTION }]
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: JSON.stringify(promptPayload) }]
          }
        ],
        generationConfig: {
          maxOutputTokens: 1500
        }
      }),
      signal: controller.signal
    });
  } catch (err) {
    clearTimeout(timer);
    const elapsedMs = Date.now() - startedAt;
    if (err?.name === 'AbortError' || controller.signal.aborted) {
      logGeminiEvent(logger, 'warn', {
        endpoint,
        model,
        httpStatus: null,
        errorCode: 'AI_TIMEOUT',
        reason: 'timeout',
        elapsedMs
      });
      return {
        status: 504,
        body: buildDeterministicResponse({
          configured: true,
          reason: 'timeout',
          code: 'AI_TIMEOUT',
          error: `Gemini API request timed out after ${Math.round(timeoutMs / 1000)} seconds. Please try again.`,
          ctx
        })
      };
    }
    logGeminiEvent(logger, 'warn', {
      endpoint,
      model,
      httpStatus: null,
      errorCode: 'AI_NETWORK_ERROR',
      reason: 'network_error',
      errorMessage: sanitizeLogMessage(err?.message, apiKey),
      elapsedMs
    });
    return {
      status: 502,
      body: buildDeterministicResponse({
        configured: true,
        reason: 'network_error',
        code: 'AI_NETWORK_ERROR',
        error: 'Could not reach the Google Gemini API endpoint. Check network connectivity and AI_BASE_URL.',
        ctx
      })
    };
  } finally {
    clearTimeout(timer);
  }

  const elapsedMs = Date.now() - startedAt;
  let data;
  try {
    data = await response.json();
  } catch (err) {
    logGeminiEvent(logger, 'warn', {
      endpoint,
      model,
      httpStatus: response.status,
      errorCode: 'AI_INVALID_RESPONSE',
      reason: 'invalid_response',
      parseError: sanitizeLogMessage(err?.message, apiKey),
      elapsedMs
    });
    return {
      status: 502,
      body: buildDeterministicResponse({
        configured: true,
        reason: 'invalid_response',
        code: 'AI_INVALID_RESPONSE',
        error: 'Gemini API returned an unreadable response.',
        ctx
      })
    };
  }

  if (!response.ok) {
    const mapped = classifyGeminiHttpError(response.status, data);
    logGeminiEvent(logger, 'warn', {
      endpoint,
      model,
      httpStatus: response.status,
      errorCode: mapped.code,
      apiStatus: sanitizeLogMessage(data?.error?.status, apiKey) || null,
      apiMessage: sanitizeLogMessage(data?.error?.message, apiKey) || null,
      reason: 'provider_error',
      elapsedMs
    });
    return {
      status: mapped.httpStatus,
      body: buildDeterministicResponse({
        configured: true,
        reason: 'provider_error',
        code: mapped.code,
        error: mapped.error,
        ctx
      })
    };
  }

  const aiText = extractGeminiText(data);
  if (!aiText) {
    const blockReason = data?.promptFeedback?.blockReason || data?.candidates?.[0]?.finishReason || '';
    logGeminiEvent(logger, 'warn', {
      endpoint,
      model,
      httpStatus: response.status,
      errorCode: 'AI_EMPTY_RESPONSE',
      finishReason: sanitizeLogMessage(blockReason, apiKey) || null,
      reason: 'empty_response',
      elapsedMs
    });
    return {
      status: 502,
      body: buildDeterministicResponse({
        configured: true,
        reason: 'empty_response',
        code: 'AI_EMPTY_RESPONSE',
        error: blockReason
          ? 'Gemini API did not return text for this request. Rephrase your question and try again.'
          : 'Gemini API returned an empty response.',
        ctx
      })
    };
  }

  logGeminiEvent(logger, 'info', {
    endpoint,
    model,
    httpStatus: response.status,
    source: ADVISOR_MODE_GEMINI,
    elapsedMs
  });

  return {
    status: 200,
    body: {
      configured: true,
      provider: 'google_gemini',
      mode: ADVISOR_MODE_GEMINI,
      source: ADVISOR_MODE_GEMINI,
      statusLabel: ADVISOR_LABEL_GEMINI,
      model,
      totalKgCO2e: ctx.deterministicSummary.totalKgCO2e,
      dataCompletenessPercent: ctx.deterministicSummary.dataCompletenessPercent,
      deterministicSummary: ctx.deterministicSummary,
      ruleBasedObservations: ctx.deterministicObservations,
      aiRecommendation: aiText,
      advice: aiText,
      disclaimer: GEMINI_DISCLAIMER
    }
  };
}
