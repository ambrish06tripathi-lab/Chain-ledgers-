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

## Green AI Assistant Configuration (Google Gemini Developer API)

The Green AI Assistant calls the official Google Gemini Developer API REST `generateContent` endpoint strictly from the backend (`POST /api/advisor`), passing your API key via the `x-goog-api-key` header (never in URL query strings, frontend bundles, logs, or API responses).

Configure these server-side environment variables:
- `AI_API_KEY` — Your Google Gemini Developer API key (required to enable live AI).
- `AI_MODEL` — Supported Gemini model ID (default: `gemini-3.5-flash-lite`).
- `AI_BASE_URL` — Optional API base URL override (default: `https://generativelanguage.googleapis.com/v1beta`; must use HTTPS with exact hostname `generativelanguage.googleapis.com`).
- `AI_TIMEOUT_MS` — Optional upstream request timeout in ms (`1000`–`60000`, default: `15000`).

Model note: `gemini-3.5-flash-lite` was live-verified against the Gemini Developer API (`200 OK`). During verification, `gemini-2.5-flash` returned `404` (unavailable to new users) and `gemini-3.8-flash` returned temporary `503`/timeout responses. You can override `AI_MODEL` with any other supported model available to your key.

Behavior guarantees:
- Each request includes plant context, Scope 1/2/3 breakdowns, missing-data checks, and server-computed India/International compliance screening results.
- Responses separate `deterministicSummary` (math from your logged records) from `aiRecommendation` (Gemini output).
- When `AI_API_KEY` is unset (or an upstream call fails), `POST /api/advisor` returns `mode: "deterministic_only"`, `source: "deterministic_only"`, `model: null`, `aiRecommendation: null`, and `statusLabel: "AI provider unavailable — deterministic analysis only"` without fabricating AI output.
- Only when Gemini returns a valid recommendation does `POST /api/advisor` return `mode: "gemini_api"`, `source: "gemini_api"`, `model: "<confirmed-model>"`, and `statusLabel: "Live AI Response — Google Gemini"`.
- Upstream invalid keys, unknown models, rate limits, temporary overload, timeouts, and provider failures return explicit HTTP errors (`502`, `429`, `503`, `504`) alongside `deterministicSummary` so failures are never masked as AI output.

## Deploying on Render

1. Connect the repository to Render as a **Web Service** (or apply the included `render.yaml` Blueprint).
2. Set:
   - **Runtime:** Node (`>= 20`)
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
3. In the Render dashboard under **Environment**, set:
   - `NODE_ENV=production`
   - `APP_BASE_URL=https://<your-service>.onrender.com` (so QR Green Passport lookup URLs resolve to your live HTTPS domain)
   - `AI_API_KEY=<your-gemini-api-key>`
   - `AI_MODEL=gemini-3.5-flash-lite` (or leave blank for the default; remove any legacy `gpt-4.1-mini` value)
   - Optional `AI_BASE_URL` (leave blank to use `https://generativelanguage.googleapis.com/v1beta`; remove any legacy `https://api.openai.com/v1` value) and `AI_TIMEOUT_MS` (default `15000`)
   - Optional Supabase (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_EMAILS`) and Razorpay (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`) variables.
4. After deploying, verify `GET https://<your-service>.onrender.com/api/health` returns `"aiAdvisor": true` and `"aiProvider": "google_gemini"`, then send a live question from the **Green AI Assistant** page to confirm end-to-end Gemini connectivity.

## Razorpay Payments & Webhooks

Set server-side variables:
- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_WEBHOOK_SECRET`
- Optional pricing overrides: `PLAN_STARTER_AMOUNT_PAISE`, `PLAN_STARTER_PRICE_LABEL`, `PLAN_PRO_AMOUNT_PAISE`, `PLAN_PRO_PRICE_LABEL`.

Point a Razorpay webhook (`payment.captured`, `order.paid`) to `POST /api/payments/webhook`. Signatures are verified using timing-safe HMAC-SHA256 over the raw request body.

## Security safeguards

- Static files are served strictly from `/public` (server source files, `.env`, `schema.sql`, and `package.json` return HTTP `404`).
- Helmet CSP blocks inline script injection and unauthorized framing.
- In-memory rate limiters protect API, auth, OCR upload, and AI routes.
- Upload filter restricts MIME types and extensions to PDF/PNG/JPG/JPEG/WEBP/TXT/CSV (10 MB max, memory storage, magic-byte validation).
- Auth tokens are kept strictly in browser memory (never persisted in `localStorage`).
- All dynamic values rendered in HTML and verification pages are escaped.

## Important notices

- **Compliance screening:** Regulatory thresholds that vary by sector/state/notification are labeled *"Official threshold not verified — manual regulatory review required."* Screening never guarantees statutory compliance.
- **Green Passport:** A platform-generated sustainability record only — NOT a government-issued carbon certificate, carbon credit, or third-party verified certification.
- **AI transparency:** Live AI recommendations are generated only when `AI_API_KEY` is configured and the Gemini API request succeeds; they never replace verified calculations or qualified regulatory review.
