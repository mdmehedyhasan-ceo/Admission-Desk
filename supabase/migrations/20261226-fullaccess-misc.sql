-- Package P9 — QR Code Generator + External Links (proposal only — DO NOT
-- run against the live database until the coordinator approves it).
--
-- Adds the `qr_codes` and `external_links` tables behind the QR Code
-- Generator (/qr) and External Links (/links, /links/mine) pages.
--
-- Until this migration is run, the app works exactly as before: both pages
-- show an honest "no table yet" note. Once run, the pages read/write
-- these tables (they query them directly, so a missing table surfaces as
-- an empty list, never invented data).
--
-- Access: every signed-in user can read both tables. A user may create
-- rows and may edit/delete rows they created; Super Admin may edit/delete
-- any row (via public.is_super_admin(), defined in supabase/schema.sql).

-- ---------------------------------------------------------------------------
-- 1. QR codes
--    type values are the exact DataBrandix /account/qrcode filter list.
-- ---------------------------------------------------------------------------
create table if not exists public.qr_codes (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  type text not null
    check (type in ('Email', 'Event', 'Location', 'PayPal', 'Skype', 'SMS',
                    'Phone', 'Text', 'UPI', 'URL', 'WhatsApp', 'WiFi', 'Zoom')),
  content text not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.qr_codes enable row level security;
create index if not exists qr_codes_created_by_idx on public.qr_codes (created_by);
create index if not exists qr_codes_type_idx on public.qr_codes (type);
drop trigger if exists qr_codes_set_updated_at on public.qr_codes;
create trigger qr_codes_set_updated_at
  before update on public.qr_codes
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. External links
--    visible_to 'everyone' = shared link (shown in All Links);
--    visible_to 'only_me'  = personal link (shown only in My Links).
-- ---------------------------------------------------------------------------
create table if not exists public.external_links (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  url text not null,
  visible_to text not null default 'only_me'
    check (visible_to in ('everyone', 'only_me')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.external_links enable row level security;
create index if not exists external_links_created_by_idx on public.external_links (created_by);
create index if not exists external_links_visible_to_idx on public.external_links (visible_to);
drop trigger if exists external_links_set_updated_at on public.external_links;
create trigger external_links_set_updated_at
  before update on public.external_links
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Grants + RLS
-- ---------------------------------------------------------------------------
grant select, insert, update, delete
  on public.qr_codes, public.external_links
  to authenticated;

-- QR codes: everyone can read; insert/update/delete own rows or Super Admin.
create policy "qr_codes: all can read" on public.qr_codes
  for select to authenticated using (true);
create policy "qr_codes: insert own" on public.qr_codes
  for insert to authenticated
  with check (auth.uid() = created_by or public.is_super_admin());
create policy "qr_codes: update own or super admin" on public.qr_codes
  for update to authenticated
  using (auth.uid() = created_by or public.is_super_admin())
  with check (auth.uid() = created_by or public.is_super_admin());
create policy "qr_codes: delete own or super admin" on public.qr_codes
  for delete to authenticated
  using (auth.uid() = created_by or public.is_super_admin());

-- External links: everyone can read; insert/update/delete own rows or Super Admin.
create policy "external_links: all can read" on public.external_links
  for select to authenticated using (true);
create policy "external_links: insert own" on public.external_links
  for insert to authenticated
  with check (auth.uid() = created_by or public.is_super_admin());
create policy "external_links: update own or super admin" on public.external_links
  for update to authenticated
  using (auth.uid() = created_by or public.is_super_admin())
  with check (auth.uid() = created_by or public.is_super_admin());
create policy "external_links: delete own or super admin" on public.external_links
  for delete to authenticated
  using (auth.uid() = created_by or public.is_super_admin());
