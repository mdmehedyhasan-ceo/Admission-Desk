-- P6 — Employee documents & biometric (proposal only — DO NOT run
-- against the live database until the coordinator approves it).
--
-- Records/UI layer only. No live biometric hardware sync exists: device
-- sync (e.g. ZKTeco push/pull) is a separate hardware decision, so every
-- row in these tables is a manual entry made in the app.
--
-- Conventions mirror supabase/schema.sql and
-- 20261226-employees-directory.sql: `create table if not exists`, RLS
-- enabled, grants open the tables to `authenticated` and the RLS policies
-- do the actual restricting. All tables use `public.is_super_admin()`
-- (defined in schema.sql) for writes.
--
-- NOTE: employee_documents / biometric_logs / biometric_mappings /
-- biometric_commands store the employee as denormalised text
-- (employee_name + employee_code) with NO foreign key to
-- public.employees, so this migration is safe to run in any order
-- relative to 20261226-employees-directory.sql.

-- ---------------------------------------------------------------------------
-- 1. Employee documents (file metadata only — no Storage bucket is
--    connected; the file itself lives outside the CRM).
-- ---------------------------------------------------------------------------
create table if not exists public.employee_documents (
  id uuid primary key default gen_random_uuid(),
  employee_name text not null,
  employee_code text,
  document_type text not null,
  file_name text not null,
  file_path text,
  notes text not null default '',
  uploaded_by text not null default '',
  uploaded_by_id uuid references auth.users (id) on delete set null,
  uploaded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.employee_documents enable row level security;
drop trigger if exists employee_documents_set_updated_at on public.employee_documents;
create trigger employee_documents_set_updated_at
  before update on public.employee_documents
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. Biometric devices.
-- ---------------------------------------------------------------------------
create table if not exists public.biometric_devices (
  id uuid primary key default gen_random_uuid(),
  device_name text not null,
  serial_number text unique not null,
  device_ip text,
  status text not null default 'offline'
    check (status in ('online', 'offline')),
  last_online timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.biometric_devices enable row level security;
drop trigger if exists biometric_devices_set_updated_at on public.biometric_devices;
create trigger biometric_devices_set_updated_at
  before update on public.biometric_devices
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Biometric settings (single row, id = 'default'). Holds the
--    Duplicate Punch Guard: ignore repeat punches within N minutes.
-- ---------------------------------------------------------------------------
create table if not exists public.biometric_settings (
  id text primary key default 'default',
  duplicate_punch_guard boolean not null default true,
  guard_window_minutes integer not null default 10,
  updated_at timestamptz not null default now()
);
alter table public.biometric_settings enable row level security;
drop trigger if exists biometric_settings_set_updated_at on public.biometric_settings;
create trigger biometric_settings_set_updated_at
  before update on public.biometric_settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. Biometric attendance logs (manual punch records).
-- ---------------------------------------------------------------------------
create table if not exists public.biometric_logs (
  id uuid primary key default gen_random_uuid(),
  employee_name text not null,
  employee_code text,
  device_id uuid references public.biometric_devices (id) on delete set null,
  device_name text not null default '',
  status text not null check (status in ('clock-in', 'clock-out')),
  punched_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table public.biometric_logs enable row level security;

-- ---------------------------------------------------------------------------
-- 5. Employee <-> biometric user id mapping.
-- ---------------------------------------------------------------------------
create table if not exists public.biometric_mappings (
  id uuid primary key default gen_random_uuid(),
  employee_name text not null,
  employee_code text unique,
  biometric_user_id text not null default '',
  fingerprint_registered boolean not null default false,
  status text not null default 'not_configured'
    check (status in ('configured', 'not_configured')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.biometric_mappings enable row level security;
drop trigger if exists biometric_mappings_set_updated_at on public.biometric_mappings;
create trigger biometric_mappings_set_updated_at
  before update on public.biometric_mappings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 6. Biometric commands (queued for devices; nothing is sent until a
--    device sync is connected).
-- ---------------------------------------------------------------------------
create table if not exists public.biometric_commands (
  id uuid primary key default gen_random_uuid(),
  employee_name text not null,
  employee_code text,
  device_id uuid references public.biometric_devices (id) on delete set null,
  device_name text not null default '',
  command_type text not null
    check (command_type in ('QUERYUSER', 'DELETEUSER', 'CREATEUSER', 'CLEARUSER', 'REBOOT')),
  status text not null default 'pending'
    check (status in ('pending', 'sent', 'executed', 'failed')),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  executed_at timestamptz,
  failed_at timestamptz
);
alter table public.biometric_commands enable row level security;

-- ---------------------------------------------------------------------------
-- 7. Grants (mirror the grants style at the end of schema.sql: the grant
--    opens the table to authenticated; the RLS policies below do the
--    actual restricting).
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on public.employee_documents to authenticated;
grant select, insert, update, delete on public.biometric_devices to authenticated;
grant select, insert, update, delete on public.biometric_settings to authenticated;
grant select, insert, update, delete on public.biometric_logs to authenticated;
grant select, insert, update, delete on public.biometric_mappings to authenticated;
grant select, insert, update, delete on public.biometric_commands to authenticated;

-- ---------------------------------------------------------------------------
-- 8. RLS: every authenticated user may read; only the Super Admin may
--    insert, update or delete rows.
-- ---------------------------------------------------------------------------
create policy "employee_documents: anyone logged in can read"
  on public.employee_documents for select to authenticated using (true);
create policy "employee_documents: super admin writes"
  on public.employee_documents for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

create policy "biometric_devices: anyone logged in can read"
  on public.biometric_devices for select to authenticated using (true);
create policy "biometric_devices: super admin writes"
  on public.biometric_devices for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

create policy "biometric_settings: anyone logged in can read"
  on public.biometric_settings for select to authenticated using (true);
create policy "biometric_settings: super admin writes"
  on public.biometric_settings for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

create policy "biometric_logs: anyone logged in can read"
  on public.biometric_logs for select to authenticated using (true);
create policy "biometric_logs: super admin writes"
  on public.biometric_logs for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

create policy "biometric_mappings: anyone logged in can read"
  on public.biometric_mappings for select to authenticated using (true);
create policy "biometric_mappings: super admin writes"
  on public.biometric_mappings for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

create policy "biometric_commands: anyone logged in can read"
  on public.biometric_commands for select to authenticated using (true);
create policy "biometric_commands: super admin writes"
  on public.biometric_commands for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
