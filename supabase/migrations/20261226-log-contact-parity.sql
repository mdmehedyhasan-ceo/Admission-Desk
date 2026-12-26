-- ==========================================================================
-- PROPOSAL ONLY — DO NOT RUN without BOSS's review.
-- Log Contact parity: first-class columns for what the Log Contact modal
-- currently has to encode into lead_notes.body as text lines.
-- Every field below is stored today inside the body string built by
-- buildContactBody (components/leads/log-contact-format.ts):
--   "[Phone Call] Prospects: Positive" + note + "Call Summary: ..." +
--   "Next Follow-up: ..." + optional "Duration: ... min" / "Reminder: On"
-- Apply in the Supabase SQL Editor only after BOSS approves, then add the
-- same statements to supabase/schema.sql so fresh installs match.
-- Until then the modal works without this migration (encoding only).
-- ==========================================================================

-- --------------------------------------------------------------------------
-- 1. lead_notes — one column per Log Contact field
-- --------------------------------------------------------------------------
alter table public.lead_notes
  add column if not exists channel text
    check (channel in ('phone_call','whatsapp_call','whatsapp_message','sms','email','physical_visit')),
  add column if not exists prospects text
    check (prospects in ('positive','maybe','negative','declined')),
  add column if not exists call_summary text not null default '',
  add column if not exists note_text text not null default '',
  add column if not exists next_followup_at timestamptz,
  add column if not exists send_reminder boolean not null default true,
  add column if not exists duration_minutes integer
    check (duration_minutes is null or duration_minutes > 0);

-- --------------------------------------------------------------------------
-- 2. lead_notes.kind — allow the channels as kinds directly, so a
--    WhatsApp Call row no longer has to hide as kind 'note' with a
--    "[WhatsApp Call]" prefix. Only needed if the app is changed to store
--    the channel in kind; the modal today keeps the old kind values.
-- --------------------------------------------------------------------------
-- alter table public.lead_notes drop constraint lead_notes_kind_check;
-- alter table public.lead_notes add constraint lead_notes_kind_check
--   check (kind in ('call','phone_call','whatsapp_call','whatsapp_message',
--                   'sms','email','physical_visit','note','visit','followup',
--                   'system'));

-- --------------------------------------------------------------------------
-- 3. Backfill sketch (run only after 1. is applied, and only after a
--    backup). Parses the encoded body format; rows that do not match the
--    format are left alone for manual review.
-- --------------------------------------------------------------------------
-- update public.lead_notes
-- set channel = case
--     when body like '[Phone Call]%' then 'phone_call'
--     when body like '[WhatsApp Call]%' then 'whatsapp_call'
--     when body like '[WhatsApp Message]%' then 'whatsapp_message'
--     when body like '[WhatsApp]%' then 'whatsapp_message'
--     when body like '[SMS]%' then 'sms'
--     when body like '[Email]%' then 'email'
--     when body like '[Physical Visit]%' then 'physical_visit'
--     when body like '[In-person]%' then 'physical_visit'
--     when body like '[Note]%' then 'note'
--     when body like '[Call]%' then 'phone_call'
--     else null end,
--   prospects = lower(substring(body from 'Prospects: ([A-Za-z]+)')),
--   call_summary = coalesce(
--     substring(body from 'Call Summary: ([^\n]*)'), ''),
--   note_text = coalesce(
--     substring(body from '\n([^\n]*)\nCall Summary:'),
--     substring(body from '\n(.*)$'), ''),
--   send_reminder = (body like '%Reminder: On%')
-- where kind in ('call', 'note')
--   and body like '[%] Prospects: %';

-- --------------------------------------------------------------------------
-- 4. What stays unimplemented even after this migration
-- --------------------------------------------------------------------------
-- The "Send Reminder" toggle only records the flag. Nothing in the CRM
-- sends a reminder on the follow-up day (no scheduler / notification job
-- exists for it), so the flag alone does not remind anyone. A reminder
-- job (cron + notifications insert) is a separate piece of work.
