-- ---------------------------------------------------------------------------
-- Package P2 — Deals & reporting (full-access build, 2026-12-26)
-- PROPOSAL ONLY — do NOT run until the coordinator approves it.
-- Creates: public.deal_stages, public.deals (+ seed stages).
-- No overlap with 20261225-databrandix-parity.sql: that file proposes no
-- deals or deal_stages table (verified 2026-12-26).
-- Grants/RLS: authenticated SELECT; full write for Super Admin only via
-- public.is_super_admin(). Follows supabase/schema.sql conventions.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- Deal stages (kanban columns). DataBrandix /account/leadboards shows:
-- Lead Generated, Call Touch, Initial Contact, Schedule Appointment,
-- Proposal Sent, Win, Lost.
-- ---------------------------------------------------------------------------
create table if not exists public.deal_stages (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  pipeline text not null default 'sales',
  stage_order integer not null default 0,
  colour text not null default '#64748B',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.deal_stages enable row level security;
create index if not exists deal_stages_order_idx on public.deal_stages (pipeline, stage_order);

grant select, insert, update, delete on public.deal_stages to authenticated;

drop policy if exists "deal_stages: anyone logged in can read" on public.deal_stages;
create policy "deal_stages: anyone logged in can read"
  on public.deal_stages for select to authenticated using (true);
drop policy if exists "deal_stages: only super admin can insert" on public.deal_stages;
create policy "deal_stages: only super admin can insert"
  on public.deal_stages for insert to authenticated with check (public.is_super_admin());
drop policy if exists "deal_stages: only super admin can update" on public.deal_stages;
create policy "deal_stages: only super admin can update"
  on public.deal_stages for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
drop policy if exists "deal_stages: only super admin can delete" on public.deal_stages;
create policy "deal_stages: only super admin can delete"
  on public.deal_stages for delete to authenticated using (public.is_super_admin());

drop trigger if exists deal_stages_set_updated_at on public.deal_stages;
create trigger deal_stages_set_updated_at
  before update on public.deal_stages
  for each row execute function public.set_updated_at();

-- Seed the seven DataBrandix pipeline stages (Sales Pipeline).
insert into public.deal_stages (name, pipeline, stage_order, colour) values
  ('Lead Generated', 'sales', 1, '#2563EB'),
  ('Call Touch', 'sales', 2, '#D97706'),
  ('Initial Contact', 'sales', 3, '#0891B2'),
  ('Schedule Appointment', 'sales', 4, '#7C3AED'),
  ('Proposal Sent', 'sales', 5, '#0D9488'),
  ('Win', 'sales', 6, '#16A34A'),
  ('Lost', 'sales', 7, '#DC2626')
on conflict (name) do nothing;

-- ---------------------------------------------------------------------------
-- Deals (DataBrandix /account/deals).
-- Columns mirror the DataBrandix table: Id, Deal Name, Lead Name,
-- Contact Details, Value, Close Date, Next Follow Up, Deal Agent,
-- Deal Watcher, Stage, Action. Filters there: Duration, Pipeline
-- (Sales Pipeline / Call Recive), Category (Undergrad / Postgraduate),
-- Product, Deals Value, Deal Stage, Agent, Deal Watcher, Lead.
-- ---------------------------------------------------------------------------
create table if not exists public.deals (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  lead_id uuid references public.leads (id) on delete set null,
  lead_name text not null default '',
  contact_name text not null default '',
  email text not null default '',
  mobile text not null default '',
  value numeric(12, 2) not null default 0,
  close_date date,
  next_followup_at timestamptz,
  agent_id uuid references auth.users (id) on delete set null,
  agent_name text not null default '',
  watcher_id uuid references auth.users (id) on delete set null,
  watcher_name text not null default '',
  stage text not null default 'Lead Generated',
  pipeline text not null default 'sales'
    check (pipeline in ('sales', 'call')),
  category text not null default 'undergrad'
    check (category in ('undergrad', 'postgraduate')),
  product text not null default '',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.deals enable row level security;
create index if not exists deals_stage_idx on public.deals (stage);
create index if not exists deals_close_date_idx on public.deals (close_date);
create index if not exists deals_agent_idx on public.deals (agent_id);
create index if not exists deals_lead_idx on public.deals (lead_id);
create index if not exists deals_created_idx on public.deals (created_at);

grant select, insert, update, delete on public.deals to authenticated;

drop policy if exists "deals: anyone logged in can read" on public.deals;
create policy "deals: anyone logged in can read"
  on public.deals for select to authenticated using (true);
drop policy if exists "deals: only super admin can insert" on public.deals;
create policy "deals: only super admin can insert"
  on public.deals for insert to authenticated with check (public.is_super_admin());
drop policy if exists "deals: only super admin can update" on public.deals;
create policy "deals: only super admin can update"
  on public.deals for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
drop policy if exists "deals: only super admin can delete" on public.deals;
create policy "deals: only super admin can delete"
  on public.deals for delete to authenticated using (public.is_super_admin());

drop trigger if exists deals_set_updated_at on public.deals;
create trigger deals_set_updated_at
  before update on public.deals
  for each row execute function public.set_updated_at();
