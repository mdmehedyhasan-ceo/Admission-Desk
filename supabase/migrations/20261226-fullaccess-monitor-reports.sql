-- Monitor Center & reporting extras (Package P8) — PROPOSAL ONLY.
-- DO NOT run against the live database until the coordinator approves it.
-- DO NOT edit supabase/schema.sql for this package.
--
-- Adds the monitor_* tables behind Monitor Center / Analytics / Screenshots /
-- Monitor Reports, the report_schedules table behind Report Scheduler, and a
-- small support_requests table behind Live Support Requests / Live Support Chat.
--
-- IMPORTANT — no employee-monitoring agent is installed. These tables hold
-- MANUAL records only (entered by a Super Admin from whatever the team
-- reports, or imported later). Until an agent/collector exists, the monitor
-- pages are empty by design and must never show invented figures.
--
-- Task Report v2 reads the existing `tasks` table, Timeline reads the
-- existing `lead_notes` table, Work Log Report reads the existing `timelogs`
-- table and Project Roadmap reads the existing `projects` table — no new
-- tables are needed for those four.
--
-- All tables use CREATE TABLE IF NOT EXISTS and all policies are dropped
-- before re-creation, so this file is safe to run in any order and re-run.

-- ---------------------------------------------------------------------------
-- 1. monitor_snapshots — one manual snapshot per employee per day.
--    productivity_score is 0–100. status is the employee's live state at the
--    time the snapshot was recorded (online / offline).
-- ---------------------------------------------------------------------------
create table if not exists public.monitor_snapshots (
  id uuid primary key default gen_random_uuid(),
  employee_name text not null,
  employee_email text not null default '',
  department text not null default 'Admission',
  snapshot_date date not null,
  productivity_score numeric not null default 0
    check (productivity_score >= 0 and productivity_score <= 100),
  active_minutes integer not null default 0,
  idle_minutes integer not null default 0,
  focus_minutes integer not null default 0,
  status text not null default 'offline'
    check (status in ('online', 'offline')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (employee_email, snapshot_date)
);
alter table public.monitor_snapshots enable row level security;
drop trigger if exists monitor_snapshots_set_updated_at on public.monitor_snapshots;
create trigger monitor_snapshots_set_updated_at
  before update on public.monitor_snapshots
  for each row execute function public.set_updated_at();

grant select, insert, update, delete on public.monitor_snapshots to authenticated;

drop policy if exists "monitor_snapshots: anyone authenticated can read" on public.monitor_snapshots;
create policy "monitor_snapshots: anyone authenticated can read"
  on public.monitor_snapshots for select to authenticated
  using (true);
drop policy if exists "monitor_snapshots: only super admin can insert" on public.monitor_snapshots;
create policy "monitor_snapshots: only super admin can insert"
  on public.monitor_snapshots for insert to authenticated
  with check (public.is_super_admin());
drop policy if exists "monitor_snapshots: only super admin can update" on public.monitor_snapshots;
create policy "monitor_snapshots: only super admin can update"
  on public.monitor_snapshots for update to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());
drop policy if exists "monitor_snapshots: only super admin can delete" on public.monitor_snapshots;
create policy "monitor_snapshots: only super admin can delete"
  on public.monitor_snapshots for delete to authenticated
  using (public.is_super_admin());

-- ---------------------------------------------------------------------------
-- 2. monitor_screenshots — METADATA records only. No screenshot image file
--    is stored by this CRM; storage_path is a future Storage reference
--    (empty until an agent/collector uploads files).
-- ---------------------------------------------------------------------------
create table if not exists public.monitor_screenshots (
  id uuid primary key default gen_random_uuid(),
  employee_name text not null,
  employee_email text not null default '',
  snapshot_date date not null,
  app text not null default '',
  category text not null default 'neutral'
    check (category in ('productive', 'neutral', 'unproductive')),
  storage_path text not null default '',
  captured_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table public.monitor_screenshots enable row level security;

grant select, insert, update, delete on public.monitor_screenshots to authenticated;

drop policy if exists "monitor_screenshots: anyone authenticated can read" on public.monitor_screenshots;
create policy "monitor_screenshots: anyone authenticated can read"
  on public.monitor_screenshots for select to authenticated
  using (true);
drop policy if exists "monitor_screenshots: only super admin can insert" on public.monitor_screenshots;
create policy "monitor_screenshots: only super admin can insert"
  on public.monitor_screenshots for insert to authenticated
  with check (public.is_super_admin());
drop policy if exists "monitor_screenshots: only super admin can update" on public.monitor_screenshots;
create policy "monitor_screenshots: only super admin can update"
  on public.monitor_screenshots for update to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());
drop policy if exists "monitor_screenshots: only super admin can delete" on public.monitor_screenshots;
create policy "monitor_screenshots: only super admin can delete"
  on public.monitor_screenshots for delete to authenticated
  using (public.is_super_admin());

-- ---------------------------------------------------------------------------
-- 3. report_schedules — scheduled report runs (Report Scheduler page).
--    No scheduler runner is built here: next_run / last_run are bookkeeping
--    fields a future cron job (or a Super Admin) updates. Nothing is emailed
--    automatically — there is no mail provider configured.
-- ---------------------------------------------------------------------------
create table if not exists public.report_schedules (
  id uuid primary key default gen_random_uuid(),
  report_name text not null,
  frequency text not null default 'weekly'
    check (frequency in ('daily', 'weekly', 'monthly')),
  recipients text not null default '',
  next_run date,
  last_run date,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.report_schedules enable row level security;
drop trigger if exists report_schedules_set_updated_at on public.report_schedules;
create trigger report_schedules_set_updated_at
  before update on public.report_schedules
  for each row execute function public.set_updated_at();

grant select, insert, update, delete on public.report_schedules to authenticated;

drop policy if exists "report_schedules: anyone authenticated can read" on public.report_schedules;
create policy "report_schedules: anyone authenticated can read"
  on public.report_schedules for select to authenticated
  using (true);
drop policy if exists "report_schedules: only super admin can insert" on public.report_schedules;
create policy "report_schedules: only super admin can insert"
  on public.report_schedules for insert to authenticated
  with check (public.is_super_admin());
drop policy if exists "report_schedules: only super admin can update" on public.report_schedules;
create policy "report_schedules: only super admin can update"
  on public.report_schedules for update to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());
drop policy if exists "report_schedules: only super admin can delete" on public.report_schedules;
create policy "report_schedules: only super admin can delete"
  on public.report_schedules for delete to authenticated
  using (public.is_super_admin());

-- ---------------------------------------------------------------------------
-- 4. support_requests — live-support requests (Live Support Requests page)
--    and the request list behind Live Support Chat. A request is a record
--    only: there is no live-chat widget or real-time messaging connected,
--    so the chat page shows the request and states plainly that no live
--    chat session exists yet.
-- ---------------------------------------------------------------------------
create table if not exists public.support_requests (
  id uuid primary key default gen_random_uuid(),
  requester_name text not null,
  requester_email text not null default '',
  channel text not null default 'website'
    check (channel in ('website', 'whatsapp', 'phone', 'email', 'walk-in')),
  subject text not null default '',
  status text not null default 'open'
    check (status in ('open', 'in_progress', 'resolved', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.support_requests enable row level security;
drop trigger if exists support_requests_set_updated_at on public.support_requests;
create trigger support_requests_set_updated_at
  before update on public.support_requests
  for each row execute function public.set_updated_at();

grant select, insert, update, delete on public.support_requests to authenticated;

drop policy if exists "support_requests: anyone authenticated can read" on public.support_requests;
create policy "support_requests: anyone authenticated can read"
  on public.support_requests for select to authenticated
  using (true);
drop policy if exists "support_requests: only super admin can insert" on public.support_requests;
create policy "support_requests: only super admin can insert"
  on public.support_requests for insert to authenticated
  with check (public.is_super_admin());
drop policy if exists "support_requests: only super admin can update" on public.support_requests;
create policy "support_requests: only super admin can update"
  on public.support_requests for update to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());
drop policy if exists "support_requests: only super admin can delete" on public.support_requests;
create policy "support_requests: only super admin can delete"
  on public.support_requests for delete to authenticated
  using (public.is_super_admin());
