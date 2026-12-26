-- ==========================================================================
-- PROPOSAL ONLY — DO NOT RUN without BOSS's review.
-- Handover parity: columns the handover flow needs that public.handovers
-- does not have today (see supabase/schema.sql).
--
-- The handover flow works WITHOUT this migration: createHandover in
-- src/app/(app)/handovers/actions.ts stores the handover with the columns
-- that exist today, and writes the reason + note into a 'system' lead note
-- on the lead's timeline (so the handovers list can still show a reason
-- derived from that note, as it does today). After this migration is
-- applied, the same action stores reason / note / from_officer_id on the
-- handover row itself, and the handovers list reads them directly.
-- Apply in the Supabase SQL Editor only after BOSS approves, then add the
-- same statements to supabase/schema.sql so fresh installs match.
-- ==========================================================================

-- --------------------------------------------------------------------------
-- 1. handovers — reason + note for the handover, and who handed it over
-- --------------------------------------------------------------------------
alter table public.handovers
  add column if not exists reason text not null default '',
  add column if not exists note text not null default '',
  add column if not exists from_officer_id uuid references auth.users (id) on delete set null;

-- --------------------------------------------------------------------------
-- 2. handovers.status — allow 'handed_back', so a receiving officer can
--    send a lead back to the counselor instead of only marking it done.
--    The app reads this value when present (handovers list "Handed Back"
--    count/filter); until then it always shows 0.
-- --------------------------------------------------------------------------
alter table public.handovers drop constraint if exists handovers_status_check;
alter table public.handovers add constraint handovers_status_check
  check (status in ('to_call', 'done', 'handed_back'));
