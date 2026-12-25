# ChainLegender AI — Carbon Intelligence Platform

Multi-plant ClimateTech SaaS platform built on Node.js 22 + Express 5 serving a modular, zero-bundler frontend from `/public`, with server-side OCR extraction, traceable Scope 1/2/3 carbon accounting, strictly separated Indian & international compliance screening, QR Green Passport records, and optional Supabase, AI provider, and Razorpay integrations.

## Quick start (local or Render)

1. Requires Node.js 20+ (tested on Node 22).
2. Copy `.env.example` to `.env` and configure any desired external integrations.
3. Install dependencies: `npm install`
4. Start server: `npm start` (default port `3000`, honours `PORT` env var on Render).
5. Run automated tests: `npm test`
6. Check server status: `GET /api/health`

The platform starts and serves all core modules cleanly even when optional external credentials are unset:
- **Works immediately without external keys:** All 24 UI pages, Plant Registration (local browser mode), Carbon Calculator (Scope 1/2/3), Unit Converter, Document OCR Scanner (PDF text layer, PNG/JPG/WEBP via Tesseract, TXT/CSV), India Compliance screening, International Compliance screening, Green Passport preview + QR code, CSV/Excel-compatible/TXT/Print exports.
- **Requires server environment variables:** Supabase authentication & cloud multi-plant database, live Green AI Assistant LLM calls, Razorpay checkout & webhook activation, and Email/SMS delivery.

## Supabase Configuration (Cloud DB & Auth)

1. Create a Supabase project.
2. Open the SQL Editor and execute `/schema.sql` (backward-compatible migration covering `profiles`, `companies`, `plants`, `audits`, `emission_factors`, `documents`, `ocr_extractions`, `compliance_frameworks`, `compliance_rules`, `compliance_assessments`, `passports`, `reports`, `ai_interactions`, `subscriptions`, `payments`, and `audit_logs`).
3. Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and optionally `ADMIN_EMAILS` (comma-separated admin emails) on the server.
4. Never expose `SUPABASE_SERVICE_ROLE_KEY` to frontend code or commit `.env`.

## Green AI Assistant Configuration

Set server-side variables for any OpenAI-compatible chat completions endpoint:
- `AI_API_KEY`
- `AI_BASE_URL` (default: `https://api.openai.com/v1`)
- `AI_MODEL` (default: `gpt-4.1-mini`)

When `AI_API_KEY` is unset, the API explicitly returns `configured: false` and displays a clear configuration notice alongside transparent deterministic observations from user data.

## Razorpay Payments & Webhooks

Set server-side variables:
- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_WEBHOOK_SECRET`
- Optional pricing overrides: `PLAN_STARTER_AMOUNT_PAISE`, `PLAN_STARTER_PRICE_LABEL`, `PLAN_PRO_AMOUNT_PAISE`, `PLAN_PRO_PRICE_LABEL`.

Point a Razorpay webhook (`payment.captured`, `order.paid`) to `POST /api/payments/webhook`. Signatures are verified using timing-safe HMAC-SHA256 over the raw request body.

## Security safeguards

- Static files are served strictly from `/public` (server source files, `.env`, `schema.sql`, and `package.json` are never publicly served).
- Helmet CSP blocks inline script injection and unauthorized framing.
- In-memory rate limiters protect API, auth, OCR upload, and AI routes.
- Upload filter restricts MIME types and extensions to PDF/PNG/JPG/JPEG/WEBP/TXT/CSV (10 MB max, memory storage).
- Auth tokens are kept strictly in browser memory (never persisted in `localStorage`).
- All dynamic values rendered in HTML and verification pages are escaped.

## Important notices

- **Compliance screening:** Regulatory thresholds that vary by sector/state/notification are labeled *"Official threshold not verified — manual regulatory review required."* Screening never guarantees statutory compliance.
- **Green Passport:** A platform-generated sustainability record only — NOT a government-issued carbon certificate, carbon credit, or third-party verified certification.
- **Render deployment:** Set `APP_BASE_URL` to your deployed HTTPS URL so QR passport lookup links resolve to your live domain.
