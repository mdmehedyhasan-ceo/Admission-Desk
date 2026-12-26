-- Lead detail parity (proposal only — DO NOT run against the live database
-- until the coordinator approves it).
--
-- The lead detail page renders the fields below as "--" / empty states
-- because no backing column or table exists yet. This migration adds them.
-- It does NOT change any existing column and does NOT touch schema.sql.

-- 1. Academic & results fields on the lead (Academic & Results card).
alter table public.leads
  add column if not exists qualification text,
  add column if not exists ssc_gpa numeric(4, 2),
  add column if not exists hsc_gpa numeric(4, 2),
  add column if not exists diploma_cgpa numeric(4, 2),
  add column if not exists diploma_technology text,
  add column if not exists previous_institution text;

-- 2. Who added the lead, who the education counselor is, and the referrer
-- (Student & Contact card: "Added By", "Education Counselor",
-- "Reference (Referrer)"). Until these exist the page shows "--".
alter table public.leads
  add column if not exists created_by uuid references auth.users (id) on delete set null,
  add column if not exists education_counselor_id uuid references auth.users (id) on delete set null,
  add column if not exists referrer_name text;

-- 3. Marketing consent history (Marketing Consent card + Consent History tab).
-- One row per consent change; the latest row per channel is the current state.
create table if not exists public.lead_consent (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  channel text not null check (channel in ('sms', 'email', 'whatsapp')),
  status text not null check (status in ('granted', 'withdrawn')),
  changed_by uuid references auth.users (id) on delete set null,
  changed_by_name text not null default '',
  note text not null default '',
  created_at timestamptz not null default now()
);
alter table public.lead_consent enable row level security;
create index if not exists lead_consent_lead_idx on public.lead_consent (lead_id, created_at desc);

-- 4. Document metadata for the lead (Documents / Upload actions).
-- Files themselves live in Supabase Storage; this table only records them.
create table if not exists public.lead_documents (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  file_name text not null,
  storage_path text not null,
  uploaded_by uuid references auth.users (id) on delete set null,
  uploaded_by_name text not null default '',
  created_at timestamptz not null default now()
);
alter table public.lead_documents enable row level security;
create index if not exists lead_documents_lead_idx on public.lead_documents (lead_id, created_at desc);

-- NOT covered here (needs a product decision first, not just columns):
-- * "Career & University" answers (a questionnaire, not a fixed field set).
-- * "Pipeline" (the page shows a static "Default Pipeline"; real pipelines
--   need a pipelines table and a pipeline_id on leads).
-- * Per-contact-entry next follow-up in the Activity Timeline (would need a
--   next_followup_at column on lead_notes).
-- * Call duration (would need a duration_seconds column on lead_notes).
