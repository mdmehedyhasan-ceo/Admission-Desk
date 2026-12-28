-- Programs reference table (proposal only — DO NOT run against the live
-- database until the coordinator approves it).
--
-- WHY A TABLE: the 23 programmes are currently a code constant
-- (src/lib/programs.ts). A table lets Fee Settings / an admin page edit
-- them later (add a programme, fix a name, change a semester type)
-- without a code deploy, and lets fee_rates.program be validated
-- against a real list instead of a free-text input. Until this runs,
-- the app works exactly as before from src/lib/programs.ts.
--
-- The seed rows are copied EXACTLY from src/lib/programs.ts (the
-- owner's 23-row table, screenshot image-84e678cf.png) — including the
-- quirks the owner still has to confirm: TEX's full name says "(TE)"
-- while its code is TEX; EMBA's code is "EMBA-1.4"; MAMS-1's
-- eligibility reads "Tex FDT & amt". Do not edit the seeded rows by
-- hand — change them in src/lib/programs.ts and re-derive this file.
--
-- Nothing here changes existing behaviour: leads.program and
-- fee_rates.program stay free text (no FK is added), so legacy stored
-- values ("UG - Civil", "PG - MBA", "PG - LLM", ...) keep working and
-- programShortCode() in src/lib/programs.ts keeps mapping them. A
-- future step could add a check/FK once the legacy values are cleaned
-- up — that is deliberately NOT done here.
--
-- LLM-2 has NO rows in the Spring 2027 fee sheet, so no fee rate can
-- be derived for it from the sheet; Fee Settings must add an LLM-2
-- rate by hand (or the owner confirms the sheet is missing it).

-- ---------------------------------------------------------------------------
-- 1. Table
-- ---------------------------------------------------------------------------
create table if not exists public.programs (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  name text not null,
  level text not null check (level in ('Undergraduate', 'Postgraduate')),
  programs_for text not null default '',
  semester_type text not null check (semester_type in ('Tri-Semester', 'Bi-Semester')),
  stored text unique not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.programs enable row level security;

drop trigger if exists programs_set_updated_at on public.programs;
create trigger programs_set_updated_at
  before update on public.programs
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. RLS + grants (same pattern as the 2026-12-25 fix and the
--    fee_rates policies in 20261226-fullaccess-kpi-fees.sql: table
--    privileges to `authenticated`, row rules via policies).
--      - SELECT: any authenticated user.
--      - INSERT / UPDATE / DELETE: Super Admin only.
-- ---------------------------------------------------------------------------
grant select, insert, update, delete
  on public.programs
  to authenticated;

drop policy if exists "programs: all can read" on public.programs;
create policy "programs: all can read" on public.programs
  for select to authenticated using (true);

drop policy if exists "programs: super admin can write" on public.programs;
create policy "programs: super admin can write" on public.programs
  for all to authenticated using (public.is_super_admin())
  with check (public.is_super_admin());

-- ---------------------------------------------------------------------------
-- 3. Seed — the owner's 23 programmes, SL order (src/lib/programs.ts).
--    Idempotent: re-running updates the name / eligibility / semester
--    type for a code instead of duplicating it.
-- ---------------------------------------------------------------------------
insert into public.programs (code, name, level, programs_for, semester_type, stored) values
  ('CSE', 'B.Sc. in Computer Science & Engineering (CSE)', 'Undergraduate', 'Undergraduate Programs: for (Science & Diploma background)', 'Tri-Semester', 'UG - CSE'),
  ('NAME', 'B.Sc. in Naval Architecture & Marine Engineering (NAME)', 'Undergraduate', 'Undergraduate Programs: for (Science & Diploma background)', 'Bi-Semester', 'UG - NAME'),
  ('BARC', 'Bachelor of Architecture (B. Arch.)', 'Undergraduate', 'Undergraduate Programs: for (Science & Diploma background)', 'Bi-Semester', 'UG - BARC'),
  ('TEX', 'B.Sc. in Textile Engineering (TE)', 'Undergraduate', 'Undergraduate Programs: for (Science & Diploma background)', 'Tri-Semester', 'UG - TEX'),
  ('EEE', 'B.Sc. in Electrical & Electronics Engineering (EEE)', 'Undergraduate', 'Undergraduate Programs: for (Science & Diploma background)', 'Tri-Semester', 'UG - EEE'),
  ('ME', 'B.Sc. in Mechanical Engineering (ME)', 'Undergraduate', 'Undergraduate Programs: for (Science & Diploma background)', 'Tri-Semester', 'UG - ME'),
  ('CE', 'B.Sc. in Civil Engineering (CE)', 'Undergraduate', 'Undergraduate Programs: for (Science & Diploma background)', 'Tri-Semester', 'UG - CE'),
  ('AMT', 'B.Sc. in Apparel Manufacture & Technology (AMT)', 'Undergraduate', 'Undergraduate Programs: for (Any background)', 'Bi-Semester', 'UG - AMT'),
  ('FDT', 'B.Sc. in Fashion Design & Technology (FDT)', 'Undergraduate', 'Undergraduate Programs: for (Any background)', 'Bi-Semester', 'UG - FDT'),
  ('BBA', 'Bachelor of Business Administration (BBA)', 'Undergraduate', 'Undergraduate Programs: for (Any background)', 'Tri-Semester', 'UG - BBA'),
  ('LLB', 'LLB (Hon''s)', 'Undergraduate', 'Undergraduate Programs: for (Any background)', 'Bi-Semester', 'UG - LLB'),
  ('BAN', 'B.A (Hon''s) in Bangla', 'Undergraduate', 'Undergraduate Programs: for (Any background)', 'Bi-Semester', 'UG - BAN'),
  ('JMS', 'BSS (Hon''s) in Journalism and Media Studies', 'Undergraduate', 'Undergraduate Programs: for (Any background)', 'Bi-Semester', 'UG - JMS'),
  ('MBA-1', 'Master of Business Administration (1 year-MBA)', 'Postgraduate', 'Postgraduate Program for BBA', 'Tri-Semester', 'PG - MBA-1'),
  ('RMBA-2', 'Regular Masters of Business Administration (RMBA-2 Years)', 'Postgraduate', 'Postgraduate Program for (Any background)', 'Tri-Semester', 'PG - RMBA-2'),
  ('EMBA-1.4', 'Executive Master of Business Administration (EMBA)', 'Postgraduate', 'Postgraduate Program for (Any background)', 'Tri-Semester', 'PG - EMBA-1.4'),
  ('MSCM-2', 'MBA in Supply Chain Management (MSCM)', 'Postgraduate', 'Postgraduate Program for (Any background)', 'Tri-Semester', 'PG - MSCM-2'),
  ('MAMS-1', 'MBA in Apparel Merchandising (1 year–MAM)', 'Postgraduate', 'Postgraduate Program for Tex FDT & amt', 'Bi-Semester', 'PG - MAMS-1'),
  ('MAM-2', 'MBA in Apparel Merchandising (2 years –MAM)', 'Postgraduate', 'Postgraduate Program for (Any background)', 'Bi-Semester', 'PG - MAM-2'),
  ('MBM-2', 'Master in Bank Management (MBM)', 'Postgraduate', 'Postgraduate Program for (Any background)', 'Tri-Semester', 'PG - MBM-2'),
  ('MTFM-2', 'MBA in Textile & Fashion Marketing (MTFM)', 'Postgraduate', 'Postgraduate Program for (Any background)', 'Bi-Semester', 'PG - MTFM-2'),
  ('LLM-1', 'LLM (1 year)', 'Postgraduate', 'Postgraduate Program For LLB (4 Years Hon''s)', 'Bi-Semester', 'PG - LLM-1'),
  ('LLM-2', 'LLM (2 years)', 'Postgraduate', 'Postgraduate Program For LLB (3 Years Degree)', 'Bi-Semester', 'PG - LLM-2')
on conflict (code) do update set
  name = excluded.name,
  level = excluded.level,
  programs_for = excluded.programs_for,
  semester_type = excluded.semester_type,
  stored = excluded.stored,
  is_active = true;
