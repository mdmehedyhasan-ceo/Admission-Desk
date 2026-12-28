-- ==========================================================================
-- PROPOSAL ONLY — DO NOT RUN without BOSS's review.
-- Activity Log (2026-12-28).
--
-- Today there is no audit / activity log anywhere in the CRM: when a lead
-- is created, a contact is logged, a lead is transferred or a visit is
-- booked, nothing records WHO did it, from WHERE, or on WHICH device.
-- This file adds one append-only table, public.activity_logs, that the
-- shared helper src/lib/activity-log.ts writes to (one row per action).
-- Nothing in the app reads or writes this table yet — callers are wired
-- up separately, one action at a time, after this migration is approved.
--
-- WHAT IT STORES (one row per logged action):
--   * Who: user_id (auth.users, snapshot at log time) + username and
--     user_role as plain-text snapshots, so a row still reads correctly
--     if the profile is later renamed or the role is changed.
--   * Where / on what: ip_address (public/network IP as seen by the
--     server — see the comment in src/lib/activity-log.ts), the raw
--     user_agent (truncated), and the parsed device_type / browser / os.
--   * What: panel (e.g. 'Leads', 'Log Contact', 'TL Desk'), action
--     (e.g. 'lead_created', 'contact_logged', 'lead_transferred',
--     'page_view'), lead_id + lead_mobile when the action is about a
--     lead, and a short human-readable detail line.
--
-- APPEND-ONLY BY DESIGN: there are NO update or delete policies, and
-- the grant below covers select + insert only. A log row can never be
-- edited or removed through the app's (anon-key) client. If a row ever
-- has to be removed (e.g. a wrongly logged phone number), that is a
-- manual, service-role / SQL Editor job for the Super Admin, and it
-- should be noted down when it happens.
--
-- RLS DECISIONS (read the policies, not just the summary):
--   * SELECT — Super Admin and Coordinator see ALL rows, via the
--     existing public.is_coordinator() helper (schema.sql: it returns
--     true for role super_admin or coordinator). Officers, counselors
--     and viewers see ONLY their own rows (user_id = auth.uid()).
--     Rows with user_id IS NULL (system rows, see below) match no
--     officer's auth.uid(), so only Super Admin / Coordinator can
--     ever read them.
--   * INSERT — any logged-in user may insert a row whose user_id is
--     their own auth.uid() OR IS NULL. The NULL branch exists for
--     system rows written without a session (e.g. a login attempt
--     logged before anyone is signed in). A NULL row is harmless to
--     write and unreadable to officers (see SELECT above), and it
--     still carries the username / ip_address / user_agent snapshots
--     taken at the time. NOTE the honest limit: this policy covers
--     the `authenticated` role only. A truly anonymous (anon-role)
--     caller — e.g. a failed login on the /login page itself — cannot
--     write through it at all; logging those events needs a separate
--     service-role path, which is NOT built here (deferred).
--   * No UPDATE / DELETE policy exists on purpose (append-only).
--
-- GRANTS: select + insert to authenticated only. This is deliberate:
-- without the table-level grant every insert fails with 42501 (the
-- 2026-12-25 login root cause — schema.sql granted no table-level
-- privileges on any of the 30 tables, so every PostgREST read as
-- `authenticated` failed before RLS was evaluated). The RLS policies
-- above are the access control; the grant is only the door.
--
-- INDEXES: created_at desc (the log is almost always read newest-first),
-- user_id (per-user history), lead_id (per-lead history) and panel
-- (per-panel filtering). No updated_at column exists on this table, so
-- there is no set_updated_at trigger (the trigger only makes sense on
-- tables with updated_at — see schema.sql).
--
-- DEGRADATION: until this migration runs, src/lib/activity-log.ts
-- detects the missing table (42P01 / PGRST204) and returns silently —
-- logging never fails the action it wraps (lead save, contact log, …).
-- ==========================================================================

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  username text not null default '',
  user_role text not null default '',
  ip_address text not null default '',
  user_agent text not null default '',
  device_type text
    check (device_type is null or device_type in ('mobile', 'desktop', 'tablet', 'unknown')),
  browser text,
  os text,
  panel text not null,
  action text not null,
  lead_id uuid references public.leads (id) on delete set null,
  lead_mobile text not null default '',
  detail text not null default '',
  created_at timestamptz not null default now()
);

comment on table public.activity_logs is
  'Append-only audit / activity log (2026-12-28). One row per logged action: who (user_id + username / user_role snapshots), where / on what (ip_address, user_agent, device_type, browser, os), and what (panel, action, lead_id, lead_mobile, detail). No update/delete policies on purpose — rows are never edited through the app.';

alter table public.activity_logs enable row level security;

grant select, insert on public.activity_logs to authenticated;

-- Super Admin and Coordinator read every row.
create policy "activity_logs: coordinator can read all"
  on public.activity_logs for select to authenticated
  using (public.is_coordinator());

-- Officers, counselors and viewers read only their own rows.
-- (user_id IS NULL system rows match nobody here — coordinator only.)
create policy "activity_logs: users can read own rows"
  on public.activity_logs for select to authenticated
  using (user_id = auth.uid());

-- Anyone logged in may log their own actions; user_id IS NULL is allowed
-- for system rows written without a session (see the header comment).
create policy "activity_logs: logged-in users can insert own or system rows"
  on public.activity_logs for insert to authenticated
  with check (user_id = auth.uid() or user_id is null);

create index if not exists activity_logs_created_at_idx
  on public.activity_logs (created_at desc);
create index if not exists activity_logs_user_id_idx
  on public.activity_logs (user_id);
create index if not exists activity_logs_lead_id_idx
  on public.activity_logs (lead_id);
create index if not exists activity_logs_panel_idx
  on public.activity_logs (panel);
