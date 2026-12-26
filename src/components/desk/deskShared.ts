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
 *
 * TIMEZONE — Asia/Dhaka (UTC+6, no DST). The Vercel servers run UTC,
 * so every "today" / range bound below is derived from the Dhaka
 * calendar date, not the server-local date: a Dhaka midnight is stored
 * as the UTC instant 18:00Z the previous day, and startTs / endTs carry
 * an explicit +06:00 offset so Postgres compares against Dhaka wall
 * time. `start` / `end` are always Dhaka-midnight UTC instants, exactly
 * 24h apart, so day arithmetic stays exact.
 *
 * MEMBER SCOPE — DeskProps.member (the TL Desk's ?show=<authId>
 * selection, src/app/(app)/tl-desk/page.tsx). When member is set, the
 * funnel / sources / trend cohort is that member's leads only
 * (owner_id = member.id); when absent, the teamScope rule is unchanged
 * (teamScope = whole team, otherwise the session user).
 */

export interface DeskMember {
  id: string;
  name: string;
  role?: string;
}

export interface DeskProps {
  session: SessionUser;
  teamScope: boolean;
  sp: Record<string, string | string[] | undefined>;
  /** TL Desk member selection; absent = no member scoping. */
  member?: DeskMember | null;
}

export type DeskRangeKey = "today" | "period" | "dates";

export interface DeskRange {
  drange: DeskRangeKey;
  /** Inclusive Dhaka dates, as Dhaka-midnight UTC instants. */
  start: Date;
  end: Date;
  startISO: string; // YYYY-MM-DD (Dhaka)
  endISO: string;
  startTs: string; // YYYY-MM-DDT00:00:00+06:00 (Dhaka midnight)
  endTs: string; // YYYY-MM-DDT23:59:59+06:00 (end of the Dhaka day)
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

/* ---------------- Asia/Dhaka helpers (UTC+6, no DST) ---------------- */

export const DHAKA_TZ = "Asia/Dhaka";
/** Fixed UTC offset for Asia/Dhaka (Bangladesh has no DST). */
export const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

/** Dhaka calendar parts (year / 1-based month / day) of an instant. */
export function dhakaParts(d: Date): { y: number; m: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: DHAKA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (t: Intl.DateTimeFormatPart["type"]) =>
    Number(parts.find((x) => x.type === t)?.value ?? 0);
  return { y: get("year"), m: get("month"), day: get("day") };
}

/** "YYYY-MM-DD" Dhaka date of an instant. */
export function dhakaDateISO(d: Date): string {
  const { y, m, day } = dhakaParts(d);
  return `${y}-${pad2(m)}-${pad2(day)}`;
}

/** Dhaka wall-clock time (24-hour hour, minute) of an instant. */
export function dhakaClock(d: Date): { hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: DHAKA_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const get = (t: Intl.DateTimeFormatPart["type"]) =>
    Number(parts.find((x) => x.type === t)?.value ?? 0);
  return { hour: get("hour"), minute: get("minute") };
}

/** UTC instant of Dhaka midnight starting the given Dhaka date
    (m is 1-based). Date.UTC rolls month 12 over to January, so the
    next-month call works for December. */
export function dhakaMidnightUTC(y: number, m: number, d: number): Date {
  return new Date(Date.UTC(y, m - 1, d) - DHAKA_OFFSET_MS);
}

/** Start of the Dhaka day containing the instant, as a UTC instant. */
export function dhakaStartOfDay(d: Date): Date {
  const { y, m, day } = dhakaParts(d);
  return dhakaMidnightUTC(y, m, day);
}

/** Whole-day index of a timestamp's Dhaka date relative to a
    Dhaka-midnight range start; -1 when unparseable. */
export function dhakaDayIndex(iso: string, rangeStart: Date): number {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return -1;
  return Math.round(
    (dhakaStartOfDay(d).getTime() - rangeStart.getTime()) / 86400000
  );
}

/** "YYYY-MM-DDT00:00:00+06:00" — a Dhaka-midnight bound for Postgres
    timestamptz comparisons (a naive "T00:00:00" would be read as UTC
    midnight, 6 hours late). */
export function dhakaDayStartTs(isoDate: string): string {
  return `${isoDate}T00:00:00+06:00`;
}

/** "YYYY-MM-DDT23:59:59+06:00" — end of a Dhaka day, inclusive. */
export function dhakaDayEndTs(isoDate: string): string {
  return `${isoDate}T23:59:59+06:00`;
}

export function fmtDMY(d: Date): string {
  const { y, m, day } = dhakaParts(d);
  return `${pad2(day)}-${pad2(m)}-${y}`;
}

function isoOf(d: Date): string {
  return dhakaDateISO(d);
}

/** Dhaka start-of-day (see dhakaStartOfDay). */
function startOfDay(d: Date): Date {
  return dhakaStartOfDay(d);
}

/** Whole days later; exact because Dhaka-midnight instants are always
    24h apart (no DST). */
function addDays(d: Date, n: number): Date {
  return new Date(d.getTime() + n * 86400000);
}

/** Parse "DD-MM-YYYY" strictly; the Dhaka-midnight UTC instant of
    that Dhaka date, or null when malformed or not a real date. */
export function parseDMY(value: string): Date | null {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(value.trim());
  if (!m) return null;
  const y = Number(m[3]);
  const mo = Number(m[2]);
  const d = Number(m[1]);
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== mo - 1 ||
    check.getUTCDate() !== d
  ) {
    return null;
  }
  return dhakaMidnightUTC(y, mo, d);
}

export function parseDeskRange(sp: DeskProps["sp"]): DeskRange {
  const raw = firstParam(sp, "drange");
  const drange: DeskRangeKey =
    raw === "today" || raw === "dates" ? raw : "period";
  const today = dhakaStartOfDay(new Date());
  const { y, m } = dhakaParts(today);
  const monthStart = dhakaMidnightUTC(y, m, 1);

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
    startTs: dhakaDayStartTs(isoOf(start)),
    endTs: dhakaDayEndTs(isoOf(end)),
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
    "show",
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
