-- Counselor role: widen the profiles.role CHECK constraint (proposal only —
-- DO NOT run against the live database until the coordinator approves it).
--
-- The built-in role 'counselor' ("Education Counselor (Telecommunication
-- Officer)") was added to the app in src/lib/roles.ts, but profiles.role is
-- still limited by the check constraint created in supabase/schema.sql:
--   check (role in ('super_admin', 'coordinator', 'officer', 'viewer'))
-- Until this migration is run, 'counselor' CANNOT be stored in
-- profiles.role — assigning it from /admin/employees or the Master Panel
-- will fail at the database. Nothing else in this file changes behaviour;
-- the seeded roles row + permission rows for counselor live in
-- supabase/migrations/20261226-roles-access.sql.
--
-- supabase/schema.sql is NOT edited: this file is the only place the
-- constraint changes, so the widening is reviewable on its own.

-- The inline check in schema.sql gets the default Postgres name
-- profiles_role_check. Drop it if present, then add the widened one with
-- all five built-in values.
alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('super_admin', 'coordinator', 'officer', 'counselor', 'viewer'));
