// Shared helpers for the Visit / Seat Booking / Walk-in pages.
// English labels, DD-MM-YYYY dates, 12-hour times, English digits.
// NOTE: the shared src/lib/format.ts formats in Bengali digits, so these
// pages use the local formatters below instead.
import Link from "next/link";

const TZ = "Asia/Dhaka";

export const CAMPUS_EN: Record<string, string> = {
  mohakhali: "Mohakhali",
  panthapath: "Panthapath",
  uttara: "Uttara",
};

export const CAMPUS_OPTIONS = ["mohakhali", "panthapath", "uttara"] as const;

/** DB visits.status values -> English display labels. */
export const VISIT_STATUS_LABELS: Record<string, string> = {
  upcoming: "Scheduled",
  due: "Due Today",
  visited: "Visited",
  admitted: "Admitted",
  no_show: "No Show",
  rescheduled: "Rescheduled",
};

export type PillTone = "green" | "red" | "amber" | "blue" | "slate" | "purple";

export const VISIT_STATUS_TONES: Record<string, PillTone> = {
  upcoming: "blue",
  due: "amber",
  visited: "green",
  admitted: "green",
  no_show: "red",
  rescheduled: "purple",
};

export const SEAT_STATUS_LABELS: Record<string, string> = {
  waiting: "Waiting",
  ready: "Ready",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const SEAT_STATUS_TONES: Record<string, PillTone> = {
  waiting: "amber",
  ready: "blue",
  completed: "green",
  cancelled: "red",
};

/** Walk-in display status, derived from the visits row (+ seat booking). */
export type WalkinStatus =
  | "waiting"
  | "visited"
  | "admitted"
  | "no_show"
  | "booked"
  | "scheduled"
  | "handed_back";

export function walkinStatus(visitStatus: string, hasBooking: boolean): WalkinStatus {
  if (visitStatus === "admitted") return "admitted";
  if (visitStatus === "visited") return "visited";
  if (visitStatus === "no_show") return "no_show";
  if (visitStatus === "rescheduled") return "scheduled";
  // A visit that is still open (upcoming/due) with a seat booking is "Booked".
  if (hasBooking) return "booked";
  return "waiting";
}

export const WALKIN_STATUS_LABELS: Record<WalkinStatus, string> = {
  waiting: "Waiting",
  visited: "Visited",
  admitted: "Admitted",
  no_show: "No Show",
  booked: "Booked",
  scheduled: "Scheduled",
  handed_back: "Handed Back",
};

export const WALKIN_STATUS_TONES: Record<WalkinStatus, PillTone> = {
  waiting: "amber",
  visited: "blue",
  admitted: "green",
  no_show: "red",
  booked: "purple",
  scheduled: "slate",
  handed_back: "amber",
};

/* ---------------- Dates & money (Asia/Dhaka, English) ---------------- */

interface DhakaParts {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
  dayPeriod: string;
}

function dhakaParts(date: Date): DhakaParts {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
  const out: Record<string, string> = {};
  for (const p of fmt.formatToParts(date)) out[p.type] = p.value;
  return {
    year: out.year,
    month: out.month,
    day: out.day,
    hour: out.hour,
    minute: out.minute,
    dayPeriod: out.dayPeriod,
  };
}

/** "2026-12-25T06:30:00Z" -> "25-12-2026 12:30 PM" */
export function fmtDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const p = dhakaParts(d);
  return `${p.day}-${p.month}-${p.year} ${p.hour}:${p.minute} ${p.dayPeriod}`;
}

/** "2026-12-25T06:30:00Z" -> "25-12-2026" */
export function fmtDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const p = dhakaParts(d);
  return `${p.day}-${p.month}-${p.year}`;
}

/** "2026-12-25T06:30:00Z" -> "12:30 PM" */
export function fmtTime(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const p = dhakaParts(d);
  return `${p.hour}:${p.minute} ${p.dayPeriod}`;
}

/** 12500 -> "৳12,500" (English digits). */
export function fmtMoney(n: number): string {
  return "৳" + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** Today in Dhaka, "YYYY-MM-DD". */
export function dhakaToday(): string {
  const p = dhakaParts(new Date());
  return `${p.year}-${p.month}-${p.day}`;
}

/** Date part of a timestamp in Dhaka, "YYYY-MM-DD". */
export function dhakaDateOf(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const p = dhakaParts(d);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Current time in Dhaka, "HH:MM" (24-hour, for <input type="time">). */
export function dhakaNowTime(): string {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return fmt.format(new Date());
}

/** "December 25, 2026" in Dhaka. */
export function todayLong(): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date());
}

/** Follow-up status derived from a lead's next_followup_at. */
export function followupStatus(nextFollowupAt: string | null | undefined): {
  label: string;
  tone: PillTone;
} {
  if (!nextFollowupAt) return { label: "No follow-up", tone: "amber" };
  const d = dhakaDateOf(nextFollowupAt);
  const today = dhakaToday();
  if (!d) return { label: "No follow-up", tone: "amber" };
  if (d < today) return { label: "Overdue", tone: "red" };
  if (d === today) return { label: "Due Today", tone: "amber" };
  return { label: "Scheduled", tone: "blue" };
}

/* ---------------- Links, pills, pagination ---------------- */

export function buildHref(
  base: string,
  params: Record<string, string | undefined>
): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") sp.set(k, v);
  }
  const qs = sp.toString();
  return qs ? `${base}?${qs}` : base;
}

export function Pill({
  href,
  active,
  label,
  count,
}: {
  href: string;
  active: boolean;
  label: string;
  count: number;
}) {
  return (
    <Link
      href={href}
      className={`text-sm font-semibold rounded-full px-3 py-1.5 whitespace-nowrap ${
        active ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
      }`}
    >
      {label}{" "}
      <span className={active ? "opacity-80" : "text-slate-500"}>{count}</span>
    </Link>
  );
}

export function Pagination({
  base,
  params,
  page,
  perPage,
  total,
}: {
  base: string;
  params: Record<string, string | undefined>;
  page: number;
  perPage: number;
  total: number;
}) {
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const safePage = Math.min(page, totalPages);
  const start = total === 0 ? 0 : (safePage - 1) * perPage + 1;
  const end = Math.min(total, safePage * perPage);
  const hrefFor = (p: number, pp?: number) =>
    buildHref(base, { ...params, page: String(p), per_page: String(pp ?? perPage) });
  const disabledCls = "pointer-events-none opacity-40";
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-1.5 text-sm">
        <span className="text-slate-600">Show</span>
        {[10, 25, 50, 100].map((n) => (
          <Link
            key={n}
            href={hrefFor(1, n)}
            className={`rounded-lg px-2 py-1 font-semibold ${
              perPage === n ? "bg-blue-600 text-white" : "bg-slate-100 hover:bg-slate-200"
            }`}
          >
            {n}
          </Link>
        ))}
        <span className="text-slate-600">entries</span>
      </div>
      <p className="text-sm text-slate-600">
        Showing {start} to {end} of {total} entries
      </p>
      <div className="flex gap-2">
        <Link
          href={hrefFor(Math.max(1, safePage - 1))}
          aria-disabled={safePage <= 1}
          className={`rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold ${safePage <= 1 ? disabledCls : ""}`}
        >
          Previous
        </Link>
        <Link
          href={hrefFor(Math.min(totalPages, safePage + 1))}
          aria-disabled={safePage >= totalPages}
          className={`rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold ${safePage >= totalPages ? disabledCls : ""}`}
        >
          Next
        </Link>
      </div>
    </div>
  );
}

/* ---------------- Buttons (DataBrandix blue) ---------------- */

export const btnBlue =
  "inline-block bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl px-4 py-2.5 text-center text-sm disabled:opacity-60";
export const btnWhite =
  "inline-block bg-white border border-slate-300 font-semibold rounded-xl px-4 py-2.5 text-center text-sm";
export const btnGreen =
  "inline-block bg-green-600 hover:bg-green-700 text-white font-semibold rounded-xl px-3 py-2 text-center text-sm";
