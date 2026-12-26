-- ==========================================================================
-- Admission Desk CRM — Package P5: KPI & fee settings (full access)
-- Date: 2026-12-26
-- PROPOSAL ONLY — DO NOT RUN until the coordinator reconciles it with
-- 20261225-databrandix-parity.sql (see "Overlap" note at the bottom).
-- Tables: kpi_ratings, kpi_incidents, fee_policies, fee_rates.
-- Grants: authenticated SELECT; Super Admin full write via
-- public.is_super_admin(). All statements are IF NOT EXISTS / guarded so
-- the file is safe to run in any order.
-- ==========================================================================

-- --------------------------------------------------------------------------
-- kpi_ratings — one row per officer per month.
-- TL / HR / CEO scores are out of 5; final_rating is the mean of the
-- scores entered; kpi_score is the 0–100 KPI points figure. A rating is
-- locked after the CEO review (DataBrandix lock rule); locked rows must
-- not be edited.
-- --------------------------------------------------------------------------
create table if not exists public.kpi_ratings (
  id uuid primary key default gen_random_uuid(),
  officer_id uuid references auth.users (id) on delete set null,
  officer_name text not null default '',
  month date not null,
  tl_score numeric check (tl_score is null or (tl_score >= 0 and tl_score <= 5)),
  hr_score numeric check (hr_score is null or (hr_score >= 0 and hr_score <= 5)),
  ceo_score numeric check (ceo_score is null or (ceo_score >= 0 and ceo_score <= 5)),
  final_rating numeric check (final_rating is null or (final_rating >= 0 and final_rating <= 5)),
  kpi_score numeric check (kpi_score is null or (kpi_score >= 0 and kpi_score <= 100)),
  tl_done boolean not null default false,
  hr_done boolean not null default false,
  ceo_done boolean not null default false,
  status text not null default 'not_started'
    check (status in ('not_started', 'one_side_done', 'ready_for_ceo', 'ceo_reviewed')),
  locked boolean not null default false,
  rated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (officer_id, month)
);

-- --------------------------------------------------------------------------
-- kpi_incidents — disciplinary / performance incidents against an officer.
-- type / severity / status values are the exact DataBrandix filter values.
-- deduction_points feed the KPI score; occurred_on is the incident date
-- (created_at is when it was logged). kpi_area mirrors the DataBrandix
-- area tabs: Communication / Student Handling / Compliance / Knowledge.
-- --------------------------------------------------------------------------
create table if not exists public.kpi_incidents (
  id uuid primary key default gen_random_uuid(),
  officer_id uuid references auth.users (id) on delete set null,
  officer_name text not null default '',
  title text not null,
  description text not null default '',
  type text not null check (type in ('Missed Follow-up', 'False Data', 'Late Arrival', 'Unprofessional Behaviour', 'Other')),
  severity text not null check (severity in ('Low', 'Medium', 'High', 'Critical')),
  status text not null default 'Pending'
    check (status in ('Pending', 'Approved', 'Rejected', 'Resolved')),
  kpi_area text check (kpi_area is null or kpi_area in ('Communication', 'Student Handling', 'Compliance', 'Knowledge')),
  deduction_points numeric not null default 0 check (deduction_points >= 0),
  occurred_on date not null default current_date,
  logged_by uuid references auth.users (id) on delete set null,
  logged_by_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- --------------------------------------------------------------------------
-- fee_policies — one fee policy per semester/year (e.g. "Spring-2027
-- Bi-Semester"). valid_to null means open-ended.
-- --------------------------------------------------------------------------
create table if not exists public.fee_policies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  semester text not null check (semester in ('Spring', 'Summer', 'Fall')),
  year integer not null,
  valid_from date not null,
  valid_to date,
  status text not null default 'Active' check (status in ('Active', 'Inactive')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- --------------------------------------------------------------------------
-- fee_rates — per-program rates under a fee policy.
-- --------------------------------------------------------------------------
create table if not exists public.fee_rates (
  id uuid primary key default gen_random_uuid(),
  policy_id uuid references public.fee_policies (id) on delete cascade,
  program text not null,
  level text not null check (level in ('Undergraduate', 'Postgraduate')),
  admission_fee numeric not null default 0 check (admission_fee >= 0),
  waiver numeric not null default 0 check (waiver >= 0),
  registration_fee numeric not null default 0 check (registration_fee >= 0),
  per_credit_fee numeric not null default 0 check (per_credit_fee >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- --------------------------------------------------------------------------
-- updated_at triggers (public.set_updated_at already exists in schema.sql)
-- --------------------------------------------------------------------------
drop trigger if exists kpi_ratings_set_updated_at on public.kpi_ratings;
create trigger kpi_ratings_set_updated_at
  before update on public.kpi_ratings
  for each row execute function public.set_updated_at();

drop trigger if exists kpi_incidents_set_updated_at on public.kpi_incidents;
create trigger kpi_incidents_set_updated_at
  before update on public.kpi_incidents
  for each row execute function public.set_updated_at();

drop trigger if exists fee_policies_set_updated_at on public.fee_policies;
create trigger fee_policies_set_updated_at
  before update on public.fee_policies
  for each row execute function public.set_updated_at();

drop trigger if exists fee_rates_set_updated_at on public.fee_rates;
create trigger fee_rates_set_updated_at
  before update on public.fee_rates
  for each row execute function public.set_updated_at();

-- --------------------------------------------------------------------------
-- RLS + grants (same pattern as the 2026-12-25 fix: table privileges to
-- `authenticated`, row rules via policies).
--   - SELECT: any authenticated user (officers see ratings/incidents/fees).
--   - INSERT / UPDATE / DELETE: Super Admin only.
-- --------------------------------------------------------------------------
alter table public.kpi_ratings enable row level security;
alter table public.kpi_incidents enable row level security;
alter table public.fee_policies enable row level security;
alter table public.fee_rates enable row level security;

grant select, insert, update, delete
  on public.kpi_ratings, public.kpi_incidents,
     public.fee_policies, public.fee_rates
  to authenticated;

-- kpi_ratings policies
drop policy if exists "kpi_ratings: all can read" on public.kpi_ratings;
create policy "kpi_ratings: all can read" on public.kpi_ratings
  for select to authenticated using (true);
drop policy if exists "kpi_ratings: super admin can write" on public.kpi_ratings;
create policy "kpi_ratings: super admin can write" on public.kpi_ratings
  for all to authenticated using (public.is_super_admin())
  with check (public.is_super_admin());

-- kpi_incidents policies
drop policy if exists "kpi_incidents: all can read" on public.kpi_incidents;
create policy "kpi_incidents: all can read" on public.kpi_incidents
  for select to authenticated using (true);
drop policy if exists "kpi_incidents: super admin can write" on public.kpi_incidents;
create policy "kpi_incidents: super admin can write" on public.kpi_incidents
  for all to authenticated using (public.is_super_admin())
  with check (public.is_super_admin());

-- fee_policies policies
drop policy if exists "fee_policies: all can read" on public.fee_policies;
create policy "fee_policies: all can read" on public.fee_policies
  for select to authenticated using (true);
drop policy if exists "fee_policies: super admin can write" on public.fee_policies;
create policy "fee_policies: super admin can write" on public.fee_policies
  for all to authenticated using (public.is_super_admin())
  with check (public.is_super_admin());

-- fee_rates policies
drop policy if exists "fee_rates: all can read" on public.fee_rates;
create policy "fee_rates: all can read" on public.fee_rates
  for select to authenticated using (true);
drop policy if exists "fee_rates: super admin can write" on public.fee_rates;
create policy "fee_rates: super admin can write" on public.fee_rates
  for all to authenticated using (public.is_super_admin())
  with check (public.is_super_admin());

-- ==========================================================================
-- OVERLAP with 20261225-databrandix-parity.sql (proposal-only, NOT run):
-- That file also proposes kpi_ratings, kpi_incidents, fee_policies and
-- fee_rates. Only ONE file may define each table — the coordinator must
-- pick one source before either migration runs.
-- Differences (this file is a superset of the parity definitions):
--   kpi_ratings:  + status ('not_started'/'one_side_done'/'ready_for_ceo'/
--                  'ceo_reviewed'), + rated_by, + updated_at (+ trigger).
--   kpi_incidents: + kpi_area, + deduction_points, + occurred_on,
--                  + logged_by_name, + updated_at (+ trigger).
--   fee_policies:  identical columns, + created_by, + updated_at (+ trigger).
--   fee_rates:     + registration_fee, + per_credit_fee, + updated_at
--                  (+ trigger).
-- This file also adds Super Admin-only write policies; the parity file
-- only grants read policies. If the parity file runs first, this file's
-- CREATE TABLE IF NOT EXISTS statements are no-ops for the shared columns,
-- but the extra columns above would then be MISSING — run the ALTERs from
-- this file's column list (or run this file instead of the parity sections)
-- to get the full P5 shape.
-- ==========================================================================
