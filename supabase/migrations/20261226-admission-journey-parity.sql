-- ==========================================================================
-- PROPOSAL ONLY — DO NOT RUN without BOSS's review.
-- Admission Journey parity: give the lead a first-class prospect rating
-- so the Admission Journey panel's Save can persist it.
--
-- Today the prospect rating lives only on the latest contact log's
-- "Prospects: …" line inside lead_notes.body (see
-- components/leads/log-contact-format.ts). The panel reads that line, and
-- its Save persists the assigned campus on leads.campus immediately; the
-- prospect update is attempted against this column and, until this
-- migration is applied, is reported as a warning instead of failing the
-- save (see updateAdmissionJourney in app/(app)/leads/[id]/actions.ts).
--
-- Apply in the Supabase SQL Editor only after BOSS approves, then add the
-- same statement to supabase/schema.sql so fresh installs match.
-- ==========================================================================

alter table public.leads
  add column if not exists prospects text
    check (prospects in ('positive', 'maybe', 'negative', 'declined'));

-- Backfill from each lead's latest contact log, where one exists.
-- update public.leads l
-- set prospects = lower(substring(n.body from 'Prospects: ([A-Za-z]+)'))
-- from public.lead_notes n
-- where n.lead_id = l.id
--   and n.body like '[%] Prospects: %'
--   and n.created_at = (
--     select max(created_at) from public.lead_notes
--     where lead_id = l.id and body like '[%] Prospects: %'
--   );

-- --------------------------------------------------------------------------
-- What stays unimplemented even after this migration
-- --------------------------------------------------------------------------
-- The Admit step's admission policy ("40% Waiver Policy" / "Main Policy" /
-- "Sister Concern") is stored as an "Admission Policy: …" text line in the
-- contact log body, not in a column: fee_policies holds semester policies
-- ("Spring-2027 Bi-Semester", …), not these three names, and the
-- admissions table has no policy column. Admitting a lead also does not
-- create an admissions row yet — the stage becomes "admitted" and the
-- Admitted Students page reads the admissions table, so an admitted lead
-- only appears there once an admissions row is created for it.
