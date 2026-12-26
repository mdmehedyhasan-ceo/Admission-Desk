// Shared helpers for the P4 Messaging & Ad Attribution pages.
// English labels, DD-MM-YYYY dates, English digits. No Bengali text.
// NOTE: src/lib/format.ts formats in Bengali digits, so these pages use
// the local formatters below instead.
import type { SessionUser } from "@/lib/auth";

/** Only Super Admin may write messaging records (see the P4 migration RLS). */
export function isSuperAdmin(session: SessionUser): boolean {
  return session.profile?.role === "super_admin";
}

export const SMS_TYPES = ["Follow-up", "Reminder", "Welcome", "Admission", "Other"] as const;
export const CAMPAIGN_TYPES = ["Promotional", "Transactional", "Reminder", "Follow-up"] as const;
export const CAMPAIGN_STATUSES = ["Draft", "Scheduled", "Sending", "Sent", "Failed", "Cancelled"] as const;
export const SMS_LOG_STATUSES = ["sent", "delivered", "failed"] as const;

export type SmsTemplate = {
  id: string;
  name: string;
  type: string;
  body: string;
  created_at: string;
};

export type SmsLog = {
  id: string;
  lead_id: string | null;
  template_id: string | null;
  recipient: string;
  type: string;
  status: string;
  cost: number;
  sent_at: string;
};

export type SmsCampaign = {
  id: string;
  name: string;
  type: string;
  status: string;
  template_id: string | null;
  recipients: number;
  sent: number;
  delivered: number;
  cost: number;
  scheduled_for: string | null;
  created_at: string;
};

export type EmailCampaign = {
  id: string;
  name: string;
  type: string;
  status: string;
  template: string;
  audience: string;
  recipients: number;
  sent: number;
  delivered: number;
  opened: number;
  failed: number;
  skipped: number;
  scheduled_at: string | null;
  started_at: string | null;
  created_by: string | null;
  created_at: string;
};

export function fmtNum(n: number): string {
  return Number(n || 0).toLocaleString("en-US");
}

export function fmtMoney(n: number): string {
  return `৳${Number(n || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function pct(n: number, d: number): string {
  if (!d) return "0.0%";
  return `${((n / d) * 100).toFixed(1)}%`;
}

/** "2026-12-25T..." -> "25-12-2026". */
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${dd}-${mm}-${d.getUTCFullYear()}`;
}

/** "2026-12-25T..." -> "25-12-2026, 11:30 AM" (Dhaka time). */
export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dhaka",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(d);
}

/** Today in Dhaka, "YYYY-MM-DD". */
export function dhakaToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
}

export function campaignStatusTone(
  status: string,
): "green" | "red" | "amber" | "blue" | "slate" | "purple" {
  switch (status) {
    case "Sent":
      return "green";
    case "Sending":
      return "blue";
    case "Scheduled":
      return "purple";
    case "Failed":
      return "red";
    case "Cancelled":
      return "slate";
    default:
      return "amber"; // Draft
  }
}

export function smsStatusTone(status: string): "green" | "red" | "amber" {
  if (status === "delivered") return "green";
  if (status === "failed") return "red";
  return "amber";
}

/**
 * Banner shown when the P4 messaging tables do not exist yet in the live
 * database (the migration is proposal-only until the coordinator runs it).
 * Pages fall back to empty lists instead of crashing.
 */
export const MIGRATION_NOTE =
  "Messaging tables are not set up yet — ask an administrator to run supabase/migrations/20261226-fullaccess-messaging.sql. Until then this page shows empty lists, not live data.";
