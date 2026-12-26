-- Employees directory.
--
-- RUN LIVE on 2026-12-26 (16:33–16:39) via the Supabase SQL Editor and
-- verified: 14 rows (employee codes 00001–00014). The header below that
-- once said "proposal only" is outdated — do NOT run this file again
-- against the live database (the seed uses ON CONFLICT DO NOTHING, so a
-- re-run would be harmless, but it is unnecessary).
--
-- This is a DIRECTORY, not logins. It exists because public.profiles.id
-- is `uuid primary key references auth.users (id)` and profiles.mobile
-- is NOT NULL unique — so a profile row CANNOT be created for a person
-- who has no auth account. The 13 new people in the seed below have NO
-- auth accounts, NO passwords and NO phone numbers in this file.
--
-- Each of them must register themselves through the app's Register
-- page; the Super Admin then approves them, which creates their
-- public.profiles row. Only after that can their employees.profile_id
-- be linked (set it from the app or with a one-off UPDATE matching on
-- email). The only row linked here is BOSS's (00001), whose profile
-- already exists (mehedy.su@gmail.com).
--
-- Ali Hasan Titu is NOT an employee row — he appears only as a
-- reporting-manager name (reporting_to) for two officers.

-- ---------------------------------------------------------------------------
-- 1. Employees table.
-- ---------------------------------------------------------------------------
create table if not exists public.employees (
  id uuid primary key default gen_random_uuid(),
  employee_code text unique not null,
  full_name text not null,
  email text unique not null,
  designation text not null,
  department text not null default 'SU Admission',
  reporting_to text,
  databrandix_id text,
  status text not null default 'Active'
    check (status in ('Active', 'Inactive')),
  profile_id uuid null references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.employees enable row level security;
drop trigger if exists employees_set_updated_at on public.employees;
create trigger employees_set_updated_at
  before update on public.employees
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. profiles.employee_code — a nullable pointer back to the directory.
--    No unique constraint here: the employees table owns uniqueness.
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists employee_code text;

-- ---------------------------------------------------------------------------
-- 3. Grants (mirror the grants style at the end of schema.sql and in
--    20261226-roles-access.sql: the grant opens the table to
--    authenticated; the RLS policies below do the actual restricting).
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on public.employees to authenticated;

-- ---------------------------------------------------------------------------
-- 4. RLS: every authenticated user may read the directory; only the
--    Super Admin may insert, update or delete rows.
-- ---------------------------------------------------------------------------
create policy "employees: anyone authenticated can read"
  on public.employees for select to authenticated
  using (true);
create policy "employees: only super admin can insert"
  on public.employees for insert to authenticated
  with check (public.is_super_admin());
create policy "employees: only super admin can update"
  on public.employees for update to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());
create policy "employees: only super admin can delete"
  on public.employees for delete to authenticated
  using (public.is_super_admin());

-- ---------------------------------------------------------------------------
-- 5. Seed the 14-person directory (re-runnable via ON CONFLICT (email)
--    DO NOTHING). department 'SU Admission', status 'Active' for all.
--    profile_id is NULL for everyone except BOSS (00001), whose profile
--    is resolved at run time from his existing profiles row — no
--    duplicate profile is created.
-- ---------------------------------------------------------------------------
insert into public.employees
  (employee_code, full_name, email, designation, department, reporting_to, databrandix_id, status, profile_id)
values
  ('00001', 'Md. Mehedy Hasan', 'mehedy.su@gmail.com', 'Owner', 'SU Admission', null, null, 'Active',
   (select id from public.profiles where email = 'mehedy.su@gmail.com')),
  ('00002', 'Musfika Najnin Momota', 'suadm.data46@gmail.com', 'Admission Officer', 'SU Admission', 'Md. Mehedy Hasan', 'DBX72585', 'Active', null),
  ('00003', 'Abdus Salam', 'suadm.data55@gmail.com', 'Admission Officer', 'SU Admission', 'Md. Mehedy Hasan', 'DBX72582', 'Active', null),
  ('00004', 'Farin Barkat Maliha', 'suadm.data20@gmail.com', 'Admission Officer', 'SU Admission', 'Md. Mehedy Hasan', 'DBX72578', 'Active', null),
  ('00005', 'Modira Hossain Bristy', 'suadm.data44@gmail.com', 'Admission Officer', 'SU Admission', 'Md. Mehedy Hasan', 'DBX72576', 'Active', null),
  ('00006', 'Redwan Ahmed', 'niet.databrandix06@gmail.com', 'Admission Officer', 'SU Admission', 'Md. Mehedy Hasan', 'DBX72566', 'Active', null),
  ('00007', 'Md. Ashraful Islam', 'databrandix666@gmail.com', 'Admission Officer', 'SU Admission', 'Ali Hasan Titu', 'DBX72551', 'Active', null),
  ('00008', 'Mr Tanvir Hasan', 'suadm.data32@gmail.com', 'Admission Officer', 'SU Admission', 'Md. Mehedy Hasan', 'DBX72546', 'Active', null),
  ('00009', 'Md. Majibur Rahman', 'suadm.data28@gmail.com', 'Admission Officer', 'SU Admission', 'Md. Mehedy Hasan', 'DBX72540', 'Active', null),
  ('00010', 'Sanjana Sadia', 'suadm.data09@gmail.com', 'Admission Officer', 'SU Admission', 'Md. Mehedy Hasan', 'DBX72536', 'Active', null),
  ('00011', 'Mr Tawhidur Rahman', 'suadm.data27@gmail.com', 'Admission Officer', 'SU Admission', 'Md. Mehedy Hasan', 'DBX72583', 'Active', null),
  ('00012', 'Mahmud Hasan', 'ah.titu7@gmail.com', 'Admission Officer', 'SU Admission', 'Ali Hasan Titu', '42', 'Active', null),
  ('00013', 'Md. Mashiur Rahman Prodhan', 'Niet65087@gmail.com', 'Admission Officer', 'SU Admission', 'Md. Mehedy Hasan', 'DBX72525', 'Active', null),
  ('00014', 'Md. Azizul Haque', 'suadm.data13@gmail.com', 'Admission Officer', 'SU Admission', 'Md. Mehedy Hasan', 'DBX72531', 'Active', null)
on conflict (email) do nothing;

-- Link BOSS's row to his profile if the seed ran before his profile
-- existed (or if a re-run skipped the INSERT via ON CONFLICT while
-- profile_id was still null). No-op once linked.
update public.employees
  set profile_id = (select id from public.profiles where email = 'mehedy.su@gmail.com')
  where email = 'mehedy.su@gmail.com' and profile_id is null;

-- Back-pointer from BOSS's profile to his directory code.
update public.profiles
  set employee_code = '00001'
  where email = 'mehedy.su@gmail.com';
