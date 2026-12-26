-- Work extras & performance & recruit (Package P7) — proposal only.
-- DO NOT run against the live database until the coordinator approves it.
-- Adds the tables behind Work Logs / Work Report / Task Comments,
-- Performance Dashboard / Objectives / OKR Score / 1:1 Meetings and
-- Recruit Dashboard / Recruit Candidates.
--
-- Work Logs and Work Report read the EXISTING timelogs / tasks tables
-- (see supabase/schema.sql) — no new table is needed for those two.
-- Recruit Dashboard reads the EXISTING jobs table plus recruit_candidates.
-- The jobs table already exists in schema.sql and is NOT recreated here.
--
-- Access: every logged-in user can SELECT; only Super Admin can write,
-- enforced by RLS via public.is_super_admin() (defined in schema.sql).
-- Grants mirror the style at the end of schema.sql.

-- ---------------------------------------------------------------------------
-- 1. Task comments — comments on a task (linked to the existing tasks table)
-- ---------------------------------------------------------------------------
create table if not exists public.task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null,
  author_name text not null default '',
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.task_comments enable row level security;
drop trigger if exists task_comments_set_updated_at on public.task_comments;
create trigger task_comments_set_updated_at
  before update on public.task_comments
  for each row execute function public.set_updated_at();
grant select, insert, update, delete on public.task_comments to authenticated;
drop policy if exists "task_comments: anyone logged in can read" on public.task_comments;
create policy "task_comments: anyone logged in can read"
  on public.task_comments for select to authenticated using (true);
drop policy if exists "task_comments: super admin writes" on public.task_comments;
create policy "task_comments: super admin writes"
  on public.task_comments for insert to authenticated
  with check (public.is_super_admin());
drop policy if exists "task_comments: super admin updates" on public.task_comments;
create policy "task_comments: super admin updates"
  on public.task_comments for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
drop policy if exists "task_comments: super admin deletes" on public.task_comments;
create policy "task_comments: super admin deletes"
  on public.task_comments for delete to authenticated
  using (public.is_super_admin());

-- ---------------------------------------------------------------------------
-- 2. Objectives — performance objectives
--    (DataBrandix columns: Objective, Owner, Department, Start Date,
--     End Date, Progress & Status; filters Owner / Department / Project /
--     Status, so project is stored too.)
-- ---------------------------------------------------------------------------
create table if not exists public.objectives (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  owner_id uuid references auth.users (id) on delete set null,
  owner_name text not null default '',
  department text not null default '',
  project text not null default '',
  start_date date,
  end_date date,
  progress integer not null default 0 check (progress >= 0 and progress <= 100),
  status text not null default 'on_track'
    check (status in ('on_track', 'at_risk', 'off_track', 'completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.objectives enable row level security;
drop trigger if exists objectives_set_updated_at on public.objectives;
create trigger objectives_set_updated_at
  before update on public.objectives
  for each row execute function public.set_updated_at();
grant select, insert, update, delete on public.objectives to authenticated;
drop policy if exists "objectives: anyone logged in can read" on public.objectives;
create policy "objectives: anyone logged in can read"
  on public.objectives for select to authenticated using (true);
drop policy if exists "objectives: super admin writes" on public.objectives;
create policy "objectives: super admin writes"
  on public.objectives for insert to authenticated
  with check (public.is_super_admin());
drop policy if exists "objectives: super admin updates" on public.objectives;
create policy "objectives: super admin updates"
  on public.objectives for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
drop policy if exists "objectives: super admin deletes" on public.objectives;
create policy "objectives: super admin deletes"
  on public.objectives for delete to authenticated
  using (public.is_super_admin());

-- ---------------------------------------------------------------------------
-- 3. OKR scores — key-result scores per objective and period
--    (DataBrandix: OKR Score page, duration selector, "Download Sheet"
--     covers the selected date range's objectives and key results scores.)
-- ---------------------------------------------------------------------------
create table if not exists public.okr_scores (
  id uuid primary key default gen_random_uuid(),
  objective_id uuid not null references public.objectives (id) on delete cascade,
  key_result text not null,
  score numeric not null default 0 check (score >= 0 and score <= 1),
  period text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.okr_scores enable row level security;
drop trigger if exists okr_scores_set_updated_at on public.okr_scores;
create trigger okr_scores_set_updated_at
  before update on public.okr_scores
  for each row execute function public.set_updated_at();
grant select, insert, update, delete on public.okr_scores to authenticated;
drop policy if exists "okr_scores: anyone logged in can read" on public.okr_scores;
create policy "okr_scores: anyone logged in can read"
  on public.okr_scores for select to authenticated using (true);
drop policy if exists "okr_scores: super admin writes" on public.okr_scores;
create policy "okr_scores: super admin writes"
  on public.okr_scores for insert to authenticated
  with check (public.is_super_admin());
drop policy if exists "okr_scores: super admin updates" on public.okr_scores;
create policy "okr_scores: super admin updates"
  on public.okr_scores for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
drop policy if exists "okr_scores: super admin deletes" on public.okr_scores;
create policy "okr_scores: super admin deletes"
  on public.okr_scores for delete to authenticated
  using (public.is_super_admin());

-- ---------------------------------------------------------------------------
-- 4. 1:1 meetings — (DataBrandix: Upcoming / Pending / Recurring / Past /
--    Cancelled counts; filters Employee / Year / search; list/calendar views)
-- ---------------------------------------------------------------------------
create table if not exists public.meetings_1to1 (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  participants text not null default '',
  scheduled_at timestamptz not null,
  status text not null default 'upcoming'
    check (status in ('upcoming', 'pending', 'recurring', 'past', 'cancelled')),
  notes text not null default '',
  created_by uuid references auth.users (id) on delete set null,
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.meetings_1to1 enable row level security;
drop trigger if exists meetings_1to1_set_updated_at on public.meetings_1to1;
create trigger meetings_1to1_set_updated_at
  before update on public.meetings_1to1
  for each row execute function public.set_updated_at();
grant select, insert, update, delete on public.meetings_1to1 to authenticated;
drop policy if exists "meetings_1to1: anyone logged in can read" on public.meetings_1to1;
create policy "meetings_1to1: anyone logged in can read"
  on public.meetings_1to1 for select to authenticated using (true);
drop policy if exists "meetings_1to1: super admin writes" on public.meetings_1to1;
create policy "meetings_1to1: super admin writes"
  on public.meetings_1to1 for insert to authenticated
  with check (public.is_super_admin());
drop policy if exists "meetings_1to1: super admin updates" on public.meetings_1to1;
create policy "meetings_1to1: super admin updates"
  on public.meetings_1to1 for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
drop policy if exists "meetings_1to1: super admin deletes" on public.meetings_1to1;
create policy "meetings_1to1: super admin deletes"
  on public.meetings_1to1 for delete to authenticated
  using (public.is_super_admin());

-- ---------------------------------------------------------------------------
-- 5. Recruit candidates — candidates against a job posting
--    (DataBrandix: Recruit Candidates was 404; stages mirror the hiring
--     funnel: Applied, Screening, Interview, Offer, Hired, Rejected.)
-- ---------------------------------------------------------------------------
create table if not exists public.recruit_candidates (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references public.jobs (id) on delete set null,
  job_title text not null default '',
  name text not null,
  email text not null default '',
  phone text not null default '',
  stage text not null default 'applied'
    check (stage in ('applied', 'screening', 'interview', 'offer', 'hired', 'rejected')),
  source text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.recruit_candidates enable row level security;
drop trigger if exists recruit_candidates_set_updated_at on public.recruit_candidates;
create trigger recruit_candidates_set_updated_at
  before update on public.recruit_candidates
  for each row execute function public.set_updated_at();
grant select, insert, update, delete on public.recruit_candidates to authenticated;
drop policy if exists "recruit_candidates: anyone logged in can read" on public.recruit_candidates;
create policy "recruit_candidates: anyone logged in can read"
  on public.recruit_candidates for select to authenticated using (true);
drop policy if exists "recruit_candidates: super admin writes" on public.recruit_candidates;
create policy "recruit_candidates: super admin writes"
  on public.recruit_candidates for insert to authenticated
  with check (public.is_super_admin());
drop policy if exists "recruit_candidates: super admin updates" on public.recruit_candidates;
create policy "recruit_candidates: super admin updates"
  on public.recruit_candidates for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
drop policy if exists "recruit_candidates: super admin deletes" on public.recruit_candidates;
create policy "recruit_candidates: super admin deletes"
  on public.recruit_candidates for delete to authenticated
  using (public.is_super_admin());
