-- ==========================================================================
-- PROPOSAL ONLY — DO NOT RUN without BOSS's review.
-- Course Fee Generator — rate-row table (2026-12-28).
--
-- Source: course-fee-deep-dive-2026-12-28.md (§3–§4, §9, §13).
-- The rate source is Final Data'25's Spring-2027 block (427 rows),
-- exported as course-fee-spring-2027.csv and seeded by
-- 20261228-course-fee-rates-seed.sql (run AFTER this file).
--
-- WHY A NEW TABLE: the current fee_rates cannot represent the sheet's
-- rows (dive §10 item 21) — it matches only policy_id + program +
-- level, with no shift, band, background, offer, sister or campus —
-- and it already has TWO competing proposal-only definitions
-- (20261225-databrandix-parity.sql = definition A, no registration /
-- per-credit columns; 20261226-fullaccess-kpi-fees.sql = definition B,
-- with them). Only one of those may ever be picked. This table is a
-- DISTINCT name, public.fee_rate_rows, so it collides with neither;
-- it does NOT reuse fee_rates.
--
-- Columns: the 28 rate-row fields of src/lib/course-fees.ts
-- (FeeRateRow) + id + source_semester + created_at + updated_at
-- = 32 columns. Quota columns W/X/Y are COMPUTED by the engine
-- (src/lib/course-fees.ts), never stored. The CSV's Class Time column
-- is dropped (empty on all 427 rows). The "Total Semester" text form
-- ("5 x 2=10") is dropped; only the number is stored.
--
-- source_semester records which semester block the rows came from
-- ("Spring-2027"). Later blocks (e.g. Summer-2027) are added as new
-- rows with a different source_semester — never by overwriting these.
--
-- Grants + RLS follow the fee_rates pattern in
-- 20261226-fullaccess-kpi-fees.sql: authenticated SELECT; Super Admin
-- write via public.is_super_admin(). Depends on public.set_updated_at()
-- and public.is_super_admin() from supabase/schema.sql.
-- ==========================================================================

create table if not exists public.fee_rate_rows (
  id uuid primary key default gen_random_uuid(),
  -- A Program
  program text not null,
  -- B Total Credit
  credits numeric not null default 0 check (credits >= 0),
  -- D Total Semester (number)
  semesters integer not null check (semesters > 0),
  -- E Total Month
  months integer not null check (months > 0),
  -- F Total Semester Fee (a)
  semester_fee numeric not null default 0 check (semester_fee >= 0),
  -- G Total Tuition Fee (b) — pre-waiver tuition
  tuition_fee numeric not null default 0 check (tuition_fee >= 0),
  -- H Admission Fee (c)
  admission_fee numeric not null default 0 check (admission_fee >= 0),
  -- I Regular Fees (a+b+c) = H+G+F
  regular_fees numeric not null default 0 check (regular_fees >= 0),
  -- J Result band text, e.g. '8.00-9.00' (display only)
  band_text text not null,
  -- K Band low, L Band high (matching uses these, not the text)
  band_low numeric not null,
  band_high numeric not null,
  -- M Tuition Waiver %
  waiver_pct numeric not null default 0 check (waiver_pct >= 0 and waiver_pct <= 100),
  -- N Per Credit Fee (after scholarship — typed, not derived)
  per_credit_fee numeric not null default 0 check (per_credit_fee >= 0),
  -- O After Waiver (a+b+c) = F+P+H
  after_waiver numeric not null default 0 check (after_waiver >= 0),
  -- P Tuition Fee (after result waiver) = N x B
  tuition_after_waiver numeric not null default 0 check (tuition_after_waiver >= 0),
  -- Q Tuition Fee (2) (after fair waiver) = P - flat fair waiver
  tuition_after_fair_waiver numeric not null default 0 check (tuition_after_fair_waiver >= 0),
  -- R Monthly Fee (stored, pre-quota) = (Q+F)/E
  monthly_fee numeric not null default 0 check (monthly_fee >= 0),
  -- S Semester wise fee (stored, pre-quota) = (Q+F)/D
  semester_wise_fee numeric not null default 0 check (semester_wise_fee >= 0),
  -- T Total Cost = H+F+Q
  total_cost numeric not null default 0 check (total_cost >= 0),
  -- U Background (closed set in the sheet: HSC / Diploma / General)
  background text not null check (background in ('HSC', 'Diploma', 'General')),
  -- V Batch (closed set: Morning / Friday / Evening)
  batch text not null check (batch in ('Morning', 'Friday', 'Evening')),
  -- Z Paid During Admission (= H, or H+1000 for Our Institute)
  paid_at_admission numeric not null default 0 check (paid_at_admission >= 0),
  -- AA Offer Category. NOT check-constrained: the value set is open
  -- (Policy-1 / Policy-2 / Re-Admission (Zero Credit Fee-5500) in the
  -- seed, plus 40% Admission Fees Waiver / 30k & 10k Waiver /
  -- 80% Admission Fee Waiver in Master Dash — dive §2).
  offer text not null,
  -- AB Sister Concern (closed set)
  sister text not null check (sister in ('Others Institute', 'Our Institute')),
  -- AC Semester Type (closed set in the Programs tab)
  semester_type text not null check (semester_type in ('Tri-Semester', 'Bi-Semester')),
  -- AD Campus (full address)
  campus text not null default '',
  -- AE Regular Credit Fee (per-credit fee before scholarship)
  regular_credit_fee numeric not null default 0 check (regular_credit_fee >= 0),
  -- AF Semester, e.g. 'Spring-2027'. NOT check-constrained: future
  -- semester blocks must be addable without a migration.
  semester text not null,
  -- Which semester block this row was seeded from.
  source_semester text not null default 'Spring-2027',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- The 8-condition match (dive §3) must yield exactly one row.
  -- Verified: the 427-row seed has no duplicate match keys.
  unique (program, band_low, band_high, background, batch, sister, offer, semester)
);

comment on table public.fee_rate_rows is
  'Course Fee Generator rate rows — Final Data''25 Spring-2027 block (427 rows). See src/lib/course-fees.ts. Proposal-only; seed with 20261228-course-fee-rates-seed.sql.';

create index if not exists fee_rate_rows_program_semester_idx
  on public.fee_rate_rows (program, semester);

drop trigger if exists fee_rate_rows_set_updated_at on public.fee_rate_rows;
create trigger fee_rate_rows_set_updated_at
  before update on public.fee_rate_rows
  for each row execute function public.set_updated_at();

-- --------------------------------------------------------------------------
-- RLS + grants (same pattern as fee_rates in
-- 20261226-fullaccess-kpi-fees.sql).
--   - SELECT: any authenticated user (officers quote fees from these rows).
--   - INSERT / UPDATE / DELETE: Super Admin only.
-- --------------------------------------------------------------------------
alter table public.fee_rate_rows enable row level security;

grant select, insert, update, delete on public.fee_rate_rows to authenticated;

drop policy if exists "fee_rate_rows: all can read" on public.fee_rate_rows;
create policy "fee_rate_rows: all can read" on public.fee_rate_rows
  for select to authenticated using (true);

drop policy if exists "fee_rate_rows: super admin can write" on public.fee_rate_rows;
create policy "fee_rate_rows: super admin can write" on public.fee_rate_rows
  for all to authenticated using (public.is_super_admin())
  with check (public.is_super_admin());
