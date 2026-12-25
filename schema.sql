-- CHAINLEGENDER AI — Complete Supabase PostgreSQL Schema & Safe Migration
-- Run this in Supabase SQL Editor. Backward-compatible with the initial starter schema.
-- Review all RLS policies and grants before enabling direct client-side Supabase access.

create extension if not exists pgcrypto;

-- 1. User Profiles & RBAC Roles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  role text not null default 'user' check (role in ('user', 'company_admin', 'plant_manager', 'consultant', 'platform_admin')),
  company_name text not null default '',
  phone text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Companies (Multi-plant organization accounts)
create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  registration_number text not null default '',
  industry text not null default '',
  country text not null default 'India',
  state text not null default '',
  city text not null default '',
  is_listed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Plants & Facility Locations
create table if not exists public.plants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid references public.companies(id) on delete set null,
  name text not null,
  company_name text not null default '',
  industry text not null default 'manufacturing',
  country text not null default 'India',
  state text not null default '',
  city text not null default '',
  address text not null default '',
  business_registration text not null default '',
  production_capacity text not null default '',
  annual_production numeric not null default 0 check (annual_production >= 0),
  production_unit text not null default 'tonnes',
  employees integer not null default 0 check (employees >= 0),
  electricity_kwh numeric not null default 0 check (electricity_kwh >= 0),
  fuel_consumption text not null default '',
  water_consumption_m3 numeric not null default 0 check (water_consumption_m3 >= 0),
  waste_generation_tonnes numeric not null default 0 check (waste_generation_tonnes >= 0),
  transportation_data text not null default '',
  reporting_year text not null default '',
  applicable_framework text not null default '',
  exports_to_eu boolean not null default false,
  is_listed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Legacy-Compatible Audits & Emission Records
create table if not exists public.audits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  source text not null,
  quantity numeric not null check (quantity >= 0),
  unit text not null default '',
  factor numeric not null check (factor >= 0),
  kg_co2e numeric not null check (kg_co2e >= 0),
  period text not null default '',
  created_at timestamptz not null default now()
);

-- Safe column upgrades for existing audits table
alter table public.audits add column if not exists plant_id uuid references public.plants(id) on delete set null;
alter table public.audits add column if not exists scope text not null default 'scope_2' check (scope in ('scope_1', 'scope_2', 'scope_3'));
alter table public.audits add column if not exists category text not null default '';
alter table public.audits add column if not exists status text not null default 'estimated_not_verified';
alter table public.audits add column if not exists factor_version text not null default '1.0.0';
alter table public.audits add column if not exists factor_source text not null default '';
alter table public.audits add column if not exists document_id uuid;

-- 5. Versioned Emission Factors Registry
create table if not exists public.emission_factors (
  id uuid primary key default gen_random_uuid(),
  key text not null,
  label text not null,
  scope text not null check (scope in ('scope_1', 'scope_2', 'scope_3')),
  category text not null default '',
  unit text not null,
  factor numeric not null check (factor >= 0),
  geography text not null default '',
  validity_year text not null default '',
  version text not null default '1.0.0',
  source_title text not null default '',
  source_url text not null default '',
  authority text not null default '',
  verification_status text not null default 'reference_verify_current_year',
  notes text not null default '',
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique(key, version, geography)
);

-- 6. Uploaded Documents & OCR Extraction History
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plant_id uuid references public.plants(id) on delete set null,
  file_name text not null,
  mime_type text not null,
  file_size_bytes integer not null check (file_size_bytes >= 0),
  category text not null default 'other_document',
  extraction_method text not null default '',
  status text not null default 'unverified_ocr_extraction',
  created_at timestamptz not null default now()
);

create table if not exists public.ocr_extractions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  extracted_text text not null default '',
  detected_fields jsonb not null default '{}'::jsonb,
  confirmed_fields jsonb not null default '{}'::jsonb,
  user_confirmed boolean not null default false,
  confirmed_at timestamptz,
  created_at timestamptz not null default now()
);

-- 7. Compliance Frameworks, Rules & Plant Assessments
create table if not exists public.compliance_frameworks (
  id text primary key,
  name text not null,
  jurisdiction text not null,
  classification text not null,
  authority text not null default '',
  official_url text not null default '',
  last_verified_date date,
  version text not null default '1.0',
  metadata jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.compliance_rules (
  id text primary key,
  framework_id text references public.compliance_frameworks(id) on delete cascade,
  name text not null,
  eligibility_conditions text not null default '',
  threshold_text text not null default 'Official threshold not verified — manual regulatory review required.',
  reporting_requirements text not null default '',
  required_documents jsonb not null default '[]'::jsonb,
  official_url text not null default '',
  last_verified_date date,
  verification_status text not null default 'reference_verify_notification',
  updated_at timestamptz not null default now()
);

create table if not exists public.compliance_assessments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plant_id uuid references public.plants(id) on delete cascade,
  reporting_year text not null default '',
  result jsonb not null,
  created_at timestamptz not null default now()
);

-- 8. Green Passports (Platform-generated sustainability records)
create table if not exists public.passports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  organization text not null,
  period text not null default '',
  audit_ids uuid[] not null default '{}',
  total_kg_co2e numeric not null check (total_kg_co2e >= 0),
  status text not null default 'estimated_not_verified',
  created_at timestamptz not null default now()
);

alter table public.passports add column if not exists plant_id uuid references public.plants(id) on delete set null;
alter table public.passports add column if not exists scope_1_kg_co2e numeric not null default 0;
alter table public.passports add column if not exists scope_2_kg_co2e numeric not null default 0;
alter table public.passports add column if not exists scope_3_kg_co2e numeric not null default 0;
alter table public.passports add column if not exists data_completeness_pct numeric not null default 0;
alter table public.passports add column if not exists methodology text not null default 'Activity data multiplied by documented reference emission factors.';
alter table public.passports add column if not exists compliance_summary jsonb not null default '{}'::jsonb;

-- 9. Saved Reports & AI Interaction Logs
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plant_id uuid references public.plants(id) on delete set null,
  title text not null,
  report_type text not null default 'emissions_summary',
  period text not null default '',
  format text not null default 'csv',
  summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.ai_interactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  plant_id uuid references public.plants(id) on delete set null,
  mode text not null default 'not_configured',
  question text not null default '',
  response_summary text not null default '',
  created_at timestamptz not null default now()
);

-- 10. Subscriptions, Server-Side Payment Orders & Payments
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  plan_id text not null default 'free',
  status text not null default 'inactive',
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancelled_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.payment_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  order_id text not null unique,
  plan_id text not null,
  amount_paise integer not null check (amount_paise > 0),
  currency text not null default 'INR',
  status text not null default 'created',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.emission_factors add column if not exists methodology text not null default '';

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  order_id text not null,
  payment_id text not null,
  status text not null default 'signature_verified',
  created_at timestamptz not null default now(),
  unique(payment_id)
);

alter table public.payments add column if not exists plan_id text not null default '';
alter table public.payments add column if not exists amount_paise integer not null default 0;
alter table public.payments add column if not exists currency text not null default 'INR';
alter table public.payments add column if not exists webhook_event_id text;
alter table public.payments add column if not exists reconciled_at timestamptz;

-- 11. Security & Operational Audit Logs
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity_type text not null default '',
  entity_id text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Indexes for performance
create index if not exists idx_plants_user_id on public.plants(user_id);
create index if not exists idx_audits_user_id on public.audits(user_id);
create index if not exists idx_audits_plant_id on public.audits(plant_id);
create index if not exists idx_documents_user_id on public.documents(user_id);
create index if not exists idx_passports_user_id on public.passports(user_id);
create index if not exists idx_payment_orders_user_id on public.payment_orders(user_id);
create index if not exists idx_payments_user_id on public.payments(user_id);
create index if not exists idx_audit_logs_created_at on public.audit_logs(created_at desc);

-- Enable Row Level Security on ALL tables
alter table public.profiles enable row level security;
alter table public.companies enable row level security;
alter table public.plants enable row level security;
alter table public.audits enable row level security;
alter table public.emission_factors enable row level security;
alter table public.documents enable row level security;
alter table public.ocr_extractions enable row level security;
alter table public.compliance_frameworks enable row level security;
alter table public.compliance_rules enable row level security;
alter table public.compliance_assessments enable row level security;
alter table public.passports enable row level security;
alter table public.reports enable row level security;
alter table public.ai_interactions enable row level security;
alter table public.subscriptions enable row level security;
alter table public.payment_orders enable row level security;
alter table public.payments enable row level security;
alter table public.audit_logs enable row level security;

-- Strict least-privilege policy: backend uses SUPABASE_SERVICE_ROLE_KEY strictly server-side
-- and enforces user_id / role checks on every API route. Revoke direct anon/authenticated access.
revoke all on public.profiles from anon, authenticated;
revoke all on public.companies from anon, authenticated;
revoke all on public.plants from anon, authenticated;
revoke all on public.audits from anon, authenticated;
revoke all on public.emission_factors from anon, authenticated;
revoke all on public.documents from anon, authenticated;
revoke all on public.ocr_extractions from anon, authenticated;
revoke all on public.compliance_frameworks from anon, authenticated;
revoke all on public.compliance_rules from anon, authenticated;
revoke all on public.compliance_assessments from anon, authenticated;
revoke all on public.passports from anon, authenticated;
revoke all on public.reports from anon, authenticated;
revoke all on public.ai_interactions from anon, authenticated;
revoke all on public.subscriptions from anon, authenticated;
revoke all on public.payment_orders from anon, authenticated;
revoke all on public.payments from anon, authenticated;
revoke all on public.audit_logs from anon, authenticated;
