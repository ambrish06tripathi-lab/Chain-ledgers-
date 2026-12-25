import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';

import { calculateEmission, convertUnit, summarizeEmissions } from '../src/engines/carbonEngine.js';
import { assessPlantCompliance } from '../src/engines/complianceEngine.js';
import { extractUtilityBillData } from '../src/engines/ocrEngine.js';
import { DEFAULT_EMISSION_FACTORS } from '../src/data/emissionFactors.js';
import { escapeHtml, isValidBaseUrl, safeUrl, sanitizeCsvCell, timingSafeEqualHex, validateUuid, verifyMagicBytes } from '../src/middleware/security.js';
import { UNVERIFIED_THRESHOLD_MSG } from '../src/data/indiaCompliance.js';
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
    assert.equal(isValidBaseUrl('https://api.openai.com/v1'), true);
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

  it('GET /api/health returns healthy feature flags', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.features.documentOCR, true);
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

  it('POST /api/advisor returns honest unconfigured status when AI_API_KEY is unset', async () => {
    const res = await fetch(`${baseUrl}/api/advisor`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audits: [], question: 'Help reduce emissions' })
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.configured, false);
    assert.equal(data.mode, 'not_configured');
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
