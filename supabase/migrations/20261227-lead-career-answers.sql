-- ==========================================================================
-- PROPOSAL ONLY — DO NOT RUN without BOSS's review.
-- Career & University answers (2026-12-27, Task 1).
--
-- The lead detail page's "Career & University" card showed only
-- "Not answered yet." with a disabled Edit button, because there is NO
-- career model anywhere: no columns on leads, no questionnaire table,
-- and 20261226-lead-detail-parity.sql explicitly leaves "Career &
-- University answers (a questionnaire, not a fixed field set)"
-- uncovered. No fixed DataBrandix questions were found in the deep
-- dive either ("Career & University" in DataBrandix is a Settings tab,
-- not a lead questionnaire), so no fixed fields are invented here.
--
-- Instead this table stores free-form question / answer pairs per
-- lead, edited from the card's Edit form
-- (components/leads/CareerUniversityCard.tsx, action updateCareerAnswers
-- in app/(app)/leads/[id]/actions.ts). Until this migration is applied
-- the card shows a note and the save returns a clear error naming
-- this file.
--
-- After running: add the same statements to supabase/schema.sql so
-- fresh installs match. The table grants below are deliberate: the
-- 2026-12-25 login root cause was schema.sql granting no table-level
-- privileges, so every new table must grant to `authenticated`
-- (the server uses the anon key; RLS then gates by the policies).
-- ==========================================================================

create table if not exists public.lead_career_answers (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  question text not null,
  answer text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.lead_career_answers enable row level security;
grant select, insert, update, delete on public.lead_career_answers to authenticated;
create index if not exists lead_career_answers_lead_idx
  on public.lead_career_answers (lead_id, sort_order);

-- Read/insert/update/delete for any logged-in user; ownership is
-- enforced server-side in updateCareerAnswers (Super Admin /
-- Coordinator any lead, officers and counselors only their own),
-- mirroring the admissions table's permissive policies.
create policy "lead_career_answers: anyone logged in can read"
  on public.lead_career_answers for select to authenticated using (true);
create policy "lead_career_answers: logged-in users can insert"
  on public.lead_career_answers for insert to authenticated with check (true);
create policy "lead_career_answers: logged-in users can update"
  on public.lead_career_answers for update to authenticated using (true) with check (true);
create policy "lead_career_answers: logged-in users can delete"
  on public.lead_career_answers for delete to authenticated using (true);
