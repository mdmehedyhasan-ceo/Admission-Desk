-- ==========================================================================
-- PROPOSAL ONLY — DO NOT RUN without BOSS's review.
-- DataBrandix-parity schema gaps found during the 2026-12-25 rebuild.
-- Every item below was hit by at least one rebuilt page, which currently
-- works around it (derived values, "N/A", or honest empty states).
-- Apply in the Supabase SQL Editor only after BOSS approves, then add the
-- same statements to supabase/schema.sql so fresh installs match.
-- ==========================================================================

-- --------------------------------------------------------------------------
-- 1. leads — fields the detail page / filters need (currently derived or N/A)
-- --------------------------------------------------------------------------
alter table public.leads add column if not exists student_type text
  check (student_type in ('fresh','referral','walk_in'));
alter table public.leads add column if not exists lead_type text not null default 'fresh'
  check (lead_type in ('fresh','re_inquiry'));
alter table public.leads add column if not exists status text not null default 'active'
  check (status in ('active','not_started','admitted','lost'));
alter table public.leads add column if not exists parent_name text not null default '';
alter table public.leads add column if not exists parent_phone text not null default '';
alter table public.leads add column if not exists whatsapp text not null default '';
alter table public.leads add column if not exists ad_name text;
alter table public.leads add column if not exists ad_set_name text;
alter table public.leads add column if not exists previous_stage text;
alter table public.leads add column if not exists stage_since timestamptz;
alter table public.leads add column if not exists followup_type text;
alter table public.leads add column if not exists last_remark text;
alter table public.leads add column if not exists contact_attempts integer not null default 0;
-- Academic background (all shown as N/A on the lead detail today)
alter table public.leads add column if not exists ssc_gpa numeric;
alter table public.leads add column if not exists hsc_gpa numeric;
alter table public.leads add column if not exists ssc_board text;
alter table public.leads add column if not exists hsc_board text;
alter table public.leads add column if not exists ssc_year integer;
alter table public.leads add column if not exists hsc_year integer;
alter table public.leads add column if not exists ssc_institution text;
alter table public.leads add column if not exists hsc_institution text;
alter table public.leads add column if not exists ssc_group text;
alter table public.leads add column if not exists hsc_group text;
alter table public.leads add column if not exists ssc_result text;
alter table public.leads add column if not exists hsc_result text;

-- --------------------------------------------------------------------------
-- 2. leads.source — DataBrandix sources (currently only 5 values exist;
--    Meta Ads / Google Ads / WhatsApp are lossy-mapped to facebook/web/phone)
-- --------------------------------------------------------------------------
alter table public.leads drop constraint if exists leads_source_check;
alter table public.leads add constraint leads_source_check
  check (source in ('web','facebook','referral','walk_in','phone',
                    'meta_ads','google_ads','whatsapp'));

-- --------------------------------------------------------------------------
-- 3. lead_notes — channel kinds + call duration
--    (today WhatsApp/SMS/Email are stored as kind 'note' with a [Channel]
--    prefix in the body; duration is always shown as "—")
-- --------------------------------------------------------------------------
alter table public.lead_notes drop constraint if exists lead_notes_kind_check;
alter table public.lead_notes add constraint lead_notes_kind_check
  check (kind in ('call','note','visit','followup','system',
                  'whatsapp','sms','email'));
alter table public.lead_notes add column if not exists duration_seconds integer;

-- --------------------------------------------------------------------------
-- 4. Officer attribution by id, not by name
--    (admissions.followup_by and seat_bookings.booked_by are plain name text;
--    a name change breaks attribution. Backfill officer_id from profiles
--    by full_name match before relying on it.)
-- --------------------------------------------------------------------------
alter table public.admissions add column if not exists officer_id uuid
  references auth.users (id) on delete set null;
alter table public.seat_bookings add column if not exists booked_by_id uuid
  references auth.users (id) on delete set null;

-- --------------------------------------------------------------------------
-- 5. handovers — reason + full status set
--    (today: no reason column; status is only to_call | done)
-- --------------------------------------------------------------------------
alter table public.handovers add column if not exists reason text
  check (reason in ('Unreachable','Left Job','No Response','Resigned','Other'));
alter table public.handovers drop constraint if exists handovers_status_check;
alter table public.handovers add constraint handovers_status_check
  check (status in ('to_call','done','waiting','in_progress','admitted',
                    'handed_back','unassigned','lost'));

-- --------------------------------------------------------------------------
-- 6. visits — missing statuses
--    (today: upcoming, due, visited, admitted, no_show, rescheduled.
--    "Waiting"/"Booked" stay display-only mappings for walk-ins.)
-- --------------------------------------------------------------------------
alter table public.visits drop constraint if exists visits_status_check;
alter table public.visits add constraint visits_status_check
  check (status in ('upcoming','due','visited','admitted','no_show',
                    'rescheduled','cancelled','handed_back'));

-- --------------------------------------------------------------------------
-- 7. referrers — Outsider type (today stored as ex_student)
-- --------------------------------------------------------------------------
alter table public.referrers drop constraint if exists referrers_type_check;
alter table public.referrers add constraint referrers_type_check
  check (type in ('running_student','ex_student','staff','outsider'));
alter table public.referrers add column if not exists email text not null default '';

-- --------------------------------------------------------------------------
-- 8. tasks — link to a lead (Task Management on the lead detail is empty
--    today because tasks has no lead_id)
-- --------------------------------------------------------------------------
alter table public.tasks add column if not exists lead_id uuid
  references public.leads (id) on delete set null;

-- --------------------------------------------------------------------------
-- 9. New tables — pages that today show honest empty states
-- --------------------------------------------------------------------------
create table if not exists public.kpi_ratings (
  id uuid primary key default gen_random_uuid(),
  officer_id uuid references auth.users (id) on delete set null,
  officer_name text not null default '',
  month date not null,
  tl_score numeric, hr_score numeric, ceo_score numeric,
  final_rating numeric, kpi_score numeric,
  tl_done boolean not null default false,
  hr_done boolean not null default false,
  ceo_done boolean not null default false,
  locked boolean not null default false,
  created_at timestamptz not null default now(),
  unique (officer_id, month)
);

create table if not exists public.kpi_incidents (
  id uuid primary key default gen_random_uuid(),
  officer_id uuid references auth.users (id) on delete set null,
  officer_name text not null default '',
  title text not null,
  description text not null default '',
  type text not null check (type in ('Missed Follow-up','False Data','Late Arrival','Unprofessional Behaviour','Other')),
  severity text not null check (severity in ('Low','Medium','High','Critical')),
  status text not null default 'Pending'
    check (status in ('Pending','Approved','Rejected','Resolved')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.sms_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type text not null check (type in ('Follow-up','Reminder','Welcome','Admission','Other')),
  body text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.sms_logs (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads (id) on delete set null,
  template_id uuid references public.sms_templates (id) on delete set null,
  recipient text not null,
  status text not null default 'sent' check (status in ('sent','delivered','failed')),
  cost numeric not null default 0.50,
  sent_at timestamptz not null default now()
);

create table if not exists public.sms_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type text not null check (type in ('Promotional','Transactional','Reminder','Follow-up')),
  status text not null default 'Draft'
    check (status in ('Draft','Scheduled','Sending','Sent','Failed','Cancelled')),
  recipients integer not null default 0,
  sent integer not null default 0,
  delivered integer not null default 0,
  cost numeric not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.email_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type text not null check (type in ('Promotional','Transactional','Reminder','Follow-up')),
  status text not null default 'Draft'
    check (status in ('Draft','Scheduled','Sending','Sent','Failed','Cancelled')),
  recipients integer not null default 0,
  sent integer not null default 0,
  delivered integer not null default 0,
  opened integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.fee_policies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  semester text not null check (semester in ('Spring','Summer','Fall')),
  year integer not null,
  valid_from date not null,
  valid_to date,
  status text not null default 'Active' check (status in ('Active','Inactive')),
  created_at timestamptz not null default now()
);

create table if not exists public.fee_rates (
  id uuid primary key default gen_random_uuid(),
  policy_id uuid references public.fee_policies (id) on delete cascade,
  program text not null,
  level text not null check (level in ('Undergraduate','Postgraduate')),
  admission_fee numeric not null default 0,
  waiver numeric not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.duty_roster (
  id uuid primary key default gen_random_uuid(),
  officer_id uuid references auth.users (id) on delete set null,
  officer_name text not null default '',
  campus text check (campus in ('mohakhali','panthapath','uttara')),
  duty_date date not null,
  start_time time not null,
  end_time time not null,
  status text not null default 'Active' check (status in ('Active','Completed','Cancelled')),
  created_at timestamptz not null default now()
);

create table if not exists public.lead_sources (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  category text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.consent_records (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads (id) on delete cascade,
  channel text not null check (channel in ('Call','WhatsApp','SMS','Email')),
  granted boolean not null default true,
  recorded_at timestamptz not null default now()
);

-- --------------------------------------------------------------------------
-- 10. Grants + RLS for the new tables (same pattern as the 2026-12-25 fix:
--     table privileges to `authenticated`, row rules via policies)
-- --------------------------------------------------------------------------
alter table public.kpi_ratings enable row level security;
alter table public.kpi_incidents enable row level security;
alter table public.sms_templates enable row level security;
alter table public.sms_logs enable row level security;
alter table public.sms_campaigns enable row level security;
alter table public.email_campaigns enable row level security;
alter table public.fee_policies enable row level security;
alter table public.fee_rates enable row level security;
alter table public.duty_roster enable row level security;
alter table public.lead_sources enable row level security;
alter table public.consent_records enable row level security;

grant select, insert, update, delete
  on public.kpi_ratings, public.kpi_incidents,
     public.sms_templates, public.sms_logs,
     public.sms_campaigns, public.email_campaigns,
     public.fee_policies, public.fee_rates,
     public.duty_roster, public.lead_sources, public.consent_records
  to authenticated;

-- Minimal policies (tighten to the leads pattern — officers own rows,
-- coordinators all — before going live with these tables):
create policy "kpi_ratings: all can read" on public.kpi_ratings
  for select to authenticated using (true);
create policy "kpi_incidents: all can read" on public.kpi_incidents
  for select to authenticated using (true);
create policy "sms_templates: all can read" on public.sms_templates
  for select to authenticated using (true);
create policy "sms_logs: all can read" on public.sms_logs
  for select to authenticated using (true);
create policy "sms_campaigns: all can read" on public.sms_campaigns
  for select to authenticated using (true);
create policy "email_campaigns: all can read" on public.email_campaigns
  for select to authenticated using (true);
create policy "fee_policies: all can read" on public.fee_policies
  for select to authenticated using (true);
create policy "fee_rates: all can read" on public.fee_rates
  for select to authenticated using (true);
create policy "duty_roster: all can read" on public.duty_roster
  for select to authenticated using (true);
create policy "lead_sources: all can read" on public.lead_sources
  for select to authenticated using (true);
create policy "consent_records: all can read" on public.consent_records
  for select to authenticated using (true);
