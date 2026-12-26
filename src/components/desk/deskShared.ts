import type { SessionUser } from "@/lib/auth";

/**
 * Shared helpers for the My Admission Desk funnel / sources / trend
 * sections (§5–§7). All three components read the SAME search params, so
 * the range and the filters mean the same thing in each of them.
 *
 * Search params (exact keys):
 *   drange   today | period | dates            (default: period)
 *   dfrom / dto  DD-MM-YYYY, only when drange=dates
 *   dsource / dprogram / dlevel / dstage / dcampus  filter values, or
 *     "all" / absent = no filter
 *   dsrctab  source | program | campus         (DeskSources tab)
 *   dtrend   weekly | monthly                  (DeskTrend tab)
 *
 * Date rules:
 * - "period" = the 1st of the current month up to today.
 * - "today"  = today only.
 * - "dates"  = dfrom–dto as typed; an invalid or missing date falls back
 *   to the period range, a reversed range is swapped, and an end date in
 *   the future is clamped to today.
 * - The previous period is the same number of days immediately before
 *   the selected range (used for the "vs previous period" deltas).
 * - "Assigned" means leads whose created_at falls in the range. The
 *   leads table has no separate assigned_at column, so created_at is the
 *   proxy for the assignment date.
 * - Walk-in leads (source = walk_in) are never counted here — the
 *   DataBrandix note on this section says "Walk-ins are not counted
 *   here" — so walk_in is excluded from every cohort and is not offered
 *   as a source-filter option.
 */

export interface DeskProps {
  session: SessionUser;
  teamScope: boolean;
  sp: Record<string, string | string[] | undefined>;
}

export type DeskRangeKey = "today" | "period" | "dates";

export interface DeskRange {
  drange: DeskRangeKey;
  /** Inclusive local dates. */
  start: Date;
  end: Date;
  startISO: string; // YYYY-MM-DD
  endISO: string;
  startTs: string; // YYYY-MM-DDT00:00:00
  endTs: string; // YYYY-MM-DDT23:59:59
  days: number; // inclusive day count
  label: string; // "01-12-2026 – 26-12-2026"
  dayLabel: string; // "26 days"
  prevStart: Date;
  prevEnd: Date;
  prevStartISO: string;
  prevEndISO: string;
  prevLabel: string;
  dfrom: string; // DD-MM-YYYY (echoed back into the Dates inputs)
  dto: string;
}

export interface DeskFilters {
  dsource: string;
  dprogram: string;
  dlevel: string;
  dstage: string;
  dcampus: string;
}

export function firstParam(
  sp: Record<string, string | string[] | undefined>,
  key: string
): string {
  const v = sp[key];
  if (Array.isArray(v)) return v[0] ?? "";
  return v ?? "";
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function fmtDMY(d: Date): string {
  return `${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${d.getFullYear()}`;
}

function isoOf(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function addDays(d: Date, n: number): Date {
  const c = new Date(d);
  c.setDate(c.getDate() + n);
  return c;
}

/** Parse "DD-MM-YYYY" strictly; null when malformed or not a real date. */
export function parseDMY(value: string): Date | null {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(value.trim());
  if (!m) return null;
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  if (
    d.getFullYear() !== Number(m[3]) ||
    d.getMonth() !== Number(m[2]) - 1 ||
    d.getDate() !== Number(m[1])
  ) {
    return null;
  }
  return d;
}

export function parseDeskRange(sp: DeskProps["sp"]): DeskRange {
  const raw = firstParam(sp, "drange");
  const drange: DeskRangeKey =
    raw === "today" || raw === "dates" ? raw : "period";
  const today = startOfDay(new Date());
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);

  let start: Date;
  let end: Date;
  if (drange === "today") {
    start = today;
    end = today;
  } else if (drange === "dates") {
    const from = parseDMY(firstParam(sp, "dfrom"));
    const to = parseDMY(firstParam(sp, "dto"));
    if (from && to) {
      start = from;
      end = to;
      if (start.getTime() > end.getTime()) [start, end] = [end, start];
    } else {
      // Invalid / missing dates: fall back to the current-month period.
      start = monthStart;
      end = today;
    }
    if (end.getTime() > today.getTime()) end = today;
    if (start.getTime() > today.getTime()) start = today;
  } else {
    start = monthStart;
    end = today;
  }

  const days =
    Math.round((startOfDay(end).getTime() - startOfDay(start).getTime()) / 86400000) + 1;
  const prevEnd = addDays(start, -1);
  const prevStart = addDays(prevEnd, -(days - 1));

  return {
    drange,
    start,
    end,
    startISO: isoOf(start),
    endISO: isoOf(end),
    startTs: `${isoOf(start)}T00:00:00`,
    endTs: `${isoOf(end)}T23:59:59`,
    days,
    label: `${fmtDMY(start)} – ${fmtDMY(end)}`,
    dayLabel: `${days} day${days === 1 ? "" : "s"}`,
    prevStart,
    prevEnd,
    prevStartISO: isoOf(prevStart),
    prevEndISO: isoOf(prevEnd),
    prevLabel: `${fmtDMY(prevStart)} – ${fmtDMY(prevEnd)}`,
    dfrom: fmtDMY(start),
    dto: fmtDMY(end),
  };
}

export function parseDeskFilters(sp: DeskProps["sp"]): DeskFilters {
  const clean = (key: string) => {
    const v = firstParam(sp, key).trim();
    return v === "" || v.toLowerCase() === "all" ? "" : v;
  };
  return {
    dsource: clean("dsource"),
    dprogram: clean("dprogram"),
    dlevel: clean("dlevel"),
    dstage: clean("dstage"),
    dcampus: clean("dcampus"),
  };
}

/**
 * Build a query-only href ("?...") that keeps every param the page
 * already has and applies the overrides. Empty-string overrides drop
 * the key. The host page's path is preserved because the href has no
 * path. Desk params plus the page's own range/tab/dview/dtab are kept,
 * so clicking a desk tab never resets the dashboard's range or tab.
 */
export function deskHref(
  sp: DeskProps["sp"],
  overrides: Record<string, string | undefined>
): string {
  const keys = [
    "range",
    "tab",
    "dview",
    "dtab",
    "drange",
    "dfrom",
    "dto",
    "dsource",
    "dprogram",
    "dlevel",
    "dstage",
    "dcampus",
    "dsrctab",
    "dtrend",
  ];
  const params = new URLSearchParams();
  for (const k of keys) {
    const v = k in overrides ? overrides[k] : firstParam(sp, k);
    if (v) params.set(k, v);
  }
  const q = params.toString();
  return q ? `?${q}` : "?";
}

/** "All" + the distinct values, in first-seen order, blanks dropped. */
export function distinctOptions(values: (string | null | undefined)[]): string[] {
  const seen = new Set<string>();
  for (const v of values) {
    const t = (v ?? "").trim();
    if (t && !seen.has(t)) seen.add(t);
  }
  return [...seen];
}

export function capitalize(value: string): string {
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function fmtPct(numerator: number, denominator: number): string {
  if (denominator <= 0) return "—";
  return `${((numerator / denominator) * 100).toFixed(1)}%`;
}

export function fmtRate(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return (numerator / denominator) * 100;
}

/** "+3" / "−2" / "±0" for a count delta vs the previous period. */
export function fmtDelta(n: number): string {
  if (n === 0) return "±0";
  return n > 0 ? `+${n}` : `−${Math.abs(n)}`;
}

/** "+2.4 pts" / "−1.0 pts" / "±0.0 pts" for a percentage-point delta. */
export function fmtDeltaPts(n: number): string {
  if (n === 0) return "±0.0 pts";
  const sign = n > 0 ? "+" : "−";
  return `${sign}${Math.abs(n).toFixed(1)} pts`;
}

/** "+1.5 days" / "−2.0 days" for a median-days delta. */
export function fmtDeltaDays(n: number): string {
  if (n === 0) return "±0.0 days";
  const sign = n > 0 ? "+" : "−";
  return `${sign}${Math.abs(n).toFixed(1)} days`;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Whole days between two timestamps (date part only). */
export function wholeDaysBetween(fromIso: string, toIso: string): number {
  const a = startOfDay(new Date(fromIso)).getTime();
  const b = startOfDay(new Date(toIso)).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.max(0, Math.round((b - a) / 86400000));
}
