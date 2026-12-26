-- ==========================================================================
-- PROPOSAL ONLY — DO NOT RUN without BOSS's review.
-- On-campus admit: record WHO admitted a student, WHETHER the admission
-- came via a handover or a walk-in at the front desk, and WHICH admission
-- policy was chosen.
--
-- Today the Admit step (Log Contact → Physical Visit → Sudden Walk-in
-- Visit → Admit) creates a real admissions row, but public.admissions has
-- no column for any of these three facts:
--   * admitted_by — the table has followup_by (a name), but nothing
--     recording the admitting officer's id.
--   * source — the Admitted Students page derives "walk-in" from the
--     lead's source (leads.source = 'walk_in'), which says how the lead
--     first arrived, not how the admission itself happened: a lead who
--     came in from the website and was later handed over to an officer
--     is NOT a walk-in admission, and a walk-in lead admitted by an
--     officer who never received a handover IS one.
--   * admission_policy — the chosen policy ("40% Waiver Policy" /
--     "Main Policy" / "Sister Concern") lives only as an
--     "Admission Policy: …" line in the contact log body.
--
-- The app code already writes these columns: logContact in
-- app/(app)/leads/[id]/actions.ts inserts the admissions row with the
-- existing columns, then best-effort updates admitted_by /
-- admitted_by_name / source / admission_policy, and always records the
-- same facts in a lead_notes system note
-- ("Admitted by <name> via handover / walk-in (on campus) under <policy>.").
-- Until this migration is applied the update fails silently and the note
-- is the record; once applied, the update starts persisting and the
-- Admitted Students page's walk-in count prefers admissions.source.
--
-- Apply in the Supabase SQL Editor only after BOSS approves, then add the
-- same statements to supabase/schema.sql so fresh installs match.
-- ==========================================================================

alter table public.admissions
  add column if not exists admitted_by uuid references auth.users (id) on delete set null,
  add column if not exists admitted_by_name text not null default '',
  add column if not exists source text check (source in ('handover', 'walk_in')),
  add column if not exists admission_policy text not null default '';

-- No backfill: rows created before this migration have no admitting
-- officer recorded anywhere except the contact log / stage notes, and
-- guessing a source for them would invent data. They keep admitted_by /
-- source NULL, which the Admitted Students page treats as "not recorded"
-- and falls back to the lead's source for the walk-in count.
