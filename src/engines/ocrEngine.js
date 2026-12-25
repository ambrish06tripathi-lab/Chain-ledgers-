import Tesseract from 'tesseract.js';
import { createRequire } from 'node:module';
import { DEFAULT_EMISSION_FACTORS } from '../data/emissionFactors.js';
import { verifyMagicBytes } from '../middleware/security.js';

const require = createRequire(import.meta.url);
// Import internal pdf-parse implementation directly to avoid upstream test-file side effect in ESM/Node 22
let pdfParseFn = null;
async function getPdfParse() {
  if (pdfParseFn) return pdfParseFn;
  try {
    pdfParseFn = require('pdf-parse/lib/pdf-parse.js');
  } catch {
    const mod = await import('pdf-parse');
    pdfParseFn = mod.default || mod;
  }
  return pdfParseFn;
}

const FACTOR_LOOKUP = new Map(DEFAULT_EMISSION_FACTORS.map(f => [f.key, f]));

export function classifyDocument(text) {
  const lower = String(text || '').toLowerCase();
  if (/(electricity|kwh|discom|power bill|meter reading|energy charges|bescom|msedcl|tata power|bses)/.test(lower)) {
    return { category: 'electricity_bill', label: 'Electricity Bill' };
  }
  if (/(diesel|petrol|fuel|hsd|lpg|png|natural gas|scm|litre|fuel station)/.test(lower)) {
    return { category: 'fuel_bill', label: 'Fuel / Gas Bill' };
  }
  if (/(waste|hazardous|tsdf|manifest|recycling|disposal|scrap)/.test(lower)) {
    return { category: 'waste_record', label: 'Waste Record' };
  }
  if (/(production|tonnes produced|output|batch|manufacturing yield)/.test(lower)) {
    return { category: 'production_report', label: 'Production Report' };
  }
  if (/(consent to operate|cto|cte|spcb|cpcb|form v|form 4|compliance)/.test(lower)) {
    return { category: 'compliance_document', label: 'Compliance Document' };
  }
  if (/(energy audit|boiler|steam|toe|specific energy consumption)/.test(lower)) {
    return { category: 'energy_report', label: 'Energy Report' };
  }
  return { category: 'other_document', label: 'General Plant Document' };
}

export function extractUtilityBillData(text) {
  const input = String(text || '').replace(/\u00a0/g, ' ');

  const patterns = [
    {
      source: 'electricity',
      regex: /(?:units consumed|energy consumed|total consumption|consumption|units|kwh)\s*[:=\-]?\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*(?:kwh|units?)\b/gi,
      confidenceBase: 0.78
    },
    {
      source: 'electricity',
      regex: /(?:kwh\s*(?:consumed|used|usage)?)\s*[:=\-]\s*([0-9][0-9,]*(?:\.[0-9]+)?)\b/gi,
      confidenceBase: 0.7
    },
    {
      source: 'diesel',
      regex: /(?:diesel|hsd)(?:\s+(?:consumption|used|quantity|qty))?\s*[:=\-]?\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*(?:litres?|liters?|ltrs?|ltr|l)\b/gi,
      confidenceBase: 0.74
    },
    {
      source: 'petrol',
      regex: /(?:petrol|gasoline)(?:\s+(?:consumption|used|quantity|qty))?\s*[:=\-]?\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*(?:litres?|liters?|ltrs?|ltr|l)\b/gi,
      confidenceBase: 0.72
    },
    {
      source: 'lpg',
      regex: /(?:lpg|liquefied petroleum gas)(?:\s+(?:consumption|quantity|used))?\s*[:=\-]?\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*(?:kg|kilograms?)\b/gi,
      confidenceBase: 0.74
    },
    {
      source: 'gas',
      regex: /(?:png|piped natural gas|natural gas)(?:\s+(?:consumption|quantity|used))?\s*[:=\-]?\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*(?:standard\s*m(?:3|³)|scm|m(?:3|³))\b/gi,
      confidenceBase: 0.72
    }
  ];

  const candidates = [];
  const seenKeys = new Set();

  for (const item of patterns) {
    for (const match of input.matchAll(item.regex)) {
      const rawNum = match[1].replace(/,/g, '');
      const quantity = Number(rawNum);
      if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1e9) continue;

      const dedupeKey = `${item.source}:${quantity}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);

      const info = FACTOR_LOOKUP.get(item.source);
      if (!info) continue;

      const uncertain = quantity > 1e7 || !rawNum.includes('.') && rawNum.length >= 6;
      candidates.push({
        source: info.key,
        label: info.label,
        scope: info.scope,
        quantity,
        unit: info.unit,
        emissionFactorKgCO2ePerUnit: info.factor,
        estimatedKgCO2e: Number((quantity * info.factor).toFixed(3)),
        factorNote: info.note,
        evidence: match[0].slice(0, 120),
        confidence: uncertain ? 'low' : 'medium',
        confidenceScore: uncertain ? 0.52 : item.confidenceBase,
        flaggedForReview: true,
        needsUserConfirmation: true
      });
    }
  }

  const amountMatch = input.match(
    /(?:total amount|amount due|net payable|bill amount|total payable|grand total)[^\d₹$]{0,30}(?:₹|rs\.?|inr|\$)?\s*([\d,]+(?:\.\d{1,2})?)/i
  );
  const dateMatch = input.match(/\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b/);
  const periodMatch = input.match(/\b(20\d{2}[-/](?:0[1-9]|1[0-2]))\b/);

  return {
    documentCategory: classifyDocument(input),
    billAmount: amountMatch ? Number(amountMatch[1].replace(/,/g, '')) : null,
    billDate: dateMatch ? dateMatch[1] : null,
    detectedPeriod: periodMatch ? periodMatch[1].replace('/', '-') : null,
    candidates,
    estimatedTotalKgCO2e: Number(
      candidates.reduce((sum, item) => sum + item.estimatedKgCO2e, 0).toFixed(3)
    ),
    needsUserConfirmation: true,
    verificationStatus: 'unverified_ocr_extraction',
    warning: candidates.length
      ? 'OCR/text extraction is never automatically treated as verified data. Confirm every extracted quantity, unit, period, and emission factor before saving.'
      : 'No supported consumption quantity was confidently detected. Review the extracted text and enter values manually.'
  };
}

export async function processUploadedDocument(file) {
  const sigCheck = verifyMagicBytes(file?.buffer, file?.mimetype);
  if (!sigCheck.ok) {
    return {
      ok: false,
      status: 400,
      error: sigCheck.error,
      extractionMethod: 'signature_rejected',
      extractedText: ''
    };
  }

  let text = '';
  let extractionMethod = 'plain_text';

  if (file.mimetype === 'application/pdf') {
    extractionMethod = 'pdf_text_layer';
    const pdfParse = await getPdfParse();
    let parsed;
    try {
      // Copy into an isolated zero-offset Uint8Array so pdf.js never reads pooled Buffer memory
      const pdfBytes = new Uint8Array(file.buffer.buffer.slice(file.buffer.byteOffset, file.buffer.byteOffset + file.buffer.byteLength));
      parsed = await pdfParse(pdfBytes);
    } catch {
      return {
        ok: false,
        status: 422,
        error: 'Could not read this PDF file. It may be corrupted, encrypted, or malformed. Try re-exporting it as a standard PDF or PNG image.',
        extractionMethod,
        extractedText: ''
      };
    }
    text = parsed?.text || '';
    if (!text.trim()) {
      return {
        ok: false,
        status: 422,
        error: 'This PDF appears to be scanned/image-only with no selectable text layer. Export pages as clear PNG or JPG images and upload them for OCR extraction.',
        extractionMethod,
        extractedText: '',
        billAnalysis: {
          documentCategory: { category: 'other_document', label: 'Scanned PDF (No Text Layer)' },
          candidates: [],
          needsUserConfirmation: true,
          warning: 'No selectable PDF text found.'
        }
      };
    }
  } else if (file.mimetype.startsWith('image/')) {
    extractionMethod = 'tesseract_ocr';
    const result = await Tesseract.recognize(file.buffer, 'eng');
    text = result?.data?.text || '';
  } else {
    extractionMethod = 'utf8_text_csv';
    text = file.buffer.toString('utf8');
  }

  text = text.trim();
  if (!text) {
    return {
      ok: false,
      status: 422,
      error: 'No readable text could be extracted from this file. Try a higher-resolution, well-lit image.',
      extractionMethod,
      extractedText: ''
    };
  }

  const billAnalysis = extractUtilityBillData(text);
  const numbers = [...text.matchAll(/(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/g)]
    .map(m => Number(m[0].replace(/,/g, '')))
    .filter(n => Number.isFinite(n) && n >= 0)
    .slice(0, 30);

  return {
    ok: true,
    extractionMethod,
    fileName: String(file.originalname || 'document').slice(0, 180),
    mimeType: file.mimetype,
    fileSizeBytes: file.size,
    extractedText: text.slice(0, 15000),
    amount: billAnalysis.billAmount,
    billDate: billAnalysis.billDate,
    candidateNumbers: numbers,
    billAnalysis,
    needsUserConfirmation: true,
    verificationStatus: 'unverified_ocr_extraction',
    warning: billAnalysis.warning
  };
}
