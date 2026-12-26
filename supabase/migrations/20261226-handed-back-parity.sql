-- ==========================================================================
-- PROPOSAL ONLY — DO NOT RUN without BOSS's review.
-- Handed-back flow: columns the return-to-counselor flow needs that
-- public.handovers does not have today (see supabase/schema.sql).
--
-- DataBrandix counselor deep dive (2026-12-26, §3.4): when a scheduled
-- visit is a No Show, or the student came but was not admitted, the lead
-- RETURNS to the counselor ("Handed Back" / "Returned") and appears in
-- the Handovers page "back to you" list with a follow-up due, the
-- original handover note, and a "Why it came back" reason.
--
-- The flow works WITHOUT this migration: handBackHandover in
-- src/app/(app)/handovers/actions.ts reverts the lead owner to the
-- handover's from_officer, sets the follow-up due, moves the stage back
-- to In Contact, and records the return reason in a 'system' lead note
-- on the lead's timeline. The handover row itself keeps status
-- 'to_call' (the status check still blocks 'handed_back') and the page
-- derives "Returned" from the stored return reason / timeline note.
-- After this migration is applied, the same action stores status
-- 'handed_back' plus the return reason and return time on the row
-- itself, and the Handovers page reads them directly.
-- Apply in the Supabase SQL Editor only after BOSS approves, then add the
-- same statements to supabase/schema.sql so fresh installs match.
-- ==========================================================================

-- --------------------------------------------------------------------------
-- 1. handovers — why the lead came back, and when
-- --------------------------------------------------------------------------
alter table public.handovers
  add column if not exists returned_reason text not null default '',
  add column if not exists returned_at timestamptz;

-- --------------------------------------------------------------------------
-- 2. handovers.status — allow 'handed_back', so a receiving officer can
--    send a lead back to the counselor instead of only marking it done.
--    Self-contained: drops and re-adds the check with all three values,
--    so it works whether or not
--    supabase/migrations/20261226-handovers-parity.sql was applied first.
-- --------------------------------------------------------------------------
alter table public.handovers drop constraint if exists handovers_status_check;
alter table public.handovers add constraint handovers_status_check
  check (status in ('to_call', 'done', 'handed_back'));
