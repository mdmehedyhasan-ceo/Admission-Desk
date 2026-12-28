-- ==========================================================================
-- PROPOSAL ONLY — DO NOT RUN without BOSS's review.
-- Lead ownership transfer to the employee roster (2026-12-28).
--
-- Today the Lead Owner picker lists only CRM login accounts (profiles),
-- so only the one registered user can ever be picked, and a lead can
-- only be "owned" by someone with a login. The employee directory
-- (public.employees, 17 Active rows) already holds the whole team, most
-- of whom have no CRM login yet (employees.profile_id IS NULL).
--
-- This file adds the two roster-link columns that let a lead be owned by
-- — and recorded as added by — any Active employee, with or without a
-- login:
--
--   leads.owner_employee_id      uuid references public.employees (id)
--                                on delete set null
--   leads.added_by_employee_id   uuid references public.employees (id)
--                                on delete set null
--
-- RULE (enforced in src/lib/lead-owner.ts, not in the database):
--   * `leads.owner_id` stays the login-linked owner. When the target
--     employee HAS a CRM login, the code sets BOTH owner_id and
--     owner_employee_id (+ owner_name). When the target has NO login,
--     the code sets owner_employee_id + owner_name and leaves owner_id
--     NULL — the assignment is recorded in the roster sense only.
--   * `owner_name` stays the source of truth for display everywhere
--     (lead detail, lead list, My Calls / Bad Contacts rows); it is
--     written on every owner change. owner_employee_id is only the
--     link back to the roster row (fallback display + reporting).
--   * Added By follows the same rule via added_by_employee_id.
--
-- RELATIONSHIP TO 20261226-add-lead-parity.sql (also proposal-only, NOT
-- run): that file already proposes the AUTH-side Added By columns
--   leads.added_by_id   uuid references auth.users (id)
--   leads.added_by_name text
-- This file does NOT duplicate them — it adds only the EMPLOYEE-side
-- link (added_by_employee_id) that the auth-side columns cannot express.
-- Run the two files together (or this one after that one); the code
-- degrades honestly either way — see src/lib/lead-owner.ts.
--
-- WHAT STILL DOES NOT CHANGE (separate decisions for BOSS):
--   * RLS is untouched. An employee with no profiles/auth row has no
--     auth.uid(), so they still cannot SEE "their" leads until they
--     register and are approved; a roster-assigned lead is visible to
--     coordinators and (while owner_id IS NULL) to all logged-in users,
--     but My Calls / Bad Contacts filter owner_id = session.authId, so
--     the assignee sees nothing there until they have a login.
--   * No new tables, no new grants (columns on an existing table
--     inherit its table privileges), no changes to RLS policies.
--
-- After running: no code change is needed — the pickers already list
-- all Active employees and the actions already attempt these columns,
-- falling back gracefully while they are missing.
-- ==========================================================================

alter table public.leads
  add column if not exists owner_employee_id uuid
  references public.employees (id) on delete set null;

comment on column public.leads.owner_employee_id is
  'Roster owner of the lead (public.employees). Set together with owner_id when the employee has a CRM login; set alone (owner_id NULL) when they do not — the assignment is recorded in the roster sense only. owner_name stays the display source of truth. See 20261228 lead-ownership transfer.';

create index if not exists leads_owner_employee_id_idx
  on public.leads (owner_employee_id);

alter table public.leads
  add column if not exists added_by_employee_id uuid
  references public.employees (id) on delete set null;

comment on column public.leads.added_by_employee_id is
  'Roster record of who added the lead (public.employees). Employee-side link for Added By; the auth-side columns added_by_id / added_by_name are proposed separately in 20261226-add-lead-parity.sql and are NOT duplicated here. Changing Added By is recorded on the timeline so the original creator is preserved in history.';

create index if not exists leads_added_by_employee_id_idx
  on public.leads (added_by_employee_id);
