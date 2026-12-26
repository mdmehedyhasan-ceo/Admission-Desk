-- Finance core storage (proposal only — DO NOT run against the live
-- database until the coordinator approves it).
--
-- Adds the six tables behind the Finance group and the Proposal / Payment
-- Report / Expense Report pages:
--   payments, invoices, expenses, payroll_records, finance_settings, proposals
--
-- Column lists mirror the DataBrandix deep dive of 2026-12-25
-- (databrandix-deep-dive-2026-12-25.md, "Finance" section):
--   Payments: Id, Code, Project, Invoice#, Client, Order#, Amount, Paid On,
--     Payment Gateway, Status (Pending/Complete/Failed).
--   Expenses: Id, Item Name, Price, Employees, Purchased From, Purchase
--     Date, Status, Phone Number/Mobile Banking.
--   Proposal: Proposal, Deals, Contact Name, Total, Date, Valid Till,
--     Status (Accepted/Waiting/Declined).
--   Expense Report: Item Name, Price, Price (TK), Employees, Purchased
--     From, Bank Account, Purchase Date, Bill, Status.
-- Invoices, Payroll and Finance Settings were 403/404 for the audited role,
-- so their columns follow the same conventions (number, client/employee,
-- amount, dates, status) rather than a DataBrandix column list.
--
-- OVERLAP CHECK (2026-12-26): the unrun 20261225-databrandix-parity.sql
-- proposes kpi_ratings, kpi_incidents, sms_templates, sms_logs,
-- sms_campaigns, email_campaigns, fee_policies, fee_rates, duty_roster,
-- lead_sources and consent_records — NONE of the six tables here. No
-- overlap; no table is defined twice.
--
-- Access: every authenticated user may READ (finance is office-wide
-- reporting data). Only Super Admin may WRITE, enforced by RLS via
-- public.is_super_admin() — the same pattern as
-- 20261226-roles-access.sql. The app also gates its write forms to
-- Super Admin so non-admins never see a button that RLS would reject.
-- Payroll is records only (no salary computation engine).

-- ---------------------------------------------------------------------------
-- 1. Payments
-- ---------------------------------------------------------------------------
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  code text unique,
  project text not null default '',
  invoice_id uuid references public.invoices (id) on delete set null,
  invoice_number text not null default '',
  client text not null default '',
  order_number text not null default '',
  amount numeric(12, 2) not null default 0,
  paid_on date,
  payment_gateway text not null default '',
  status text not null default 'pending'
    check (status in ('pending', 'complete', 'failed')),
  kind text not null default 'payment'
    check (kind in ('payment', 'fee')),
  notes text not null default '',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.payments enable row level security;
drop trigger if exists payments_set_updated_at on public.payments;
create trigger payments_set_updated_at
  before update on public.payments
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. Invoices
-- ---------------------------------------------------------------------------
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_number text unique,
  client text not null default '',
  project text not null default '',
  amount numeric(12, 2) not null default 0,
  issued_date date,
  due_date date,
  status text not null default 'draft'
    check (status in ('draft', 'sent', 'paid', 'overdue', 'cancelled')),
  notes text not null default '',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.invoices enable row level security;
drop trigger if exists invoices_set_updated_at on public.invoices;
create trigger invoices_set_updated_at
  before update on public.invoices
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Expenses
-- ---------------------------------------------------------------------------
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  item_name text not null default '',
  price numeric(12, 2) not null default 0,
  employee text not null default '',
  purchased_from text not null default '',
  purchase_date date,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  phone text not null default '',
  mobile_banking text not null default '',
  category text not null default '',
  project text not null default '',
  bank_account text not null default '',
  bill text not null default '',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.expenses enable row level security;
drop trigger if exists expenses_set_updated_at on public.expenses;
create trigger expenses_set_updated_at
  before update on public.expenses
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. Payroll records (one row per employee per period; records only)
-- ---------------------------------------------------------------------------
create table if not exists public.payroll_records (
  id uuid primary key default gen_random_uuid(),
  employee text not null default '',
  period text not null default '',
  basic_salary numeric(12, 2) not null default 0,
  allowances numeric(12, 2) not null default 0,
  deductions numeric(12, 2) not null default 0,
  net_salary numeric(12, 2) not null default 0,
  status text not null default 'pending'
    check (status in ('pending', 'paid')),
  paid_on date,
  notes text not null default '',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.payroll_records enable row level security;
drop trigger if exists payroll_records_set_updated_at on public.payroll_records;
create trigger payroll_records_set_updated_at
  before update on public.payroll_records
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 5. Finance settings (key/value store: currency, tax, gateways, …)
-- ---------------------------------------------------------------------------
create table if not exists public.finance_settings (
  id uuid primary key default gen_random_uuid(),
  key text unique not null,
  label text not null default '',
  value text not null default '',
  category text not null default 'general',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.finance_settings enable row level security;
drop trigger if exists finance_settings_set_updated_at on public.finance_settings;
create trigger finance_settings_set_updated_at
  before update on public.finance_settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 6. Proposals (created from a lead; tracked until accepted/waiting/declined)
-- ---------------------------------------------------------------------------
create table if not exists public.proposals (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads (id) on delete set null,
  lead_name text not null default '',
  contact_name text not null default '',
  deals text not null default '',
  total numeric(12, 2) not null default 0,
  proposal_date date,
  valid_till date,
  status text not null default 'waiting'
    check (status in ('accepted', 'waiting', 'declined')),
  notes text not null default '',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.proposals enable row level security;
drop trigger if exists proposals_set_updated_at on public.proposals;
create trigger proposals_set_updated_at
  before update on public.proposals
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 7. Grants (mirror the grants style at the end of schema.sql; RLS below
--    still enforces row-level access — the grants only open the tables).
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on public.payments to authenticated;
grant select, insert, update, delete on public.invoices to authenticated;
grant select, insert, update, delete on public.expenses to authenticated;
grant select, insert, update, delete on public.payroll_records to authenticated;
grant select, insert, update, delete on public.finance_settings to authenticated;
grant select, insert, update, delete on public.proposals to authenticated;

-- ---------------------------------------------------------------------------
-- 8. RLS: every authenticated user may read; only Super Admin may write.
--    (Same pattern as 20261226-roles-access.sql.)
-- ---------------------------------------------------------------------------
drop policy if exists "payments: anyone authenticated can read" on public.payments;
create policy "payments: anyone authenticated can read"
  on public.payments for select to authenticated using (true);
drop policy if exists "payments: only super admin can insert" on public.payments;
create policy "payments: only super admin can insert"
  on public.payments for insert to authenticated with check (public.is_super_admin());
drop policy if exists "payments: only super admin can update" on public.payments;
create policy "payments: only super admin can update"
  on public.payments for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
drop policy if exists "payments: only super admin can delete" on public.payments;
create policy "payments: only super admin can delete"
  on public.payments for delete to authenticated using (public.is_super_admin());

drop policy if exists "invoices: anyone authenticated can read" on public.invoices;
create policy "invoices: anyone authenticated can read"
  on public.invoices for select to authenticated using (true);
drop policy if exists "invoices: only super admin can insert" on public.invoices;
create policy "invoices: only super admin can insert"
  on public.invoices for insert to authenticated with check (public.is_super_admin());
drop policy if exists "invoices: only super admin can update" on public.invoices;
create policy "invoices: only super admin can update"
  on public.invoices for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
drop policy if exists "invoices: only super admin can delete" on public.invoices;
create policy "invoices: only super admin can delete"
  on public.invoices for delete to authenticated using (public.is_super_admin());

drop policy if exists "expenses: anyone authenticated can read" on public.expenses;
create policy "expenses: anyone authenticated can read"
  on public.expenses for select to authenticated using (true);
drop policy if exists "expenses: only super admin can insert" on public.expenses;
create policy "expenses: only super admin can insert"
  on public.expenses for insert to authenticated with check (public.is_super_admin());
drop policy if exists "expenses: only super admin can update" on public.expenses;
create policy "expenses: only super admin can update"
  on public.expenses for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
drop policy if exists "expenses: only super admin can delete" on public.expenses;
create policy "expenses: only super admin can delete"
  on public.expenses for delete to authenticated using (public.is_super_admin());

drop policy if exists "payroll_records: anyone authenticated can read" on public.payroll_records;
create policy "payroll_records: anyone authenticated can read"
  on public.payroll_records for select to authenticated using (true);
drop policy if exists "payroll_records: only super admin can insert" on public.payroll_records;
create policy "payroll_records: only super admin can insert"
  on public.payroll_records for insert to authenticated with check (public.is_super_admin());
drop policy if exists "payroll_records: only super admin can update" on public.payroll_records;
create policy "payroll_records: only super admin can update"
  on public.payroll_records for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
drop policy if exists "payroll_records: only super admin can delete" on public.payroll_records;
create policy "payroll_records: only super admin can delete"
  on public.payroll_records for delete to authenticated using (public.is_super_admin());

drop policy if exists "finance_settings: anyone authenticated can read" on public.finance_settings;
create policy "finance_settings: anyone authenticated can read"
  on public.finance_settings for select to authenticated using (true);
drop policy if exists "finance_settings: only super admin can insert" on public.finance_settings;
create policy "finance_settings: only super admin can insert"
  on public.finance_settings for insert to authenticated with check (public.is_super_admin());
drop policy if exists "finance_settings: only super admin can update" on public.finance_settings;
create policy "finance_settings: only super admin can update"
  on public.finance_settings for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
drop policy if exists "finance_settings: only super admin can delete" on public.finance_settings;
create policy "finance_settings: only super admin can delete"
  on public.finance_settings for delete to authenticated using (public.is_super_admin());

drop policy if exists "proposals: anyone authenticated can read" on public.proposals;
create policy "proposals: anyone authenticated can read"
  on public.proposals for select to authenticated using (true);
drop policy if exists "proposals: only super admin can insert" on public.proposals;
create policy "proposals: only super admin can insert"
  on public.proposals for insert to authenticated with check (public.is_super_admin());
drop policy if exists "proposals: only super admin can update" on public.proposals;
create policy "proposals: only super admin can update"
  on public.proposals for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
drop policy if exists "proposals: only super admin can delete" on public.proposals;
create policy "proposals: only super admin can delete"
  on public.proposals for delete to authenticated using (public.is_super_admin());
