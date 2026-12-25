import crypto from 'node:crypto';
import multer from 'multer';

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[ch]));
}

export function timingSafeEqualHex(expectedHex, providedHex) {
  if (typeof expectedHex !== 'string' || typeof providedHex !== 'string') return false;
  const a = Buffer.from(expectedHex, 'utf8');
  const b = Buffer.from(providedHex, 'utf8');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createRateLimiter({ windowMs = 60_000, max = 60, message = 'Too many requests. Please try again shortly.' } = {}) {
  const buckets = new Map();

  // Periodic cleanup to avoid unbounded memory growth
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of buckets.entries()) {
      if (now >= entry.resetAt) buckets.delete(key);
    }
  }, Math.max(windowMs, 60_000));
  if (typeof timer.unref === 'function') timer.unref();

  return (req, res, next) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();
    let entry = buckets.get(ip);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(ip, entry);
    }
    entry.count += 1;
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - entry.count)));
    if (entry.count > max) {
      return res.status(429).json({ error: message });
    }
    next();
  };
}

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/csv'
]);

const ALLOWED_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.pdf', '.txt', '.csv']);

export const documentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 10 },
  fileFilter: (_req, file, cb) => {
    const ext = (file.originalname || '').toLowerCase().slice((file.originalname || '').lastIndexOf('.'));
    const mimeOk = ALLOWED_MIME_TYPES.has(file.mimetype);
    const extOk = !ext || ALLOWED_EXTENSIONS.has(ext);
    if (!mimeOk || !extOk) {
      return cb(new Error('Unsupported file type. Upload PDF, PNG, JPG, JPEG, WEBP, TXT, or CSV (max 10 MB).'), false);
    }
    cb(null, true);
  }
});

export function validateUuid(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function cleanText(value, maxLen = 200) {
  return String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

export function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function safeUrl(url) {
  try {
    const parsed = new URL(url);
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') ? parsed.href : null;
  } catch {
    return null;
  }
}

export function isValidBaseUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    // Block loopback and metadata addresses for SSRF defense
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function verifyMagicBytes(buffer, mimetype) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { ok: false, error: 'Uploaded file is empty.' };
  }
  if (mimetype === 'application/pdf') {
    const header = buffer.subarray(0, 5).toString('ascii');
    if (header !== '%PDF-') {
      return { ok: false, error: 'File content does not match a valid PDF header.' };
    }
    return { ok: true };
  }
  if (mimetype === 'image/png') {
    const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (buffer.length < 8 || !buffer.subarray(0, 8).equals(sig)) {
      return { ok: false, error: 'File content does not match a valid PNG image signature.' };
    }
    return { ok: true };
  }
  if (mimetype === 'image/jpeg') {
    if (buffer.length < 3 || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) {
      return { ok: false, error: 'File content does not match a valid JPEG image signature.' };
    }
    return { ok: true };
  }
  if (mimetype === 'image/webp') {
    const riff = buffer.subarray(0, 4).toString('ascii');
    const webp = buffer.subarray(8, 12).toString('ascii');
    if (buffer.length < 12 || riff !== 'RIFF' || webp !== 'WEBP') {
      return { ok: false, error: 'File content does not match a valid WEBP image signature.' };
    }
    return { ok: true };
  }
  if (mimetype === 'text/plain' || mimetype === 'text/csv') {
    // Reject obvious binary files disguised as text/CSV
    const sample = buffer.subarray(0, Math.min(buffer.length, 512));
    if (sample.includes(0x00)) {
      return { ok: false, error: 'Binary content is not allowed for TXT/CSV uploads.' };
    }
    return { ok: true };
  }
  return { ok: false, error: 'Unsupported file type.' };
}

export function sanitizeCsvCell(value) {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

