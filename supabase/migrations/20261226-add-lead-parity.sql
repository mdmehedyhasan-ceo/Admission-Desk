-- ==========================================================================
-- PROPOSAL ONLY — DO NOT RUN without BOSS's review.
-- Add Lead form parity (2026-12-26): columns for the fields the rebuilt
-- /leads/new form ("Add Lead Contact Info") shows but the leads table
-- does not have yet.
--
-- Today the form shows these fields and the save action reads them, but
-- their values are dropped on save because there is nowhere to store
-- them (see the _unwired block in
-- src/app/(app)/leads/new/actions.ts). The form carries a small on-screen
-- note saying so, so nobody's typing silently disappears without warning.
--
-- NOT repeated here — already proposed in
-- 20261225-databrandix-parity.sql §1 (run that file's items together
-- with these, or not at all):
--   parent_name, parent_phone  (the form's Father / Guardian Name/Phone)
--   whatsapp                   (a separate WhatsApp number, if ever needed)
--
-- After running: wire the fields in createLeadEnglish (actions.ts),
-- delete the on-screen "will be saved once..." note, and show
-- special_note pinned at the top of the lead detail page.
-- No new tables, no new grants (columns on an existing table inherit its
-- table privileges), no changes to RLS policies.
-- ==========================================================================

-- "WhatsApp on this number" toggle under Mobile. (Distinct from the
-- `whatsapp` text column proposed in 20261225, which would hold a
-- *different* WhatsApp number; the toggle says WhatsApp is on the mobile
-- number itself.)
alter table public.leads add column if not exists whatsapp_on_mobile boolean not null default false;

-- Academic Details
alter table public.leads add column if not exists qualification_type text;
alter table public.leads add column if not exists previous_institution text not null default '';

-- Additional Details
alter table public.leads add column if not exists date_of_birth date;
alter table public.leads add column if not exists district text;
alter table public.leads add column if not exists address text not null default '';

-- Special Note: the note is saved today as the lead's first lead_notes
-- row, so nothing is lost. A dedicated column is what the lead detail
-- page needs to pin it "at the top of the lead as soon as it is opened".
alter table public.leads add column if not exists special_note text not null default '';

-- "Added By" — who entered the lead (distinct from Lead Owner).
-- Today the creator is only recorded as the author of the first
-- lead_notes row.
alter table public.leads add column if not exists added_by_id uuid
  references auth.users (id) on delete set null;
alter table public.leads add column if not exists added_by_name text not null default '';

-- Reference (Referrer) — link to the existing referrers table.
alter table public.leads add column if not exists referrer_id uuid
  references public.referrers (id) on delete set null;
