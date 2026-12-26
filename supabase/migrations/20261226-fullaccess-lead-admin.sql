-- ============================================================================
-- Package P3 — Lead admin (full-access build, 2026-12-26)
-- PROPOSAL ONLY — do NOT run until the coordinator decides the migration
-- order. Tables: lead_sources, custom_fields, lead_labels, departments.
-- Lead Import / Lead Duplicate are logic on the existing `leads` table and
-- need no new table.
--
-- OVERLAP WARNING: the unrun 20261225-databrandix-parity.sql also proposes
-- `lead_sources` (name text unique, category text default '', is_active
-- boolean default true, created_at). This file defines the same table with
-- the same core columns plus updated_at; only ONE of the two files may be
-- the source of truth for lead_sources. Both use CREATE TABLE IF NOT EXISTS,
-- so running both is safe at the DDL level, but the coordinator must pick
-- one definition before either runs. No other table in this file overlaps
-- with any other migration.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- lead_sources — Lead Source tab (Settings / Lead Setting) and /lead-admin/sources
-- DataBrandix sources: Web, Phone, Email, Referral, Walk-in, Facebook,
-- WhatsApp. `category` is the Source Category used by Source Mapping
-- (Lead Source -> Source Category), e.g. Web -> Web.
-- ---------------------------------------------------------------------------
create table if not exists public.lead_sources (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  category text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- custom_fields — Manage Custom Fields (404 in DataBrandix for this role,
-- so no field list was observable; entity/type/options/required are the
-- standard custom-field attributes).
-- `entity` is which record the field belongs to (lead / admission / contact).
-- `field_type`: text, textarea, number, date, dropdown, checkbox.
-- `options` holds the choice list for dropdown fields (JSON array of strings).
-- ---------------------------------------------------------------------------
create table if not exists public.custom_fields (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  entity text not null default 'lead'
    check (entity in ('lead', 'admission', 'contact')),
  field_type text not null default 'text'
    check (field_type in ('text', 'textarea', 'number', 'date', 'dropdown', 'checkbox')),
  options jsonb not null default '[]'::jsonb,
  is_required boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (entity, name)
);

-- ---------------------------------------------------------------------------
-- lead_labels — Lead Label (404 in DataBrandix for this role; no label list
-- was observable). `colour` is a hex colour shown as a soft pill on leads.
-- ---------------------------------------------------------------------------
create table if not exists public.lead_labels (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  colour text not null default '#2563EB',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- departments — HR Department (DataBrandix /account/departments).
-- 13 departments recorded in the deep dive, all with Parent Department "—":
-- Telecommunication, Public Relation, Marketing, Management, Lead
-- Management, HR, Development, Customer Support Team/CST, Agents
-- Department, Advisory, Admission, Admin, Accounts.
-- `parent_department_id` is a self-reference for future sub-departments;
-- it is nullable and left empty for the 13 top-level departments.
-- ---------------------------------------------------------------------------
create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  parent_department_id uuid references public.departments (id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists departments_parent_idx
  on public.departments (parent_department_id);

-- ---------------------------------------------------------------------------
-- Grants + RLS (same pattern as the 2026-12-25 fix: table privileges to
-- `authenticated`, row rules via policies). Everyone signed in can read;
-- only Super Admin can write. No seed rows — the tables start empty and
-- the admin creates the records from the UI.
-- ---------------------------------------------------------------------------
alter table public.lead_sources enable row level security;
alter table public.custom_fields enable row level security;
alter table public.lead_labels enable row level security;
alter table public.departments enable row level security;

grant select, insert, update, delete
  on public.lead_sources, public.custom_fields,
     public.lead_labels, public.departments
  to authenticated;

create policy "lead_sources: all can read"
  on public.lead_sources for select to authenticated using (true);
create policy "lead_sources: super admin can write"
  on public.lead_sources for all to authenticated using (public.is_super_admin())
  with check (public.is_super_admin());

create policy "custom_fields: all can read"
  on public.custom_fields for select to authenticated using (true);
create policy "custom_fields: super admin can write"
  on public.custom_fields for all to authenticated using (public.is_super_admin())
  with check (public.is_super_admin());

create policy "lead_labels: all can read"
  on public.lead_labels for select to authenticated using (true);
create policy "lead_labels: super admin can write"
  on public.lead_labels for all to authenticated using (public.is_super_admin())
  with check (public.is_super_admin());

create policy "departments: all can read"
  on public.departments for select to authenticated using (true);
create policy "departments: super admin can write"
  on public.departments for all to authenticated using (public.is_super_admin())
  with check (public.is_super_admin());
