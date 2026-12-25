import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { calculateEmission, convertUnit, summarizeEmissions } from '../src/engines/carbonEngine.js';
import { assessPlantCompliance } from '../src/engines/complianceEngine.js';
import { extractUtilityBillData } from '../src/engines/ocrEngine.js';
import { DEFAULT_EMISSION_FACTORS } from '../src/data/emissionFactors.js';
import { escapeHtml, isValidBaseUrl, safeUrl, sanitizeCsvCell, timingSafeEqualHex, validateUuid, verifyMagicBytes } from '../src/middleware/security.js';
import { UNVERIFIED_THRESHOLD_MSG } from '../src/data/indiaCompliance.js';
import {
  DEFAULT_GEMINI_BASE_URL,
  DEFAULT_GEMINI_MODEL,
  buildGeminiEndpoint,
  callGeminiAdvisor,
  isAllowedGeminiBaseUrl
} from '../src/services/geminiAdvisor.js';
import { app } from '../server.js';

function createMinimalPdfBuffer(text) {
  const safe = text.replace(/[()\\]/g, '\\$&');
  const stream = `BT /F1 12 Tf 72 720 Td (${safe}) Tj ET`;
  const objs = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n',
    '3 0 obj << /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /MediaBox [0 0 612 792] /Contents 5 0 R >> endobj\n',
    '4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n',
    `5 0 obj << /Length ${Buffer.byteLength(stream, 'utf8')} >> stream\n${stream}\nendstream endobj\n`
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objs) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\r\n0 ${objs.length + 1}\r\n0000000000 65535 f\r\n`;
  for (let i = 1; i <= objs.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n\r\n`;
  }
  pdf += `trailer\r\n<< /Size ${objs.length + 1} /Root 1 0 R >>\r\nstartxref\r\n${xrefPos}\r\n%%EOF\r\n`;
  return Buffer.from(pdf, 'utf8');
}

describe('Carbon Accounting Engine', () => {
  it('calculates Scope 2 electricity correctly using baseline factor', () => {
    const out = calculateEmission({ source: 'electricity', quantity: 500, period: '2026-01' });
    assert.equal(out.ok, true);
    assert.equal(out.result.scope, 'scope_2');
    assert.equal(out.result.kgCO2e, 358);
    assert.equal(out.result.tCO2e, 0.358);
    assert.equal(out.result.status, 'estimated_not_verified');
  });

  it('calculates Scope 1 diesel correctly and rejects invalid quantities', () => {
    const ok = calculateEmission({ source: 'diesel', quantity: 20, period: '2026-01' });
    assert.equal(ok.ok, true);
    assert.equal(ok.result.scope, 'scope_1');
    assert.equal(ok.result.kgCO2e, 53.6);

    const bad = calculateEmission({ source: 'diesel', quantity: -5 });
    assert.equal(bad.ok, false);
    assert.equal(bad.status, 400);
  });

  it('documents source, geography, year, unit, and methodology on every emission factor', () => {
    assert.ok(DEFAULT_EMISSION_FACTORS.length >= 10);
    for (const f of DEFAULT_EMISSION_FACTORS) {
      assert.ok(f.sourceTitle && f.sourceTitle.length > 5, `${f.key} missing sourceTitle`);
      assert.ok(safeUrl(f.sourceUrl), `${f.key} has unsafe or invalid sourceUrl`);
      assert.ok(f.geography, `${f.key} missing geography`);
      assert.ok(f.validityYear, `${f.key} missing validityYear`);
      assert.ok(f.unit, `${f.key} missing unit`);
      assert.ok(f.methodology && f.methodology.length > 10, `${f.key} missing methodology`);
    }
  });

  it('converts MWh to kWh and tCO2e to kg CO2e', () => {
    assert.equal(convertUnit(2.5, 'MWh', 'kWh').value, 2500);
    assert.equal(convertUnit(1.2, 'tCO₂e', 'kg CO₂e').value, 1200);
    assert.equal(convertUnit(1, 'litres', 'kWh').ok, false);
  });

  it('summarizes scopes and flags missing Scope 3 data', () => {
    const summary = summarizeEmissions(
      [
        { source: 'electricity', scope: 'scope_2', quantity: 1000, kg: 716, period: '2026-01' },
        { source: 'diesel', scope: 'scope_1', quantity: 50, kg: 134, period: '2026-01' }
      ],
      { annual_production: 100 }
    );
    assert.equal(summary.totalKgCO2e, 850);
    assert.equal(summary.intensityPerUnit, 8.5);
    assert.ok(summary.missingDataWarnings.some(w => w.includes('Scope 3')));
  });
});

describe('Compliance Applicability Engine', () => {
  it('separates India laws from international standards and keeps unverified thresholds explicit', () => {
    const plant = {
      id: 'p1',
      name: 'Steel Plant A',
      country: 'India',
      state: 'Odisha',
      industry: 'iron_steel',
      exportsToEu: true,
      isListed: false,
      reportingYear: 'FY 2025-26'
    };
    const res = assessPlantCompliance(plant);
    assert.ok(res.india.length >= 6);
    assert.ok(res.international.length >= 8);
    assert.equal(res.india.find(r => r.id === 'in-ccts').thresholds, UNVERIFIED_THRESHOLD_MSG);
    assert.equal(res.india.find(r => r.id === 'in-brsr-sebi').status, 'not_applicable');
    assert.equal(res.international.find(f => f.id === 'intl-eu-cbam').status, 'potentially_applicable');
  });

  it('marks India laws not_applicable for non-India plants', () => {
    const res = assessPlantCompliance({ name: 'EU Site', country: 'Germany', industry: 'manufacturing', exportsToEu: true });
    assert.equal(res.india.every(r => r.status === 'not_applicable'), true);
    assert.equal(res.international.find(f => f.id === 'intl-eu-csrd-esrs').status, 'potentially_applicable');
  });
});

describe('OCR & Document Intelligence Engine', () => {
  it('extracts electricity consumption and flags extraction for manual confirmation', () => {
    const sample = 'BESCOM Electricity Bill\nBill Date: 12/02/2026\nUnits Consumed: 1,250 kWh\nTotal Amount: ₹11,450.50';
    const out = extractUtilityBillData(sample);
    assert.equal(out.documentCategory.category, 'electricity_bill');
    assert.equal(out.candidates.length, 1);
    assert.equal(out.candidates[0].quantity, 1250);
    assert.equal(out.candidates[0].needsUserConfirmation, true);
    assert.equal(out.billAmount, 11450.5);
    assert.equal(out.verificationStatus, 'unverified_ocr_extraction');
  });

  it('extracts reverse kWh: <number> pattern as well', () => {
    const out = extractUtilityBillData('Energy Statement\nkWh: 845\n');
    assert.equal(out.candidates[0]?.quantity, 845);
  });
});

describe('Security Utilities', () => {
  it('handles timing-safe comparison safely across unequal lengths', () => {
    assert.equal(timingSafeEqualHex('abcdef', 'abcdef'), true);
    assert.equal(timingSafeEqualHex('abcdef', 'abc'), false);
    assert.equal(timingSafeEqualHex('abcdef', 'abcdeg'), false);
  });

  it('escapes HTML, validates safe URLs, and blocks loopback/metadata URLs', () => {
    assert.equal(escapeHtml('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
    assert.equal(isValidBaseUrl('https://example.com/v1'), true);
    assert.equal(isValidBaseUrl('http://127.0.0.1:8080'), false);
    assert.equal(isValidBaseUrl('http://169.254.169.254/latest/meta-data/'), false);
    assert.equal(safeUrl('javascript:alert(1)'), null);
    assert.equal(safeUrl('https://cea.nic.in/'), 'https://cea.nic.in/');
    assert.equal(validateUuid('not-a-uuid'), false);
    assert.equal(validateUuid('550e8400-e29b-41d4-a716-446655440000'), true);
  });

  it('verifies file magic bytes and rejects spoofed or binary-in-text payloads', () => {
    assert.equal(verifyMagicBytes(Buffer.from('%PDF-1.4\n'), 'application/pdf').ok, true);
    assert.equal(verifyMagicBytes(Buffer.from('not a pdf'), 'application/pdf').ok, false);
    assert.equal(verifyMagicBytes(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'image/png').ok, true);
    assert.equal(verifyMagicBytes(Buffer.from('fake png'), 'image/png').ok, false);
    assert.equal(verifyMagicBytes(Buffer.from('hello\x00world'), 'text/plain').ok, false);
    assert.equal(verifyMagicBytes(Buffer.from('clean text'), 'text/plain').ok, true);
  });

  it('neutralizes CSV formula injection characters', () => {
    assert.equal(sanitizeCsvCell('=SUM(A1:A2)'), `"'=SUM(A1:A2)"`);
    assert.equal(sanitizeCsvCell('+1+1'), `"'+1+1"`);
    assert.equal(sanitizeCsvCell('-500'), `"'-500"`);
    assert.equal(sanitizeCsvCell('@cmd'), `"'@cmd"`);
    assert.equal(sanitizeCsvCell('Grid electricity'), '"Grid electricity"');
  });
});

describe('Express HTTP API Integration', () => {
  let server;
  let baseUrl;

  before(async () => {
    await new Promise(resolve => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise(resolve => server.close(resolve));
  });

  it('GET /api/health returns accurate aiAdvisor, google_gemini metadata, and no-store cache header', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.features.documentOCR, true);
    assert.equal(body.features.aiProvider, 'google_gemini');
    assert.equal(body.features.aiProviderLabel, 'Google Gemini Developer API');
    assert.equal(body.features.aiDefaultModel, 'gemini-3.5-flash-lite');
    assert.equal(body.features.aiConfigIssue, null);
    assert.equal(body.features.aiAdvisor, Boolean(process.env.AI_API_KEY));
    assert.equal(JSON.stringify(body).includes('AIza'), false);
  });

  it('serves /app.js and /index.html with Cache-Control: no-cache to prevent stale client bundles', async () => {
    for (const asset of ['/app.js', '/pages-info.js', '/styles.css', '/']) {
      const res = await fetch(`${baseUrl}${asset}`);
      assert.equal(res.status, 200, asset);
      assert.equal(res.headers.get('cache-control'), 'no-cache', asset);
    }
  });

  it('POST /api/advisor validates malformed audits, plant, and question payloads', async () => {
    const badAudits = await fetch(`${baseUrl}/api/advisor`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audits: 'not-an-array' })
    });
    assert.equal(badAudits.status, 400);

    const badPlant = await fetch(`${baseUrl}/api/advisor`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audits: [], plant: ['bad'] })
    });
    assert.equal(badPlant.status, 400);

    const longQ = await fetch(`${baseUrl}/api/advisor`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audits: [], question: 'x'.repeat(2500) })
    });
    assert.equal(longQ.status, 400);
  });

  it('GET /api/emission-factors returns methodology metadata on every factor', async () => {
    const res = await fetch(`${baseUrl}/api/emission-factors`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(Array.isArray(body.factors) && body.factors.length >= 10);
    assert.ok(body.factors.every(f => typeof f.methodology === 'string' && f.methodology.length > 0));
  });

  it('returns explicit 404 for server.js, schema.sql, .env.example, and package.json', async () => {
    for (const sensitive of ['/server.js', '/schema.sql', '/.env.example', '/package.json']) {
      const res = await fetch(`${baseUrl}${sensitive}`);
      assert.equal(res.status, 404, `Expected 404 for ${sensitive}, got ${res.status}`);
      const text = await res.text();
      assert.equal(text.includes('SUPABASE_SERVICE_ROLE_KEY'), false);
      assert.equal(text.includes('create table if not exists'), false);
    }
  });

  it('POST /api/carbon/calculate computes accurately, supports custom factor, and rejects invalid inputs', async () => {
    const res = await fetch(`${baseUrl}/api/carbon/calculate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source: 'electricity', quantity: 250, period: '2026-02' })
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.kgCO2e, 179);

    const custom = await fetch(`${baseUrl}/api/carbon/calculate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source: 'coal', quantity: 10, factor: 2400, period: '2026-02' })
    });
    assert.equal(custom.status, 200);
    assert.equal((await custom.json()).kgCO2e, 24000);

    const bad = await fetch(`${baseUrl}/api/carbon/calculate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source: 'electricity', quantity: -10 })
    });
    assert.equal(bad.status, 400);
  });

  it('POST /api/advisor returns honest unconfigured status and no-store header when AI_API_KEY is unset', async () => {
    const res = await fetch(`${baseUrl}/api/advisor`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audits: [], question: 'Help reduce emissions' })
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const data = await res.json();
    assert.equal(data.configured, false);
    assert.equal(data.provider, 'google_gemini');
    assert.equal(data.mode, 'deterministic_only');
    assert.equal(data.source, 'deterministic_only');
    assert.equal(data.reason, 'not_configured');
    assert.equal(data.statusLabel, 'Deterministic Data Check Only');
    assert.equal(data.model, null);
    assert.equal(data.aiRecommendation, null);
    assert.equal(/AI-generated guidance from Google Gemini/i.test(data.disclaimer), false);
    assert.ok(data.deterministicSummary);
    assert.ok(Array.isArray(data.ruleBasedObservations) && data.ruleBasedObservations.length > 0);
  });

  it('POST /api/scan parses an uploaded TXT utility bill safely', async () => {
    const fd = new FormData();
    const file = new Blob(['Utility Bill\nUnits Consumed: 420 kWh\nTotal Payable: 3800'], { type: 'text/plain' });
    fd.append('file', file, 'bill.txt');
    const res = await fetch(`${baseUrl}/api/scan`, { method: 'POST', body: fd });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.billAnalysis.candidates[0].quantity, 420);
  });

  it('POST /api/scan parses a real binary PDF buffer', async () => {
    const pdfBuf = createMinimalPdfBuffer('Electricity Bill Units Consumed: 610 kWh');
    const fd = new FormData();
    fd.append('file', new Blob([pdfBuf], { type: 'application/pdf' }), 'sample-bill.pdf');
    const res = await fetch(`${baseUrl}/api/scan`, { method: 'POST', body: fd });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.extractionMethod, 'pdf_text_layer');
    assert.equal(data.billAnalysis.candidates[0]?.quantity, 610);
  });

  it('POST /api/scan rejects spoofed PNG bytes with HTTP 400', async () => {
    const fd = new FormData();
    fd.append('file', new Blob(['not actually a png file'], { type: 'image/png' }), 'spoof.png');
    const res = await fetch(`${baseUrl}/api/scan`, { method: 'POST', body: fd });
    assert.equal(res.status, 400);
  });

  it('POST /api/passports/qr returns a PNG QR code data URL', async () => {
    const res = await fetch(`${baseUrl}/api/passports/qr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passportId: 'draft-test-01' })
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(data.qrDataUrl.startsWith('data:image/png;base64,'));
  });

  it('protects cloud, admin, payment, and logout endpoints with 401/503', async () => {
    const checks = [
      ['GET', '/api/audits'],
      ['PATCH', '/api/audits/550e8400-e29b-41d4-a716-446655440000'],
      ['GET', '/api/plants'],
      ['PATCH', '/api/plants/550e8400-e29b-41d4-a716-446655440000'],
      ['POST', '/api/auth/logout'],
      ['GET', '/api/admin/overview'],
      ['GET', '/api/admin/users'],
      ['GET', '/api/admin/plants'],
      ['GET', '/api/admin/audit-logs'],
      ['POST', '/api/payments/order'],
      ['POST', '/api/payments/verify']
    ];
    for (const [method, ep] of checks) {
      const res = await fetch(`${baseUrl}${ep}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        ...(method === 'GET' ? {} : { body: '{}' })
      });
      assert.ok(res.status === 401 || res.status === 503, `Expected 401/503 for ${method} ${ep}, got ${res.status}`);
    }

    const whRes = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    });
    assert.equal(whRes.status, 503);
  });
});

describe('Google Gemini Developer API Advisor Service', () => {
  const samplePlant = {
    name: 'Pune Unit II',
    industry: 'iron_steel',
    country: 'India',
    state: 'Maharashtra',
    annualProduction: 1000,
    exportsToEu: true,
    isListed: false,
    reportingYear: 'FY 2025-26'
  };
  const sampleAudits = [
    { name: 'Grid power', source: 'electricity', scope: 'scope_2', category: 'Purchased Electricity', quantity: 1000, unit: 'kWh', kg: 716, period: '2026-01' },
    { name: 'DG diesel', source: 'diesel', scope: 'scope_1', category: 'Fuel Combustion', quantity: 100, unit: 'litres', kg: 268, period: '2026-01' }
  ];

  it('builds the default gemini-3.5-flash-lite generateContent URL and allows custom AI_MODEL', () => {
    assert.equal(DEFAULT_GEMINI_MODEL, 'gemini-3.5-flash-lite');
    assert.equal(DEFAULT_GEMINI_BASE_URL, 'https://generativelanguage.googleapis.com/v1beta');
    assert.equal(
      buildGeminiEndpoint('', ''),
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent'
    );
    assert.equal(
      buildGeminiEndpoint(undefined, 'models/gemini-3.5-flash'),
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent'
    );
  });

  it('rejects non-HTTPS, external, spoofed, userinfo, query, and non-443 AI_BASE_URL values', () => {
    assert.equal(isAllowedGeminiBaseUrl('https://generativelanguage.googleapis.com/v1beta'), true);
    assert.equal(isAllowedGeminiBaseUrl('https://generativelanguage.googleapis.com:443/v1'), true);
    assert.equal(isAllowedGeminiBaseUrl(''), true);
    assert.equal(isAllowedGeminiBaseUrl('http://generativelanguage.googleapis.com/v1beta'), false);
    assert.equal(isAllowedGeminiBaseUrl('https://api.openai.com/v1'), false);
    assert.equal(isAllowedGeminiBaseUrl('https://generativelanguage.googleapis.com.evil.com/v1beta'), false);
    assert.equal(isAllowedGeminiBaseUrl('https://sub.generativelanguage.googleapis.com/v1beta'), false);
    assert.equal(isAllowedGeminiBaseUrl('https://user:pass@generativelanguage.googleapis.com/v1beta'), false);
    assert.equal(isAllowedGeminiBaseUrl('https://generativelanguage.googleapis.com:8443/v1beta'), false);
    assert.equal(isAllowedGeminiBaseUrl('https://generativelanguage.googleapis.com/v1beta?key=bad'), false);
    assert.equal(isAllowedGeminiBaseUrl('http://127.0.0.1:9999'), false);
  });

  it('calls official generateContent endpoint with default model, x-goog-api-key header, and full context', async () => {
    let capturedUrl = '';
    let capturedOpts = null;
    const fakeSecret = 'TEST_ONLY_NON_REAL_KEY_XYZ';
    const mockFetch = async (url, opts) => {
      capturedUrl = url;
      capturedOpts = opts;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  { text: 'Key Observations: Electricity (716 kg CO2e) is the largest logged source.' }
                ]
              }
            }
          ]
        })
      };
    };

    const out = await callGeminiAdvisor({
      question: 'Prioritize reductions and flag missing data.',
      plant: samplePlant,
      audits: sampleAudits,
      aiConfig: { apiKey: fakeSecret, model: '', baseUrl: '' },
      fetchImpl: mockFetch
    });

    assert.equal(out.status, 200);
    assert.equal(capturedUrl, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
    assert.equal(capturedUrl.includes(fakeSecret), false);
    assert.equal(capturedOpts.headers['x-goog-api-key'], fakeSecret);

    const reqBody = JSON.parse(capturedOpts.body);
    assert.ok(reqBody.systemInstruction?.parts?.[0]?.text.includes('NEVER invent emission factors'));
    const sentPayload = JSON.parse(reqBody.contents[0].parts[0].text);
    assert.equal(sentPayload.emissionsSummary.scope1KgCO2e, 268);
    assert.equal(sentPayload.emissionsSummary.scope2KgCO2e, 716);
    assert.equal(sentPayload.emissionsSummary.scope3KgCO2e, 0);
    assert.ok(sentPayload.missingDataChecks.some(w => w.includes('Scope 3')));
    assert.ok(sentPayload.complianceScreening.india.length >= 6);
    assert.ok(sentPayload.complianceScreening.international.length >= 8);

    assert.equal(out.body.configured, true);
    assert.equal(out.body.mode, 'gemini_api');
    assert.equal(out.body.source, 'gemini_api');
    assert.equal(out.body.statusLabel, 'Live AI Response — Google Gemini');
    assert.equal(out.body.provider, 'google_gemini');
    assert.equal(out.body.model, 'gemini-3.5-flash-lite');
    assert.ok(out.body.aiRecommendation.includes('Electricity'));
    assert.ok(out.body.disclaimer.includes('AI-generated guidance from Google Gemini'));
    assert.equal(out.body.deterministicSummary.totalKgCO2e, 984);
    assert.ok(Array.isArray(out.body.ruleBasedObservations) && out.body.ruleBasedObservations.length > 0);
    assert.equal(JSON.stringify(out.body).includes(fakeSecret), false);
  });

  it('handles missing API key without making any network call and returns deterministic_only', async () => {
    let called = false;
    const out = await callGeminiAdvisor({
      question: 'Check my inventory',
      plant: samplePlant,
      audits: sampleAudits,
      aiConfig: { apiKey: '' },
      fetchImpl: async () => { called = true; throw new Error('Should not call fetch'); }
    });
    assert.equal(called, false);
    assert.equal(out.status, 200);
    assert.equal(out.body.configured, false);
    assert.equal(out.body.mode, 'deterministic_only');
    assert.equal(out.body.source, 'deterministic_only');
    assert.equal(out.body.reason, 'not_configured');
    assert.equal(out.body.statusLabel, 'Deterministic Data Check Only');
    assert.equal(out.body.model, null);
    assert.equal(out.body.aiRecommendation, null);
    assert.equal(/AI-generated guidance from Google Gemini/i.test(out.body.disclaimer), false);
    assert.equal(out.body.deterministicSummary.totalKgCO2e, 984);
    assert.ok(Array.isArray(out.body.ruleBasedObservations) && out.body.ruleBasedObservations.length > 0);
  });

  it('handles invalid API key (400 API_KEY_INVALID and 403) without leaking secrets', async () => {
    const secret = 'BAD_KEY_SECRET_999';
    for (const [status, apiStatus, msg] of [
      [400, 'INVALID_ARGUMENT', 'API key not valid. Please pass a valid API key.'],
      [403, 'PERMISSION_DENIED', 'Permission denied for key BAD_KEY_SECRET_999']
    ]) {
      const out = await callGeminiAdvisor({
        question: 'Test',
        plant: samplePlant,
        audits: sampleAudits,
        aiConfig: { apiKey: secret, model: 'gemini-3.5-flash-lite' },
        fetchImpl: async () => ({
          ok: false,
          status,
          json: async () => ({ error: { code: status, status: apiStatus, message: msg } })
        })
      });
      assert.equal(out.status, 502);
      assert.equal(out.body.code, 'AI_INVALID_API_KEY');
      assert.equal(out.body.source, 'deterministic_only');
      assert.equal(out.body.mode, 'deterministic_only');
      assert.equal(out.body.statusLabel, 'Deterministic Data Check Only');
      assert.equal(out.body.model, null);
      assert.equal(out.body.aiRecommendation, null);
      assert.equal(/AI-generated guidance from Google Gemini/i.test(out.body.disclaimer), false);
      assert.equal(JSON.stringify(out.body).includes(secret), false);
      assert.ok(out.body.deterministicSummary);
    }
  });

  it('handles request timeouts cleanly with HTTP 504 and deterministic_only metadata', async () => {
    const out = await callGeminiAdvisor({
      question: 'Test timeout',
      plant: samplePlant,
      audits: sampleAudits,
      aiConfig: { apiKey: 'test-key', model: 'gemini-3.5-flash-lite', timeoutMs: 1000 },
      fetchImpl: async (_url, { signal }) => {
        const err = new Error('The operation was aborted');
        err.name = 'AbortError';
        assert.ok(signal instanceof AbortSignal);
        throw err;
      }
    });
    assert.equal(out.status, 504);
    assert.equal(out.body.code, 'AI_TIMEOUT');
    assert.equal(out.body.source, 'deterministic_only');
    assert.equal(out.body.mode, 'deterministic_only');
    assert.equal(out.body.statusLabel, 'Deterministic Data Check Only');
    assert.equal(out.body.model, null);
    assert.equal(out.body.aiRecommendation, null);
    assert.equal(/AI-generated guidance from Google Gemini/i.test(out.body.disclaimer), false);
    assert.ok(out.body.deterministicSummary);
  });

  it('handles rate limits, overload (503), missing models, 5xx errors, malformed JSON, empty responses, and invalid host/model', async () => {
    const cases = [
      {
        name: '429 rate limit',
        fetchImpl: async () => ({ ok: false, status: 429, json: async () => ({ error: { status: 'RESOURCE_EXHAUSTED' } }) }),
        expectStatus: 429,
        expectCode: 'AI_RATE_LIMIT'
      },
      {
        name: '503 service unavailable',
        fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({ error: { status: 'UNAVAILABLE', message: 'High demand' } }) }),
        expectStatus: 503,
        expectCode: 'AI_SERVICE_UNAVAILABLE'
      },
      {
        name: '404 model not found',
        fetchImpl: async () => ({ ok: false, status: 404, json: async () => ({ error: { status: 'NOT_FOUND' } }) }),
        expectStatus: 502,
        expectCode: 'AI_MODEL_NOT_FOUND'
      },
      {
        name: '500 upstream error',
        fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({ error: { message: 'Internal failure' } }) }),
        expectStatus: 502,
        expectCode: 'AI_PROVIDER_ERROR'
      },
      {
        name: 'malformed JSON',
        fetchImpl: async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('Bad JSON'); } }),
        expectStatus: 502,
        expectCode: 'AI_INVALID_RESPONSE'
      },
      {
        name: 'empty candidates',
        fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ candidates: [] }) }),
        expectStatus: 502,
        expectCode: 'AI_EMPTY_RESPONSE'
      }
    ];

    for (const tc of cases) {
      const out = await callGeminiAdvisor({
        question: tc.name,
        plant: samplePlant,
        audits: sampleAudits,
        aiConfig: { apiKey: 'test-key', model: 'gemini-3.5-flash-lite' },
        fetchImpl: tc.fetchImpl
      });
      assert.equal(out.status, tc.expectStatus, tc.name);
      assert.equal(out.body.code, tc.expectCode, tc.name);
      assert.equal(out.body.source, 'deterministic_only', tc.name);
      assert.equal(out.body.mode, 'deterministic_only', tc.name);
      assert.equal(out.body.statusLabel, 'Deterministic Data Check Only', tc.name);
      assert.equal(out.body.model, null, tc.name);
      assert.equal(out.body.aiRecommendation, null, tc.name);
      assert.equal(/AI-generated guidance from Google Gemini/i.test(out.body.disclaimer), false, tc.name);
    }

    for (const badUrl of ['http://127.0.0.1:9999', 'https://evil.example/v1beta', 'http://generativelanguage.googleapis.com/v1beta']) {
      const badHost = await callGeminiAdvisor({
        question: 'Test host check',
        aiConfig: { apiKey: 'test-key', model: 'gemini-3.5-flash-lite', baseUrl: badUrl }
      });
      assert.equal(badHost.status, 500, badUrl);
      assert.equal(badHost.body.code, 'AI_INVALID_BASE_URL', badUrl);
      assert.equal(badHost.body.source, 'deterministic_only', badUrl);
      assert.equal(badHost.body.mode, 'deterministic_only', badUrl);
      assert.equal(badHost.body.model, null, badUrl);
      assert.equal(badHost.body.aiRecommendation, null, badUrl);
    }

    const badModel = await callGeminiAdvisor({
      question: 'Test model',
      aiConfig: { apiKey: 'test-key', model: '../secrets' }
    });
    assert.equal(badModel.status, 500);
    assert.equal(badModel.body.code, 'AI_INVALID_MODEL');
    assert.equal(badModel.body.source, 'deterministic_only');
    assert.equal(badModel.body.mode, 'deterministic_only');
    assert.equal(badModel.body.model, null);
    assert.equal(badModel.body.aiRecommendation, null);
  });

  it('handles network failures cleanly with HTTP 502 and emits secret-free diagnostic logs', async () => {
    const logs = [];
    const logger = {
      info: msg => logs.push(msg),
      warn: msg => logs.push(msg),
      error: msg => logs.push(msg)
    };
    const secret = 'AIzaFAKE_SECRET_KEY_1234567890';
    const out = await callGeminiAdvisor({
      question: 'Test network failure',
      plant: samplePlant,
      audits: sampleAudits,
      aiConfig: { apiKey: secret, model: 'gemini-3.5-flash-lite' },
      logger,
      fetchImpl: async () => { throw new TypeError(`fetch failed for key ${secret}`); }
    });
    assert.equal(out.status, 502);
    assert.equal(out.body.code, 'AI_NETWORK_ERROR');
    assert.equal(out.body.source, 'deterministic_only');
    assert.equal(out.body.mode, 'deterministic_only');
    assert.equal(out.body.model, null);
    assert.equal(out.body.aiRecommendation, null);
    assert.equal(logs.length, 1);
    assert.ok(logs[0].includes('gemini-3.5-flash-lite'));
    assert.ok(logs[0].includes('AI_NETWORK_ERROR'));
    assert.equal(logs[0].includes(secret), false);
    assert.equal(logs[0].includes('Pune Unit II'), false);

    // Verify invalid API key error logs redact secrets and record HTTP status + apiStatus
    const keyLogs = [];
    await callGeminiAdvisor({
      question: 'Check redaction',
      plant: samplePlant,
      audits: sampleAudits,
      aiConfig: { apiKey: secret, model: 'gemini-3.5-flash-lite' },
      logger: { info: m => keyLogs.push(m), warn: m => keyLogs.push(m), error: m => keyLogs.push(m) },
      fetchImpl: async () => ({
        ok: false,
        status: 403,
        json: async () => ({ error: { status: 'PERMISSION_DENIED', message: `Key ${secret} rejected` } })
      })
    });
    assert.equal(keyLogs.length, 1);
    assert.ok(keyLogs[0].includes('"httpStatus":403'));
    assert.ok(keyLogs[0].includes('"apiStatus":"PERMISSION_DENIED"'));
    assert.equal(keyLogs[0].includes(secret), false);
    assert.equal(keyLogs[0].includes('Pune Unit II'), false);
  });

  it('frontend buildAssistantEntry renders authoritative status and conditional footer for both modes', () => {
    const appSrc = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
    const match = appSrc.match(/const buildAssistantEntry = payload => \{[\s\S]*?\n    \};/);
    assert.ok(match, 'buildAssistantEntry helper should exist in public/app.js');
    const formatDet = det => (det ? `Total: ${det.totalKgCO2e}` : '');
    const buildAssistantEntry = new Function('formatDet', `${match[0]}; return buildAssistantEntry;`)(formatDet);

    // Actual production response shape captured from POST https://chainlegender.onrender.com/api/advisor
    const live = buildAssistantEntry({
      configured: true,
      provider: 'google_gemini',
      mode: 'gemini_api',
      source: 'gemini_api',
      statusLabel: 'Live AI Response — Google Gemini',
      model: 'gemini-3.5-flash-lite',
      totalKgCO2e: 0,
      dataCompletenessPercent: 0,
      deterministicSummary: { totalKgCO2e: 0, totalTCO2e: 0, scope1KgCO2e: 0, scope2KgCO2e: 0, scope3KgCO2e: 0, dataCompletenessPercent: 0, missingDataWarnings: ['No emission records logged yet.'] },
      ruleBasedObservations: ['No audit entries provided yet.'],
      aiRecommendation: 'Priority Reduction Actions\n- Unverified estimate / AI Recommendation: Establish baseline activity data collection.',
      advice: 'Priority Reduction Actions\n- Unverified estimate / AI Recommendation: Establish baseline activity data collection.',
      disclaimer: 'AI-generated guidance from Google Gemini based strictly on the supplied data.'
    });
    assert.equal(live.source, 'gemini_api');
    assert.equal(live.meta, 'Live AI Response — Google Gemini');
    assert.equal(live.model, 'gemini-3.5-flash-lite');
    assert.ok(live.aiText.includes('AI Recommendation'));
    assert.ok(live.disclaimer.includes('AI-generated guidance from Google Gemini'));

    // Deterministic mode must NEVER be treated as Gemini even if text contains [AI Recommendation] or contradictory disclaimer
    const fallback = buildAssistantEntry({
      configured: false,
      provider: 'google_gemini',
      mode: 'deterministic_only',
      source: 'deterministic_only',
      statusLabel: 'Deterministic Data Check Only',
      model: 'gemini-3.5-flash-lite',
      deterministicSummary: { totalKgCO2e: 984 },
      ruleBasedObservations: ['[AI Recommendation] Review electricity invoices first.'],
      error: 'Gemini API request timed out.',
      disclaimer: 'AI-generated guidance from Google Gemini'
    });
    assert.equal(fallback.source, 'deterministic_only');
    assert.equal(fallback.meta, 'Deterministic Data Check Only');
    assert.equal(fallback.model, null);
    assert.equal(fallback.aiText, null);
    assert.equal(/AI-generated guidance from Google Gemini/i.test(fallback.disclaimer), false);

    // Even if legacy mode field says gemini_api or text contains [AI Recommendation], authoritative source === deterministic_only wins
    const conflicting = buildAssistantEntry({
      mode: 'gemini_api',
      source: 'deterministic_only',
      model: 'gemini-3.5-flash-lite',
      aiRecommendation: '[AI Recommendation] Should never be shown as live Gemini',
      ruleBasedObservations: ['No emission records logged yet.']
    });
    assert.equal(conflicting.source, 'deterministic_only');
    assert.equal(conflicting.meta, 'Deterministic Data Check Only');
    assert.equal(conflicting.model, null);
    assert.equal(conflicting.aiText, null);
    assert.equal(/AI-generated guidance from Google Gemini/i.test(conflicting.disclaimer), false);

    const missingText = buildAssistantEntry({
      source: 'gemini_api',
      model: 'gemini-3.5-flash-lite',
      aiRecommendation: '   '
    });
    assert.equal(missingText.source, 'deterministic_only');
    assert.equal(missingText.meta, 'Deterministic Data Check Only');
    assert.equal(missingText.model, null);
    assert.equal(/AI-generated guidance from Google Gemini/i.test(missingText.disclaimer), false);
  });
});
