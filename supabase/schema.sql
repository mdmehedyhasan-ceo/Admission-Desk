-- ============================================================================
-- Admission Desk (Sonargaon University admission CRM) — Supabase schema
-- Full DataBrandix parity: admission + HR + work + assets + messages +
-- policy center + recruit + reports + settings.
-- Run this FIRST in the Supabase SQL editor, then supabase/seed.sql.
-- Tables + Row Level Security + SECURITY DEFINER functions.
--
-- Roles: super_admin / coordinator / officer / viewer.
-- First registrant becomes Super Admin (auto-approved). Others need
-- approval before they can log in. Only Super Admin changes roles.
-- Officers see their own leads (+ unassigned); Coordinator / Super Admin
-- see everything. Viewers are read-only.
-- ============================================================================

create extension if not exists "pgcrypto";

-- NOTE: the role helpers (my_role, is_super_admin, is_coordinator, is_admin)
-- are defined AFTER the profiles table below. PostgreSQL validates the body
-- of a LANGUAGE sql function when it is created, so defining them before the
-- table exists fails with "relation public.profiles does not exist".
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profiles (one per auth user)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  mobile text not null unique,
  email text not null unique,
  role text not null default 'officer'
    check (role in ('super_admin', 'coordinator', 'officer', 'viewer')),
  approved boolean not null default false,
  designation text not null default 'Admission Officer',
  department text not null default 'SU Admission',
  dob date,
  two_factor_enabled boolean not null default false,
  recovery_code_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

-- ---------------------------------------------------------------------------
-- Helpers (SECURITY DEFINER: they bypass RLS, so no recursion)
-- ---------------------------------------------------------------------------
create or replace function public.my_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_super_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() = 'super_admin', false);
$$;

create or replace function public.is_coordinator()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() in ('super_admin', 'coordinator'), false);
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() in ('super_admin', 'coordinator'), false);
$$;

create policy "profiles: self or coordinator can read"
  on public.profiles for select to authenticated
  using (auth.uid() = id or public.is_coordinator());
create policy "profiles: self can insert own row"
  on public.profiles for insert to authenticated with check (auth.uid() = id);
create policy "profiles: self or coordinator can update"
  on public.profiles for update to authenticated
  using (auth.uid() = id or public.is_coordinator())
  with check (auth.uid() = id or public.is_coordinator());

-- Only Super Admin may change roles; only Super Admin / Coordinator may
-- change approval. Enforced by trigger (RLS cannot restrict columns).
create or replace function public.protect_profile_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.role is distinct from new.role and not public.is_super_admin() then
    raise exception 'Only Super Admin can change roles';
  end if;
  if old.approved is distinct from new.approved
     and not public.is_coordinator() then
    raise exception 'Only Super Admin or Coordinator can change approval';
  end if;
  if old.recovery_code_hash is distinct from new.recovery_code_hash
     and not public.is_super_admin() then
    raise exception 'Recovery code cannot be changed here';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_protect_fields on public.profiles;
create trigger profiles_protect_fields
  before update on public.profiles
  for each row execute function public.protect_profile_fields();
drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Public (non-personal) view of profiles — name + role only.
create or replace view public.profiles_public as
  select id, full_name, role, designation, department, approved, created_at
  from public.profiles;
grant select on public.profiles_public to authenticated;

-- ---------------------------------------------------------------------------
-- Admission: leads
-- ---------------------------------------------------------------------------
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  mobile text not null,
  mobile_digits text not null,
  email text not null default '',
  program text not null default '',
  program_level text not null default 'Undergrad',
  stage text not null default 'new_lead'
    check (stage in ('new_lead','in_contact','hot_call','visit_scheduled','visited','admitted','rejected_lost')),
  source text not null default 'web'
    check (source in ('web','facebook','referral','walk_in','phone')),
  campus text check (campus in ('mohakhali','panthapath','uttara')),
  temperature text not null default 'warm'
    check (temperature in ('hot','warm','cold')),
  owner_id uuid references auth.users (id) on delete set null,
  owner_name text not null default '',
  last_contact_at timestamptz,
  next_followup_at timestamptz,
  lost_reason text,
  re_enquiry_count integer not null default 0,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.leads enable row level security;
create index if not exists leads_mobile_digits_idx on public.leads (mobile_digits);
create index if not exists leads_stage_idx on public.leads (stage);
create index if not exists leads_owner_idx on public.leads (owner_id);

create policy "leads: owner, unassigned or coordinator can read"
  on public.leads for select to authenticated
  using (owner_id = auth.uid() or owner_id is null or public.is_coordinator());
create policy "leads: logged-in users can insert (own or unassigned)"
  on public.leads for insert to authenticated
  with check (owner_id = auth.uid() or owner_id is null or public.is_coordinator());
create policy "leads: owner or coordinator can update"
  on public.leads for update to authenticated
  using (owner_id = auth.uid() or public.is_coordinator())
  with check (owner_id = auth.uid() or public.is_coordinator());
create policy "leads: only coordinator deletes"
  on public.leads for delete to authenticated using (public.is_coordinator());
drop trigger if exists leads_set_updated_at on public.leads;
create trigger leads_set_updated_at
  before update on public.leads
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Admission: lead notes / call history
-- ---------------------------------------------------------------------------
create table if not exists public.lead_notes (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null,
  author_name text not null default '',
  kind text not null default 'note'
    check (kind in ('call','note','visit','followup','system')),
  body text not null default '',
  outcome text not null default '',
  created_at timestamptz not null default now()
);
alter table public.lead_notes enable row level security;
create policy "lead_notes: anyone logged in can read"
  on public.lead_notes for select to authenticated using (true);
create policy "lead_notes: logged-in users can insert"
  on public.lead_notes for insert to authenticated with check (true);

-- ---------------------------------------------------------------------------
-- Admission: visits
-- ---------------------------------------------------------------------------
create table if not exists public.visits (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  lead_name text not null default '',
  campus text not null default 'mohakhali'
    check (campus in ('mohakhali','panthapath','uttara')),
  scheduled_for timestamptz not null,
  status text not null default 'upcoming'
    check (status in ('upcoming','due','visited','admitted','no_show','rescheduled')),
  assigned_officer_id uuid references auth.users (id) on delete set null,
  assigned_officer_name text not null default '',
  followup_responsible text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.visits enable row level security;
create policy "visits: anyone logged in can read"
  on public.visits for select to authenticated using (true);
create policy "visits: logged-in users can insert"
  on public.visits for insert to authenticated with check (true);
create policy "visits: owner or coordinator can update"
  on public.visits for update to authenticated
  using (assigned_officer_id = auth.uid() or public.is_coordinator())
  with check (assigned_officer_id = auth.uid() or public.is_coordinator());
drop trigger if exists visits_set_updated_at on public.visits;
create trigger visits_set_updated_at
  before update on public.visits
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Admission: seat bookings
-- ---------------------------------------------------------------------------
create table if not exists public.seat_bookings (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads (id) on delete set null,
  lead_name text not null default '',
  program text not null default '',
  target_amount integer not null default 12500,
  paid_amount integer not null default 0,
  status text not null default 'waiting'
    check (status in ('waiting','ready','completed','cancelled')),
  policy text not null default 'Main',
  booked_by text not null default '',
  booked_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.seat_bookings enable row level security;
create policy "seat_bookings: anyone logged in can read"
  on public.seat_bookings for select to authenticated using (true);
create policy "seat_bookings: logged-in users can insert"
  on public.seat_bookings for insert to authenticated with check (true);
create policy "seat_bookings: coordinator can update"
  on public.seat_bookings for update to authenticated
  using (public.is_coordinator()) with check (public.is_coordinator());
drop trigger if exists seat_bookings_set_updated_at on public.seat_bookings;
create trigger seat_bookings_set_updated_at
  before update on public.seat_bookings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Admission: admitted students
-- ---------------------------------------------------------------------------
create table if not exists public.admissions (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads (id) on delete set null,
  student_name text not null,
  su_id text not null default '',
  program text not null default '',
  fee integer not null default 12500,
  type text not null default 'fresh' check (type in ('fresh','referral')),
  referred_by text not null default '',
  admitted_on date not null default current_date,
  followup_by text not null default '',
  created_at timestamptz not null default now()
);
alter table public.admissions enable row level security;
create policy "admissions: anyone logged in can read"
  on public.admissions for select to authenticated using (true);
create policy "admissions: logged-in users can insert"
  on public.admissions for insert to authenticated with check (true);

-- ---------------------------------------------------------------------------
-- Admission: handovers
-- ---------------------------------------------------------------------------
create table if not exists public.handovers (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  lead_name text not null default '',
  program text not null default '',
  from_officer text not null default '',
  to_officer_id uuid references auth.users (id) on delete set null,
  to_officer_name text not null default '',
  status text not null default 'to_call' check (status in ('to_call','done')),
  handed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table public.handovers enable row level security;
create policy "handovers: anyone logged in can read"
  on public.handovers for select to authenticated using (true);
create policy "handovers: logged-in users can insert"
  on public.handovers for insert to authenticated with check (true);
create policy "handovers: receiver or coordinator can update"
  on public.handovers for update to authenticated
  using (to_officer_id = auth.uid() or public.is_coordinator())
  with check (to_officer_id = auth.uid() or public.is_coordinator());

-- ---------------------------------------------------------------------------
-- Admission: referrers
-- ---------------------------------------------------------------------------
create table if not exists public.referrers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null default '',
  type text not null default 'running_student'
    check (type in ('running_student','ex_student','staff')),
  su_id text not null default '',
  added_by text not null default '',
  status text not null default 'active' check (status in ('active','inactive')),
  created_at timestamptz not null default now()
);
alter table public.referrers enable row level security;
create policy "referrers: anyone logged in can read"
  on public.referrers for select to authenticated using (true);
create policy "referrers: logged-in users can insert"
  on public.referrers for insert to authenticated with check (true);
create policy "referrers: coordinator can update"
  on public.referrers for update to authenticated
  using (public.is_coordinator()) with check (public.is_coordinator());

-- ---------------------------------------------------------------------------
-- HR: leaves
-- ---------------------------------------------------------------------------
create table if not exists public.leaves (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  user_name text not null default '',
  leave_type text not null default 'sick'
    check (leave_type in ('sick','casual','paid','unpaid','marriage','maternity')),
  start_date date not null,
  end_date date not null,
  days integer not null default 1,
  reason text not null default '',
  status text not null default 'pending'
    check (status in ('pending','approved','rejected')),
  is_preapproved boolean not null default false,
  decided_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.leaves enable row level security;
create policy "leaves: own or coordinator can read"
  on public.leaves for select to authenticated
  using (user_id = auth.uid() or public.is_coordinator());
create policy "leaves: logged-in users can apply"
  on public.leaves for insert to authenticated with check (user_id = auth.uid());
create policy "leaves: coordinator decides"
  on public.leaves for update to authenticated
  using (public.is_coordinator()) with check (public.is_coordinator());
drop trigger if exists leaves_set_updated_at on public.leaves;
create trigger leaves_set_updated_at
  before update on public.leaves
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- HR: shift roster
-- ---------------------------------------------------------------------------
create table if not exists public.shifts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  user_name text not null default '',
  shift_date date not null,
  shift_type text not null default 'Admission Regular',
  start_time time,
  end_time time,
  created_at timestamptz not null default now()
);
alter table public.shifts enable row level security;
create policy "shifts: anyone logged in can read"
  on public.shifts for select to authenticated using (true);
create policy "shifts: coordinator writes"
  on public.shifts for all to authenticated
  using (public.is_coordinator()) with check (public.is_coordinator());

-- ---------------------------------------------------------------------------
-- HR: attendance
-- ---------------------------------------------------------------------------
create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  user_name text not null default '',
  att_date date not null,
  status text not null default 'present'
    check (status in ('present','late','absent','day_off','holiday','on_leave','half_day','wfh')),
  hours_clocked numeric,
  late_minutes integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.attendance enable row level security;
create policy "attendance: own or coordinator can read"
  on public.attendance for select to authenticated
  using (user_id = auth.uid() or public.is_coordinator());
create policy "attendance: coordinator writes"
  on public.attendance for all to authenticated
  using (public.is_coordinator()) with check (public.is_coordinator());

-- ---------------------------------------------------------------------------
-- HR: holidays
-- ---------------------------------------------------------------------------
create table if not exists public.holidays (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  holiday_date date not null,
  created_at timestamptz not null default now()
);
alter table public.holidays enable row level security;
create policy "holidays: anyone logged in can read"
  on public.holidays for select to authenticated using (true);
create policy "holidays: coordinator writes"
  on public.holidays for all to authenticated
  using (public.is_coordinator()) with check (public.is_coordinator());

-- ---------------------------------------------------------------------------
-- HR: appreciations
-- ---------------------------------------------------------------------------
create table if not exists public.appreciations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  user_name text not null default '',
  kind text not null default '',
  message text not null default '',
  given_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table public.appreciations enable row level security;
create policy "appreciations: anyone logged in can read"
  on public.appreciations for select to authenticated using (true);
create policy "appreciations: coordinator writes"
  on public.appreciations for all to authenticated
  using (public.is_coordinator()) with check (public.is_coordinator());

-- ---------------------------------------------------------------------------
-- HR: applications (e.g. late waiver)
-- ---------------------------------------------------------------------------
create table if not exists public.hr_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  user_name text not null default '',
  kind text not null default 'late_waiver',
  details text not null default '',
  sent_to text not null default '',
  status text not null default 'pending'
    check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.hr_applications enable row level security;
create policy "hr_applications: own or coordinator can read"
  on public.hr_applications for select to authenticated
  using (user_id = auth.uid() or public.is_coordinator());
create policy "hr_applications: logged-in users can apply"
  on public.hr_applications for insert to authenticated with check (user_id = auth.uid());
create policy "hr_applications: coordinator decides"
  on public.hr_applications for update to authenticated
  using (public.is_coordinator()) with check (public.is_coordinator());
drop trigger if exists hr_applications_set_updated_at on public.hr_applications;
create trigger hr_applications_set_updated_at
  before update on public.hr_applications
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Work: projects
-- ---------------------------------------------------------------------------
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  department text not null default 'SU Admission',
  category text not null default '',
  status text not null default 'in_progress',
  priority text not null default 'medium',
  progress integer not null default 0,
  deadline date,
  created_at timestamptz not null default now()
);
alter table public.projects enable row level security;
create policy "projects: anyone logged in can read"
  on public.projects for select to authenticated using (true);
create policy "projects: coordinator writes"
  on public.projects for all to authenticated
  using (public.is_coordinator()) with check (public.is_coordinator());

-- ---------------------------------------------------------------------------
-- Work: tasks
-- ---------------------------------------------------------------------------
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  project_id uuid references public.projects (id) on delete set null,
  project_name text not null default '',
  assigned_to uuid references auth.users (id) on delete set null,
  assigned_to_name text not null default '',
  assigned_by text not null default '',
  status text not null default 'todo'
    check (status in ('todo','in_progress','review','completed')),
  priority text not null default 'medium',
  due_date date,
  estimated_hours numeric,
  hours_logged numeric not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.tasks enable row level security;
create policy "tasks: anyone logged in can read"
  on public.tasks for select to authenticated using (true);
create policy "tasks: logged-in users can insert"
  on public.tasks for insert to authenticated with check (true);
create policy "tasks: assignee or coordinator can update"
  on public.tasks for update to authenticated
  using (assigned_to = auth.uid() or public.is_coordinator())
  with check (assigned_to = auth.uid() or public.is_coordinator());
drop trigger if exists tasks_set_updated_at on public.tasks;
create trigger tasks_set_updated_at
  before update on public.tasks
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Work: time logs
-- ---------------------------------------------------------------------------
create table if not exists public.timelogs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  user_name text not null default '',
  task_id uuid references public.tasks (id) on delete set null,
  task_title text not null default '',
  project_name text not null default '',
  start_at timestamptz not null,
  end_at timestamptz,
  hours numeric,
  created_at timestamptz not null default now()
);
alter table public.timelogs enable row level security;
create policy "timelogs: own or coordinator can read"
  on public.timelogs for select to authenticated
  using (user_id = auth.uid() or public.is_coordinator());
create policy "timelogs: logged-in users can insert own"
  on public.timelogs for insert to authenticated with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Work: tickets
-- ---------------------------------------------------------------------------
create table if not exists public.tickets (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  status text not null default 'open'
    check (status in ('open','pending','resolved','closed')),
  priority text not null default 'medium',
  channel text not null default '',
  type text not null default '',
  assigned_to text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.tickets enable row level security;
create policy "tickets: anyone logged in can read"
  on public.tickets for select to authenticated using (true);
create policy "tickets: logged-in users can insert"
  on public.tickets for insert to authenticated with check (true);
create policy "tickets: coordinator can update"
  on public.tickets for update to authenticated
  using (public.is_coordinator()) with check (public.is_coordinator());
drop trigger if exists tickets_set_updated_at on public.tickets;
create trigger tickets_set_updated_at
  before update on public.tickets
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Work: events
-- ---------------------------------------------------------------------------
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  event_date date not null,
  start_time time,
  end_time time,
  location text not null default '',
  status text not null default 'upcoming',
  created_at timestamptz not null default now()
);
alter table public.events enable row level security;
create policy "events: anyone logged in can read"
  on public.events for select to authenticated using (true);
create policy "events: coordinator writes"
  on public.events for all to authenticated
  using (public.is_coordinator()) with check (public.is_coordinator());

-- ---------------------------------------------------------------------------
-- Work: notice board
-- ---------------------------------------------------------------------------
create table if not exists public.notices (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null default '',
  category text not null default 'General',
  is_urgent boolean not null default false,
  published_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table public.notices enable row level security;
create policy "notices: anyone logged in can read"
  on public.notices for select to authenticated using (true);
create policy "notices: coordinator writes"
  on public.notices for all to authenticated
  using (public.is_coordinator()) with check (public.is_coordinator());

-- ---------------------------------------------------------------------------
-- Work: knowledge base
-- ---------------------------------------------------------------------------
create table if not exists public.kb_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);
alter table public.kb_categories enable row level security;
create policy "kb_categories: anyone logged in can read"
  on public.kb_categories for select to authenticated using (true);
create policy "kb_categories: coordinator writes"
  on public.kb_categories for all to authenticated
  using (public.is_coordinator()) with check (public.is_coordinator());

create table if not exists public.kb_articles (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.kb_categories (id) on delete cascade,
  category_name text not null default '',
  title text not null,
  body text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.kb_articles enable row level security;
create policy "kb_articles: anyone logged in can read"
  on public.kb_articles for select to authenticated using (true);
create policy "kb_articles: coordinator writes"
  on public.kb_articles for all to authenticated
  using (public.is_coordinator()) with check (public.is_coordinator());
drop trigger if exists kb_articles_set_updated_at on public.kb_articles;
create trigger kb_articles_set_updated_at
  before update on public.kb_articles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Assets
-- ---------------------------------------------------------------------------
create table if not exists public.assets (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  asset_type text not null default 'Other',
  serial text not null default '',
  status text not null default 'available'
    check (status in ('lent','returned','available')),
  given_to text not null default '',
  given_at timestamptz,
  return_date timestamptz,
  created_at timestamptz not null default now()
);
alter table public.assets enable row level security;
create policy "assets: anyone logged in can read"
  on public.assets for select to authenticated using (true);
create policy "assets: coordinator writes"
  on public.assets for all to authenticated
  using (public.is_coordinator()) with check (public.is_coordinator());

-- ---------------------------------------------------------------------------
-- Messages
-- ---------------------------------------------------------------------------
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'private' check (kind in ('private','group','channel')),
  name text not null,
  last_message text not null default '',
  last_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.conversations enable row level security;
create policy "conversations: anyone logged in can read"
  on public.conversations for select to authenticated using (true);
create policy "conversations: logged-in users can insert"
  on public.conversations for insert to authenticated with check (true);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid references auth.users (id) on delete set null,
  sender_name text not null default '',
  body text not null,
  created_at timestamptz not null default now()
);
alter table public.messages enable row level security;
create policy "messages: anyone logged in can read"
  on public.messages for select to authenticated using (true);
create policy "messages: logged-in users can insert"
  on public.messages for insert to authenticated with check (true);

-- ---------------------------------------------------------------------------
-- Policy center
-- ---------------------------------------------------------------------------
create table if not exists public.policies (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null default '',
  departments text not null default 'All',
  published_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table public.policies enable row level security;
create policy "policies: anyone logged in can read"
  on public.policies for select to authenticated using (true);
create policy "policies: coordinator writes"
  on public.policies for all to authenticated
  using (public.is_coordinator()) with check (public.is_coordinator());

-- ---------------------------------------------------------------------------
-- Recruit: jobs + Zoom meetings
-- ---------------------------------------------------------------------------
create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  department text not null default '',
  job_type text not null default 'Full time',
  location text not null default 'Dhaka',
  experience text not null default '',
  salary_note text not null default '',
  status text not null default 'open' check (status in ('open','closed')),
  created_at timestamptz not null default now()
);
alter table public.jobs enable row level security;
create policy "jobs: anyone logged in can read"
  on public.jobs for select to authenticated using (true);
create policy "jobs: coordinator writes"
  on public.jobs for all to authenticated
  using (public.is_coordinator()) with check (public.is_coordinator());

create table if not exists public.zoom_meetings (
  id uuid primary key default gen_random_uuid(),
  meeting_id text not null default '',
  title text not null,
  host text not null default '',
  start_at timestamptz not null,
  end_at timestamptz,
  status text not null default 'upcoming',
  attendees integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.zoom_meetings enable row level security;
create policy "zoom_meetings: anyone logged in can read"
  on public.zoom_meetings for select to authenticated using (true);
create policy "zoom_meetings: coordinator writes"
  on public.zoom_meetings for all to authenticated
  using (public.is_coordinator()) with check (public.is_coordinator());

-- ---------------------------------------------------------------------------
-- Bot protection: human challenges + login locks (no client access)
-- ---------------------------------------------------------------------------
create table if not exists public.human_challenges (
  id uuid primary key default gen_random_uuid(),
  question text not null,
  answer integer not null,
  used boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.human_challenges enable row level security;
-- No policies: only the RPCs below touch this table.

create table if not exists public.login_attempts (
  identifier text primary key,
  attempts integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.login_attempts enable row level security;
-- No policies: only the RPCs below touch this table.

create or replace function public.create_human_challenge()
returns table (challenge_id uuid, question text)
language plpgsql security definer set search_path = public as $$
declare
  a int := 2 + floor(random() * 18)::int;
  b int := 2 + floor(random() * 18)::int;
  q text;
  ans int;
  cid uuid;
begin
  if random() < 0.5 then
    q := a || ' + ' || b || ' = ?';
    ans := a + b;
  else
    if b > a then a := a + b; end if;
    q := a || ' - ' || b || ' = ?';
    ans := a - b;
  end if;
  insert into public.human_challenges (question, answer)
  values (q, ans) returning id into cid;
  return query select cid, q;
end;
$$;

create or replace function public.verify_human_challenge(p_id uuid, p_answer integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare ok boolean := false;
begin
  update public.human_challenges set used = true
  where id = p_id and used = false and created_at > now() - interval '10 minutes'
    and answer = p_answer
  returning true into ok;
  return coalesce(ok, false);
end;
$$;

create or replace function public.check_login_lock(p_identifier text)
returns timestamptz language sql security definer set search_path = public as $$
  select locked_until from public.login_attempts
  where identifier = lower(p_identifier) and locked_until > now();
$$;

create or replace function public.record_failed_login(p_identifier text)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare
  att int;
  lock timestamptz;
begin
  insert into public.login_attempts (identifier, attempts)
  values (lower(p_identifier), 1)
  on conflict (identifier) do update
    set attempts = public.login_attempts.attempts + 1, updated_at = now()
  returning attempts into att;
  if att >= 5 then
    lock := now() + interval '15 minutes';
    update public.login_attempts
    set attempts = 0, locked_until = lock, updated_at = now()
    where identifier = lower(p_identifier);
  end if;
  return lock;
end;
$$;

create or replace function public.reset_login_attempts(p_identifier text)
returns void language sql security definer set search_path = public as $$
  delete from public.login_attempts where identifier = lower(p_identifier);
$$;

-- ---------------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null,
  title text not null,
  body text not null default '',
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.notifications enable row level security;
create policy "notifications: recipient reads own"
  on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy "notifications: recipient marks own read"
  on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.notify_role(p_role text, p_type text, p_title text, p_body text)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (user_id, type, title, body)
  select id, p_type, p_title, p_body from public.profiles where role = p_role;
end;
$$;

-- ---------------------------------------------------------------------------
-- Auth helpers
-- ---------------------------------------------------------------------------
create or replace function public.email_for_mobile(p_mobile text)
returns text language sql security definer set search_path = public as $$
  select email from public.profiles where mobile = p_mobile limit 1;
$$;

-- Registration profile creation. The FIRST profile ever becomes Super Admin
-- (auto-approved) and gets a one-time recovery code (returned once, plain).
create or replace function public.register_profile(
  p_full_name text, p_mobile text, p_email text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  is_first boolean;
  new_role text := 'officer';
  new_approved boolean := false;
  recovery text := null;
  code_hash text := null;
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if exists (select 1 from public.profiles where id = uid) then
    raise exception 'Profile already exists';
  end if;

  select not exists (select 1 from public.profiles) into is_first;
  if is_first then
    new_role := 'super_admin';
    new_approved := true;
    recovery := upper(substr(md5(gen_random_bytes(8)::text), 1, 4)) || '-' ||
                upper(substr(md5(gen_random_bytes(8)::text), 1, 4)) || '-' ||
                upper(substr(md5(gen_random_bytes(8)::text), 1, 4));
    code_hash := crypt(recovery, gen_salt('bf'));
  end if;

  insert into public.profiles (id, full_name, mobile, email, role, approved, recovery_code_hash)
  values (uid, p_full_name, p_mobile, p_email, new_role, new_approved, code_hash);

  if not is_first then
    perform public.notify_role('super_admin', 'registration',
      'নতুন রেজিস্ট্রেশন — অনুমোদনের অপেক্ষায়',
      p_full_name || ' রেজিস্টার করেছেন। অনুমোদন দিলে তবেই লগইন হবে।');
    perform public.notify_role('coordinator', 'registration',
      'নতুন রেজিস্ট্রেশন — অনুমোদনের অপেক্ষায়',
      p_full_name || ' রেজিস্টার করেছেন। অনুমোদন দিলে তবেই লগইন হবে।');
  end if;

  return jsonb_build_object(
    'role', new_role, 'approved', new_approved, 'recovery_code', recovery);
end;
$$;

-- ---------------------------------------------------------------------------
-- Dashboard + Desk aggregates (SECURITY DEFINER: totals only, no personal
-- data; RLS on the raw tables would hide other officers' rows)
-- ---------------------------------------------------------------------------
create or replace function public.dashboard_stats()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  total_leads int := 0; new_month int := 0; overdue int := 0; hot int := 0;
  visits_sched int := 0; adm_month int := 0; seats_active int := 0; lost_total int := 0;
  month_start date := date_trunc('month', current_date)::date;
begin
  select count(*) into total_leads from public.leads;
  select count(*) into new_month from public.leads
  where created_at >= month_start;
  select count(*) into overdue from public.leads
  where next_followup_at is not null
    and next_followup_at < current_date
    and stage not in ('admitted', 'rejected_lost');
  select count(*) into hot from public.leads
  where temperature = 'hot' and stage not in ('admitted', 'rejected_lost');
  select count(*) into visits_sched from public.visits
  where status in ('upcoming', 'due');
  select count(*) into adm_month from public.admissions
  where admitted_on >= month_start;
  select count(*) into seats_active from public.seat_bookings
  where status in ('waiting', 'ready');
  select count(*) into lost_total from public.leads
  where stage = 'rejected_lost';

  return jsonb_build_object(
    'total_leads', total_leads,
    'new_leads_month', new_month,
    'overdue_followups', overdue,
    'hot_leads', hot,
    'visits_scheduled', visits_sched,
    'admissions_month', adm_month,
    'seat_bookings_active', seats_active,
    'lost_leads_total', lost_total
  );
end;
$$;

create or replace function public.desk_stats(p_user uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  today_f int := 0; overdue_f int := 0; hot int := 0;
  m_contacts int := 0; m_conversations int := 0; m_adm int := 0;
  pend_calls int := 0; pend_visits int := 0;
  month_start date := date_trunc('month', current_date)::date;
begin
  select count(*) into today_f from public.leads
  where owner_id = p_user
    and next_followup_at is not null
    and next_followup_at::date = current_date
    and stage not in ('admitted', 'rejected_lost');
  select count(*) into overdue_f from public.leads
  where owner_id = p_user
    and next_followup_at is not null
    and next_followup_at < current_date
    and stage not in ('admitted', 'rejected_lost');
  select count(*) into hot from public.leads
  where owner_id = p_user
    and temperature = 'hot'
    and stage not in ('admitted', 'rejected_lost');
  select count(*) into m_contacts from public.lead_notes
  where author_id = p_user and kind = 'call' and created_at >= month_start;
  select count(*) into m_conversations from public.lead_notes
  where author_id = p_user and kind = 'call' and outcome = 'connected'
    and created_at >= month_start;
  select count(*) into m_adm from public.admissions
  where followup_by = (select full_name from public.profiles where id = p_user)
    and admitted_on >= month_start;
  pend_calls := overdue_f + today_f;
  select count(*) into pend_visits from public.visits
  where assigned_officer_id = p_user and status in ('upcoming', 'due');

  return jsonb_build_object(
    'today_followups', today_f,
    'overdue_followups', overdue_f,
    'hot_leads', hot,
    'month_contacts', m_contacts,
    'month_conversations', m_conversations,
    'month_admissions', m_adm,
    'month_target', 64,
    'pending_calls', pend_calls,
    'pending_visits', pend_visits
  );
end;
$$;

create or replace function public.leaderboard(p_month date default null)
returns table (officer_id uuid, officer_name text, admissions bigint, contacts bigint, visits bigint)
language plpgsql security definer set search_path = public as $$
declare
  month_start date := coalesce(p_month, date_trunc('month', current_date)::date);
  month_end date := (month_start + interval '1 month')::date;
begin
  return query
  select
    p.id as officer_id,
    p.full_name as officer_name,
    coalesce((select count(*) from public.admissions a
              where a.followup_by = p.full_name
                and a.admitted_on >= month_start and a.admitted_on < month_end), 0) as admissions,
    coalesce((select count(*) from public.lead_notes n
              where n.author_id = p.id and n.kind = 'call'
                and n.created_at >= month_start and n.created_at < month_end), 0) as contacts,
    coalesce((select count(*) from public.visits v
              where v.assigned_officer_id = p.id and v.status = 'visited'
                and v.scheduled_for >= month_start and v.scheduled_for < month_end), 0) as visits
  from public.profiles p
  where p.role in ('officer', 'coordinator', 'super_admin')
  order by admissions desc, contacts desc
  limit 24;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
-- Table-level privileges for the authenticated role. WITHOUT these, every
-- PostgREST read/write fails with 42501 "permission denied for table"
-- BEFORE Row Level Security is evaluated — so the login profile lookup (and
-- every other data read) returns nothing even though the RLS policies allow
-- it. RLS policies still enforce row-level access; the grants only open the
-- table-level door. (Root cause of the Dec 23–25 "profile not found" login
-- failure; fixed live in the DB on 2026-12-25.)
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;

grant execute on function public.create_human_challenge() to anon, authenticated;
grant execute on function public.verify_human_challenge(uuid, integer) to anon, authenticated;
grant execute on function public.check_login_lock(text) to anon, authenticated;
grant execute on function public.record_failed_login(text) to anon, authenticated;
grant execute on function public.reset_login_attempts(text) to anon, authenticated;
grant execute on function public.email_for_mobile(text) to anon, authenticated;
grant execute on function public.register_profile(text, text, text) to authenticated;
grant execute on function public.dashboard_stats() to authenticated;
grant execute on function public.desk_stats(uuid) to authenticated;
grant execute on function public.leaderboard(date) to authenticated;
grant execute on function public.notify_role(text, text, text, text) to authenticated;
