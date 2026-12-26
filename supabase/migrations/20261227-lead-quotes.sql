-- ==========================================================================
-- PROPOSAL ONLY — DO NOT RUN without BOSS's review.
-- Saved fee quotes for the Counseling Panel (2026-12-27, Task 2).
--
-- The DataBrandix Counseling Panel has a "Quotes — all quotes for this
-- lead" list, but there is NO quotes table anywhere: not in
-- supabase/schema.sql and not in any migration (verified by grep on
-- 2026-12-27 — only CSV-parser "inQuotes" matches exist). Apply in the
-- panel is preview-only, so without a table every calculation would be
-- lost when the counsellor leaves the page.
--
-- This table stores one row per saved quote: the Applied fee preview
-- (program / shift / fee category / qualification / policy + the
-- computed amounts) plus the waiver selections. Amounts are RECOMPUTED
-- server-side from fee_policies / fee_rates in
-- app/(app)/leads/[id]/counseling-actions.ts (saveQuote) — the client's
-- preview JSON is never trusted for money. Until this migration is
-- applied, "Save quote" returns a clear error naming this file and the
-- Quotes section shows "No quotes for this lead yet."
--
-- After running: add the same statements to supabase/schema.sql so
-- fresh installs match. The grants below are deliberate: the 2026-12-25
-- login root cause was schema.sql granting no table-level privileges,
-- so every new table must grant to `authenticated` (the server uses
-- the anon key; RLS then gates by the policies).
-- ==========================================================================

create table if not exists public.lead_quotes (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  program text not null,
  shift text not null check (shift in ('Morning', 'Friday', 'Evening')),
  fee_category text not null default 'regular'
    check (fee_category in ('regular', 'sister', 're_admission')),
  qualification text not null default '',
  ssc_gpa numeric,
  diploma_cgpa numeric,
  policy_id uuid references public.fee_policies (id) on delete set null,
  policy_name text not null default '',
  admission_fee numeric not null default 0,
  waiver numeric not null default 0,
  registration_fee numeric not null default 0,
  per_credit_fee numeric not null default 0,
  per_credit_after_waiver numeric not null default 0,
  paid_during_admission numeric not null default 0,
  fair_waiver_key text not null default 'none'
    check (fair_waiver_key in ('none', 'main', 'policy2')),
  fair_waiver_label text not null default 'No fair waiver',
  fair_waiver_amount numeric not null default 0,
  other_waiver_key text not null default 'none'
    check (other_waiver_key in ('none', 'sibling', 'female', 'disability', 'tribal', 'instructor')),
  other_waiver_label text,
  group_waiver_key text not null default 'none'
    check (group_waiver_key in ('none', 'group_2_4', 'group_5_plus')),
  group_waiver_label text,
  board_waiver_applied boolean not null default false,
  show_payment_options boolean not null default false,
  created_by uuid references auth.users (id) on delete set null,
  created_by_name text not null default '',
  created_at timestamptz not null default now()
);
alter table public.lead_quotes enable row level security;
grant select, insert, update, delete on public.lead_quotes to authenticated;
create index if not exists lead_quotes_lead_idx
  on public.lead_quotes (lead_id, created_at desc);

-- Read/insert for any logged-in user; ownership is enforced
-- server-side in saveQuote (canWrite check), mirroring the
-- admissions table's permissive policies.
create policy "lead_quotes: anyone logged in can read"
  on public.lead_quotes for select to authenticated using (true);
create policy "lead_quotes: logged-in users can insert"
  on public.lead_quotes for insert to authenticated with check (true);
create policy "lead_quotes: logged-in users can update"
  on public.lead_quotes for update to authenticated using (true) with check (true);
create policy "lead_quotes: logged-in users can delete"
  on public.lead_quotes for delete to authenticated using (true);
