-- Roles & Access storage (proposal only — DO NOT run against the live
-- database until the coordinator approves it).
--
-- Adds the `roles` / `role_permissions` tables behind the Roles & Access
-- system (src/lib/roles.ts) and a `profiles.role_id` column so a user can
-- hold a custom role. The existing `profiles.role` text column and its
-- check constraint are NOT changed — `role` stays the built-in fallback
-- whenever `role_id` is null.
--
-- Until this migration is run, the app works exactly as before: every user
-- resolves to one of the 5 built-in matrices in src/lib/roles.ts, and the
-- Roles pages show an honest note that custom roles need this migration.
--
-- Seed matrices below are copied EXACTLY from BUILTIN_ROLES in
-- src/lib/roles.ts (super_admin = all access on all 29 modules;
-- coordinator / officer / counselor / viewer as defined there). Do not edit
-- the seeded permission rows by hand — change the defaults in roles.ts and
-- re-derive this file.
--
-- NOTE: the profiles.role CHECK constraint in supabase/schema.sql still
-- allows only the original 4 values. The 5th value ('counselor') is added
-- by the separate proposal-only migration
-- supabase/migrations/20261226-counselor-role.sql — run that one too, or
-- 'counselor' cannot be stored in profiles.role.

-- ---------------------------------------------------------------------------
-- 1. Roles table (one row per role; built-ins are seeded, customs are
--    created from the Roles & Access pages).
-- ---------------------------------------------------------------------------
create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  key text unique not null,
  name text not null,
  description text not null default '',
  is_builtin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.roles enable row level security;
drop trigger if exists roles_set_updated_at on public.roles;
create trigger roles_set_updated_at
  before update on public.roles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. Role permissions (one row per role x module; missing module = denied,
--    matching matrixFromRows in src/lib/roles.ts).
-- ---------------------------------------------------------------------------
create table if not exists public.role_permissions (
  role_id uuid not null references public.roles (id) on delete cascade,
  module text not null,
  can_view boolean not null default false,
  can_create boolean not null default false,
  can_edit boolean not null default false,
  can_delete boolean not null default false,
  primary key (role_id, module)
);
alter table public.role_permissions enable row level security;

-- ---------------------------------------------------------------------------
-- 3. profiles.role_id — the custom-role pointer. NULL means "use the
--    built-in matrix for profiles.role".
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists role_id uuid references public.roles (id) on delete set null;

-- ---------------------------------------------------------------------------
-- 4. Seed the 5 built-in roles (fixed UUIDs so the permission rows below
--    can reference them; re-runnable via ON CONFLICT).
-- ---------------------------------------------------------------------------
insert into public.roles (id, key, name, description, is_builtin) values
  ('00000000-0000-0000-0000-000000000001', 'super_admin', 'Super Admin',
   'Full access to everything, including Roles & Access and user management.', true),
  ('00000000-0000-0000-0000-000000000002', 'coordinator', 'Coordinator',
   'Sees the whole office, manages the admission panel, CSV import and approvals. Cannot manage roles.', true),
  ('00000000-0000-0000-0000-000000000003', 'officer', 'Admission Officer',
   'Works only on their own leads and tasks. Read-only on office-wide reports.', true),
  ('00000000-0000-0000-0000-000000000004', 'viewer', 'Viewer',
   'Read-only access to dashboards, leads and reports. Cannot create, edit or delete anything.', true),
  ('00000000-0000-0000-0000-000000000005', 'counselor', 'Education Counselor (Telecommunication Officer)',
   'Backend caller — calls students and hands positive leads over. Same access as an Admission Officer, plus read/write on Work so they can log work.', true)
on conflict (key) do nothing;

-- 5. Seed the built-in matrices — copied EXACTLY from BUILTIN_ROLES.
--    Columns: (role_id, module, can_view, can_create, can_edit, can_delete).
--    super_admin: all access on all 29 modules.
insert into public.role_permissions (role_id, module, can_view, can_create, can_edit, can_delete) values
  ('00000000-0000-0000-0000-000000000001', 'dashboard', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'calendar', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'leads', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'lead_contacts', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'calls_today', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'bad_contacts', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'tl_desk', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'support_desk', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'officer_duty', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'hr', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'finance', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'work', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'tickets', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'events', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'notice_board', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'knowledge_base', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'recruit', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'biometric', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'performance', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'monitor_center', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'reports', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'settings', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'csv_import', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'lead_admin', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'deals', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'messaging', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'kpi_fees', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'qr_links', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'roles_access', true, true, true, true)
on conflict (role_id, module) do nothing;

-- coordinator: view-only on the office-wide modules, read/write
-- (view+create+edit, no delete) on the 8 admission-work modules,
-- no access to Roles & Access.
insert into public.role_permissions (role_id, module, can_view, can_create, can_edit, can_delete) values
  ('00000000-0000-0000-0000-000000000002', 'dashboard', true, false, false, false),
  ('00000000-0000-0000-0000-000000000002', 'calendar', true, false, false, false),
  ('00000000-0000-0000-0000-000000000002', 'leads', true, true, true, false),
  ('00000000-0000-0000-0000-000000000002', 'lead_contacts', true, true, true, false),
  ('00000000-0000-0000-0000-000000000002', 'calls_today', true, true, true, false),
  ('00000000-0000-0000-0000-000000000002', 'bad_contacts', true, true, true, false),
  ('00000000-0000-0000-0000-000000000002', 'tl_desk', true, true, true, false),
  ('00000000-0000-0000-0000-000000000002', 'support_desk', true, true, true, false),
  ('00000000-0000-0000-0000-000000000002', 'officer_duty', true, true, true, false),
  ('00000000-0000-0000-0000-000000000002', 'hr', true, false, false, false),
  ('00000000-0000-0000-0000-000000000002', 'finance', true, false, false, false),
  ('00000000-0000-0000-0000-000000000002', 'work', true, false, false, false),
  ('00000000-0000-0000-0000-000000000002', 'tickets', true, false, false, false),
  ('00000000-0000-0000-0000-000000000002', 'events', true, false, false, false),
  ('00000000-0000-0000-0000-000000000002', 'notice_board', true, false, false, false),
  ('00000000-0000-0000-0000-000000000002', 'knowledge_base', true, false, false, false),
  ('00000000-0000-0000-0000-000000000002', 'recruit', true, false, false, false),
  ('00000000-0000-0000-0000-000000000002', 'biometric', true, false, false, false),
  ('00000000-0000-0000-0000-000000000002', 'performance', true, false, false, false),
  ('00000000-0000-0000-0000-000000000002', 'monitor_center', true, false, false, false),
  ('00000000-0000-0000-0000-000000000002', 'reports', true, false, false, false),
  ('00000000-0000-0000-0000-000000000002', 'settings', true, false, false, false),
  ('00000000-0000-0000-0000-000000000002', 'csv_import', true, true, true, false),
  ('00000000-0000-0000-0000-000000000002', 'lead_admin', true, false, false, false),
  ('00000000-0000-0000-0000-000000000002', 'deals', true, false, false, false),
  ('00000000-0000-0000-0000-000000000002', 'messaging', true, false, false, false),
  ('00000000-0000-0000-0000-000000000002', 'kpi_fees', true, false, false, false),
  ('00000000-0000-0000-0000-000000000002', 'qr_links', true, false, false, false),
  ('00000000-0000-0000-0000-000000000002', 'roles_access', false, false, false, false)
on conflict (role_id, module) do nothing;

-- officer: view-only on dashboard / calendar / knowledge / notice /
-- events / tickets / work / reports; read/write (view+create+edit,
-- no delete) on leads / lead_contacts / calls_today / bad_contacts /
-- support_desk; nothing else.
insert into public.role_permissions (role_id, module, can_view, can_create, can_edit, can_delete) values
  ('00000000-0000-0000-0000-000000000003', 'dashboard', true, false, false, false),
  ('00000000-0000-0000-0000-000000000003', 'calendar', true, false, false, false),
  ('00000000-0000-0000-0000-000000000003', 'leads', true, true, true, false),
  ('00000000-0000-0000-0000-000000000003', 'lead_contacts', true, true, true, false),
  ('00000000-0000-0000-0000-000000000003', 'calls_today', true, true, true, false),
  ('00000000-0000-0000-0000-000000000003', 'bad_contacts', true, true, true, false),
  ('00000000-0000-0000-0000-000000000003', 'tl_desk', false, false, false, false),
  ('00000000-0000-0000-0000-000000000003', 'support_desk', true, true, true, false),
  ('00000000-0000-0000-0000-000000000003', 'officer_duty', false, false, false, false),
  ('00000000-0000-0000-0000-000000000003', 'hr', false, false, false, false),
  ('00000000-0000-0000-0000-000000000003', 'finance', false, false, false, false),
  ('00000000-0000-0000-0000-000000000003', 'work', true, false, false, false),
  ('00000000-0000-0000-0000-000000000003', 'tickets', true, false, false, false),
  ('00000000-0000-0000-0000-000000000003', 'events', true, false, false, false),
  ('00000000-0000-0000-0000-000000000003', 'notice_board', true, false, false, false),
  ('00000000-0000-0000-0000-000000000003', 'knowledge_base', true, false, false, false),
  ('00000000-0000-0000-0000-000000000003', 'recruit', false, false, false, false),
  ('00000000-0000-0000-0000-000000000003', 'biometric', false, false, false, false),
  ('00000000-0000-0000-0000-000000000003', 'performance', false, false, false, false),
  ('00000000-0000-0000-0000-000000000003', 'monitor_center', false, false, false, false),
  ('00000000-0000-0000-0000-000000000003', 'reports', true, false, false, false),
  ('00000000-0000-0000-0000-000000000003', 'settings', false, false, false, false),
  ('00000000-0000-0000-0000-000000000003', 'csv_import', false, false, false, false),
  ('00000000-0000-0000-0000-000000000003', 'lead_admin', false, false, false, false),
  ('00000000-0000-0000-0000-000000000003', 'deals', true, false, false, false),
  ('00000000-0000-0000-0000-000000000003', 'messaging', true, false, false, false),
  ('00000000-0000-0000-0000-000000000003', 'kpi_fees', true, false, false, false),
  ('00000000-0000-0000-0000-000000000003', 'qr_links', true, false, false, false),
  ('00000000-0000-0000-0000-000000000003', 'roles_access', false, false, false, false)
on conflict (role_id, module) do nothing;

-- viewer: view-only on dashboard / leads / lead_contacts / calls_today /
-- knowledge_base / notice_board / reports; nothing else.
insert into public.role_permissions (role_id, module, can_view, can_create, can_edit, can_delete) values
  ('00000000-0000-0000-0000-000000000004', 'dashboard', true, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'calendar', false, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'leads', true, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'lead_contacts', true, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'calls_today', true, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'bad_contacts', false, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'tl_desk', false, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'support_desk', false, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'officer_duty', false, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'hr', false, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'finance', false, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'work', false, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'tickets', false, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'events', false, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'notice_board', true, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'knowledge_base', true, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'recruit', false, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'biometric', false, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'performance', false, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'monitor_center', false, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'reports', true, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'settings', false, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'csv_import', false, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'lead_admin', false, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'deals', false, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'messaging', false, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'kpi_fees', false, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'qr_links', true, false, false, false),
  ('00000000-0000-0000-0000-000000000004', 'roles_access', false, false, false, false)
on conflict (role_id, module) do nothing;

-- counselor: same as officer, except Work is read/write (view+create+edit,
-- no delete) so counselors can log work. View-only on dashboard / calendar /
-- knowledge_base / notice_board / events / tickets / reports / deals /
-- messaging / kpi_fees / qr_links; read/write (view+create+edit, no delete)
-- on leads / lead_contacts / calls_today / bad_contacts / support_desk /
-- work; nothing else.
insert into public.role_permissions (role_id, module, can_view, can_create, can_edit, can_delete) values
  ('00000000-0000-0000-0000-000000000005', 'dashboard', true, false, false, false),
  ('00000000-0000-0000-0000-000000000005', 'calendar', true, false, false, false),
  ('00000000-0000-0000-0000-000000000005', 'leads', true, true, true, false),
  ('00000000-0000-0000-0000-000000000005', 'lead_contacts', true, true, true, false),
  ('00000000-0000-0000-0000-000000000005', 'calls_today', true, true, true, false),
  ('00000000-0000-0000-0000-000000000005', 'bad_contacts', true, true, true, false),
  ('00000000-0000-0000-0000-000000000005', 'tl_desk', false, false, false, false),
  ('00000000-0000-0000-0000-000000000005', 'support_desk', true, true, true, false),
  ('00000000-0000-0000-0000-000000000005', 'officer_duty', false, false, false, false),
  ('00000000-0000-0000-0000-000000000005', 'hr', false, false, false, false),
  ('00000000-0000-0000-0000-000000000005', 'finance', false, false, false, false),
  ('00000000-0000-0000-0000-000000000005', 'work', true, true, true, false),
  ('00000000-0000-0000-0000-000000000005', 'tickets', true, false, false, false),
  ('00000000-0000-0000-0000-000000000005', 'events', true, false, false, false),
  ('00000000-0000-0000-0000-000000000005', 'notice_board', true, false, false, false),
  ('00000000-0000-0000-0000-000000000005', 'knowledge_base', true, false, false, false),
  ('00000000-0000-0000-0000-000000000005', 'recruit', false, false, false, false),
  ('00000000-0000-0000-0000-000000000005', 'biometric', false, false, false, false),
  ('00000000-0000-0000-0000-000000000005', 'performance', false, false, false, false),
  ('00000000-0000-0000-0000-000000000005', 'monitor_center', false, false, false, false),
  ('00000000-0000-0000-0000-000000000005', 'reports', true, false, false, false),
  ('00000000-0000-0000-0000-000000000005', 'settings', false, false, false, false),
  ('00000000-0000-0000-0000-000000000005', 'csv_import', false, false, false, false),
  ('00000000-0000-0000-0000-000000000005', 'lead_admin', false, false, false, false),
  ('00000000-0000-0000-0000-000000000005', 'deals', true, false, false, false),
  ('00000000-0000-0000-0000-000000000005', 'messaging', true, false, false, false),
  ('00000000-0000-0000-0000-000000000005', 'kpi_fees', true, false, false, false),
  ('00000000-0000-0000-0000-000000000005', 'qr_links', true, false, false, false),
  ('00000000-0000-0000-0000-000000000005', 'roles_access', false, false, false, false)
on conflict (role_id, module) do nothing;

-- ---------------------------------------------------------------------------
-- 6. Grants (mirror the grants style at the end of schema.sql).
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on public.roles to authenticated;
grant select, insert, update, delete on public.role_permissions to authenticated;

-- ---------------------------------------------------------------------------
-- 7. RLS: every authenticated user may read roles + permissions (the app
--    resolves effective access from them); only Super Admin may write.
--    RLS still enforces row-level access; the grants only open the tables.
-- ---------------------------------------------------------------------------
create policy "roles: anyone authenticated can read"
  on public.roles for select to authenticated
  using (true);
create policy "roles: only super admin can insert"
  on public.roles for insert to authenticated
  with check (public.is_super_admin());
create policy "roles: only super admin can update"
  on public.roles for update to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());
create policy "roles: only super admin can delete"
  on public.roles for delete to authenticated
  using (public.is_super_admin());

create policy "role_permissions: anyone authenticated can read"
  on public.role_permissions for select to authenticated
  using (true);
create policy "role_permissions: only super admin can insert"
  on public.role_permissions for insert to authenticated
  with check (public.is_super_admin());
create policy "role_permissions: only super admin can update"
  on public.role_permissions for update to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());
create policy "role_permissions: only super admin can delete"
  on public.role_permissions for delete to authenticated
  using (public.is_super_admin());

-- ---------------------------------------------------------------------------
-- 8. Only Super Admin may change profiles.role_id (mirror the existing
--    protect_profile_fields trigger in schema.sql; that trigger is NOT
--    modified — this is a separate trigger for the new column only).
-- ---------------------------------------------------------------------------
create or replace function public.protect_profile_role_id()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.role_id is distinct from new.role_id and not public.is_super_admin() then
    raise exception 'Only Super Admin can change custom roles';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_protect_role_id on public.profiles;
create trigger profiles_protect_role_id
  before update on public.profiles
  for each row execute function public.protect_profile_role_id();
grant execute on function public.protect_profile_role_id() to authenticated;
