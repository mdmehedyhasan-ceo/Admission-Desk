// Shared helpers for the Finance package (P1). Colocated here so no shared
// component or lib file outside this package is touched.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SessionUser } from "@/lib/auth";
import type { PillTone } from "@/lib/constants";

export interface PaymentRow {
  id: string;
  code: string | null;
  project: string;
  invoice_id: string | null;
  invoice_number: string;
  client: string;
  order_number: string;
  amount: number;
  paid_on: string | null;
  payment_gateway: string;
  status: "pending" | "complete" | "failed";
  kind: "payment" | "fee";
  notes: string;
  created_at: string;
}

export interface InvoiceRow {
  id: string;
  invoice_number: string | null;
  client: string;
  project: string;
  amount: number;
  issued_date: string | null;
  due_date: string | null;
  status: "draft" | "sent" | "paid" | "overdue" | "cancelled";
  notes: string;
  created_at: string;
}

export interface ExpenseRow {
  id: string;
  item_name: string;
  price: number;
  employee: string;
  purchased_from: string;
  purchase_date: string | null;
  status: "pending" | "approved" | "rejected";
  phone: string;
  mobile_banking: string;
  category: string;
  project: string;
  bank_account: string;
  bill: string;
  created_at: string;
}

export interface PayrollRow {
  id: string;
  employee: string;
  period: string;
  basic_salary: number;
  allowances: number;
  deductions: number;
  net_salary: number;
  status: "pending" | "paid";
  paid_on: string | null;
  notes: string;
  created_at: string;
}

export interface FinanceSettingRow {
  id: string;
  key: string;
  label: string;
  value: string;
  category: string;
  created_at: string;
}

export interface ProposalRow {
  id: string;
  lead_id: string | null;
  lead_name: string;
  contact_name: string;
  deals: string;
  total: number;
  proposal_date: string | null;
  valid_till: string | null;
  status: "accepted" | "waiting" | "declined";
  notes: string;
  created_at: string;
}

/** Only Super Admin may write finance records (RLS enforces this too). */
export function isFinanceAdmin(session: SessionUser): boolean {
  return session.profile?.role === "super_admin";
}

/** Soft-pill tone for a finance status value. */
export function statusTone(status: string): PillTone {
  switch (status) {
    case "complete":
    case "paid":
    case "approved":
    case "accepted":
      return "green";
    case "pending":
    case "waiting":
    case "sent":
      return "amber";
    case "failed":
    case "overdue":
    case "rejected":
    case "declined":
      return "red";
    case "draft":
    case "cancelled":
      return "slate";
    default:
      return "slate";
  }
}

/** "Pending" -> "Pending", "complete" -> "Complete". */
export function statusLabel(status: string): string {
  return status ? status.charAt(0).toUpperCase() + status.slice(1) : "—";
}

/** Parse a money input; returns null when it is not a valid number. */
export function parseAmount(raw: FormDataEntryValue | null): number | null {
  const n = Number(String(raw ?? "").replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
}

/**
 * Load a finance table. The P1 migration is proposal-only and has not been
 * run yet, so a missing table is an expected state, not a crash: callers
 * show an honest "tables not set up yet" note and an empty list.
 */
export async function loadFinanceTable<T>(
  supabase: SupabaseClient,
  table: string
): Promise<{ rows: T[]; missing: boolean }> {
  const { data, error } = await supabase
    .from(table)
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) return { rows: [], missing: true };
  return { rows: (data ?? []) as T[], missing: false };
}

/** YYYY-MM-DD for a Date (local). */
export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** "2026-12" -> "December 2026". */
export function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m) return ym;
  return new Date(y, m - 1, 1).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
  });
}
