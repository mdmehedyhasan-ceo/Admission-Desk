// Colocated helpers for the Monitor Center pages (Package P8).
// No employee-monitoring agent is installed: monitor_snapshots and
// monitor_screenshots hold MANUAL records only. Every monitor page computes
// from these tables and shows an honest empty state when they are empty.

export interface MonitorSnapshot {
  id: string;
  employee_name: string;
  employee_email: string;
  department: string;
  snapshot_date: string;
  productivity_score: number;
  active_minutes: number;
  idle_minutes: number;
  focus_minutes: number;
  status: string;
  created_at: string;
}

export interface MonitorScreenshot {
  id: string;
  employee_name: string;
  employee_email: string;
  snapshot_date: string;
  app: string;
  category: string;
  storage_path: string;
  captured_at: string;
}

export interface SupportRequest {
  id: string;
  requester_name: string;
  requester_email: string;
  channel: string;
  subject: string;
  status: string;
  created_at: string;
}

export function formatMinutes(minutes: number): string {
  if (!minutes || minutes <= 0) return "0m";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function avgScore(rows: MonitorSnapshot[]): number {
  if (rows.length === 0) return 0;
  return rows.reduce((s, r) => s + Number(r.productivity_score ?? 0), 0) / rows.length;
}

export function scoreTone(score: number): "green" | "amber" | "red" {
  if (score >= 70) return "green";
  if (score >= 40) return "amber";
  return "red";
}

export function csvCell(value: string | number | null | undefined): string {
  const s = String(value ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function escapeLike(value: string): string {
  return value.replace(/[%_\\]/g, (m) => `\\${m}`);
}
