-- ============================================================================
-- P4 — Messaging & ad attribution (full-access package)
-- PROPOSAL-ONLY — do NOT run without the coordinator's decision.
-- Do NOT edit supabase/schema.sql; this file is the only P4 migration.
--
-- Tables: sms_templates, sms_logs, sms_campaigns, email_campaigns.
-- Lead columns: only leads.campaign_name is added here.
--
-- OVERLAP with supabase/migrations/20261225-databrandix-parity.sql (also
-- proposal-only, NOT run): that file already proposes sms_templates,
-- sms_logs, sms_campaigns, email_campaigns AND leads.ad_name /
-- leads.ad_set_name. This file does NOT re-create those columns on leads —
-- it only adds leads.campaign_name, which the parity file lacks.
-- For the four tables this file defines the same core columns as the parity
-- file PLUS the extra columns P4 needs:
--   sms_logs:        + type
--   sms_campaigns:   + template_id, + scheduled_for
--   email_campaigns: + template, + audience, + failed, + skipped,
--                    + scheduled_at, + started_at, + created_by
-- Every table is created with CREATE TABLE IF NOT EXISTS and every column
-- is also added with ALTER TABLE ... ADD COLUMN IF NOT EXISTS, so this
-- file is safe to run before OR after the parity migration, in any order.
-- The coordinator must still pick ONE file as the canonical definition
-- before either is run (see full-access-audit-2026-12-26.md §5.4).
--
-- Records only: no SMS/email sending provider is configured anywhere in
-- this CRM. These tables store templates, campaign records and delivery
-- logs entered by staff; nothing here sends a message.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- SMS templates
-- ---------------------------------------------------------------------------
create table if not exists public.sms_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type text not null check (type in ('Follow-up', 'Reminder', 'Welcome', 'Admission', 'Other')),
  body text not null default '',
  created_at timestamptz not null default now()
);
alter table public.sms_templates add column if not exists name text not null default '';
alter table public.sms_templates add column if not exists type text not null default 'Other';
alter table public.sms_templates add column if not exists body text not null default '';
alter table public.sms_templates add column if not exists created_at timestamptz not null default now();

-- ---------------------------------------------------------------------------
-- SMS logs — one row per SMS recorded (recipient lead, template, type,
-- delivery status, cost, sent time). Status is a record of what the
-- provider reported; this CRM does not send SMS itself.
-- ---------------------------------------------------------------------------
create table if not exists public.sms_logs (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads (id) on delete set null,
  template_id uuid references public.sms_templates (id) on delete set null,
  recipient text not null,
  type text not null default 'Other'
    check (type in ('Follow-up', 'Reminder', 'Welcome', 'Admission', 'Other')),
  status text not null default 'sent'
    check (status in ('sent', 'delivered', 'failed')),
  cost numeric not null default 0.50,
  sent_at timestamptz not null default now()
);
alter table public.sms_logs add column if not exists lead_id uuid references public.leads (id) on delete set null;
alter table public.sms_logs add column if not exists template_id uuid references public.sms_templates (id) on delete set null;
alter table public.sms_logs add column if not exists recipient text not null default '';
alter table public.sms_logs add column if not exists type text not null default 'Other';
alter table public.sms_logs add column if not exists status text not null default 'sent';
alter table public.sms_logs add column if not exists cost numeric not null default 0.50;
alter table public.sms_logs add column if not exists sent_at timestamptz not null default now();

-- ---------------------------------------------------------------------------
-- SMS campaigns
-- ---------------------------------------------------------------------------
create table if not exists public.sms_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type text not null check (type in ('Promotional', 'Transactional', 'Reminder', 'Follow-up')),
  status text not null default 'Draft'
    check (status in ('Draft', 'Scheduled', 'Sending', 'Sent', 'Failed', 'Cancelled')),
  template_id uuid references public.sms_templates (id) on delete set null,
  recipients integer not null default 0,
  sent integer not null default 0,
  delivered integer not null default 0,
  cost numeric not null default 0,
  scheduled_for timestamptz,
  created_at timestamptz not null default now()
);
alter table public.sms_campaigns add column if not exists name text not null default '';
alter table public.sms_campaigns add column if not exists type text not null default 'Promotional';
alter table public.sms_campaigns add column if not exists status text not null default 'Draft';
alter table public.sms_campaigns add column if not exists template_id uuid references public.sms_templates (id) on delete set null;
alter table public.sms_campaigns add column if not exists recipients integer not null default 0;
alter table public.sms_campaigns add column if not exists sent integer not null default 0;
alter table public.sms_campaigns add column if not exists delivered integer not null default 0;
alter table public.sms_campaigns add column if not exists cost numeric not null default 0;
alter table public.sms_campaigns add column if not exists scheduled_for timestamptz;
alter table public.sms_campaigns add column if not exists created_at timestamptz not null default now();

-- ---------------------------------------------------------------------------
-- Email campaigns
-- ---------------------------------------------------------------------------
create table if not exists public.email_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type text not null check (type in ('Promotional', 'Transactional', 'Reminder', 'Follow-up')),
  status text not null default 'Draft'
    check (status in ('Draft', 'Scheduled', 'Sending', 'Sent', 'Failed', 'Cancelled')),
  template text not null default '',
  audience text not null default '',
  recipients integer not null default 0,
  sent integer not null default 0,
  delivered integer not null default 0,
  opened integer not null default 0,
  failed integer not null default 0,
  skipped integer not null default 0,
  scheduled_at timestamptz,
  started_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.email_campaigns add column if not exists name text not null default '';
alter table public.email_campaigns add column if not exists type text not null default 'Promotional';
alter table public.email_campaigns add column if not exists status text not null default 'Draft';
alter table public.email_campaigns add column if not exists template text not null default '';
alter table public.email_campaigns add column if not exists audience text not null default '';
alter table public.email_campaigns add column if not exists recipients integer not null default 0;
alter table public.email_campaigns add column if not exists sent integer not null default 0;
alter table public.email_campaigns add column if not exists delivered integer not null default 0;
alter table public.email_campaigns add column if not exists opened integer not null default 0;
alter table public.email_campaigns add column if not exists failed integer not null default 0;
alter table public.email_campaigns add column if not exists skipped integer not null default 0;
alter table public.email_campaigns add column if not exists scheduled_at timestamptz;
alter table public.email_campaigns add column if not exists started_at timestamptz;
alter table public.email_campaigns add column if not exists created_by uuid references auth.users (id) on delete set null;
alter table public.email_campaigns add column if not exists created_at timestamptz not null default now();

-- ---------------------------------------------------------------------------
-- Ad-attribution columns on leads.
-- leads.ad_name and leads.ad_set_name are ALREADY proposed in
-- 20261225-databrandix-parity.sql and are deliberately NOT duplicated here.
-- Only leads.campaign_name (missing from the parity file) is added.
-- ---------------------------------------------------------------------------
alter table public.leads add column if not exists campaign_name text;
create index if not exists leads_campaign_name_idx on public.leads (campaign_name);

-- ---------------------------------------------------------------------------
-- RLS + grants. Pattern follows schema.sql: every logged-in user can read;
-- only Super Admin can write (enforced in the database via
-- public.is_super_admin(), defined in schema.sql).
-- ---------------------------------------------------------------------------
alter table public.sms_templates enable row level security;
alter table public.sms_logs enable row level security;
alter table public.sms_campaigns enable row level security;
alter table public.email_campaigns enable row level security;

grant select, insert, update, delete
  on public.sms_templates, public.sms_logs,
     public.sms_campaigns, public.email_campaigns
  to authenticated;

-- Policy names are prefixed "p4:" so they cannot collide with the
-- same-named policies in 20261225-databrandix-parity.sql if both files run.
create policy "p4: sms_templates read" on public.sms_templates
  for select to authenticated using (true);
create policy "p4: sms_templates super admin write" on public.sms_templates
  for insert to authenticated with check (public.is_super_admin());
create policy "p4: sms_templates super admin update" on public.sms_templates
  for update to authenticated using (public.is_super_admin())
  with check (public.is_super_admin());
create policy "p4: sms_templates super admin delete" on public.sms_templates
  for delete to authenticated using (public.is_super_admin());

create policy "p4: sms_logs read" on public.sms_logs
  for select to authenticated using (true);
create policy "p4: sms_logs super admin write" on public.sms_logs
  for insert to authenticated with check (public.is_super_admin());
create policy "p4: sms_logs super admin update" on public.sms_logs
  for update to authenticated using (public.is_super_admin())
  with check (public.is_super_admin());
create policy "p4: sms_logs super admin delete" on public.sms_logs
  for delete to authenticated using (public.is_super_admin());

create policy "p4: sms_campaigns read" on public.sms_campaigns
  for select to authenticated using (true);
create policy "p4: sms_campaigns super admin write" on public.sms_campaigns
  for insert to authenticated with check (public.is_super_admin());
create policy "p4: sms_campaigns super admin update" on public.sms_campaigns
  for update to authenticated using (public.is_super_admin())
  with check (public.is_super_admin());
create policy "p4: sms_campaigns super admin delete" on public.sms_campaigns
  for delete to authenticated using (public.is_super_admin());

create policy "p4: email_campaigns read" on public.email_campaigns
  for select to authenticated using (true);
create policy "p4: email_campaigns super admin write" on public.email_campaigns
  for insert to authenticated with check (public.is_super_admin());
create policy "p4: email_campaigns super admin update" on public.email_campaigns
  for update to authenticated using (public.is_super_admin())
  with check (public.is_super_admin());
create policy "p4: email_campaigns super admin delete" on public.email_campaigns
  for delete to authenticated using (public.is_super_admin());
