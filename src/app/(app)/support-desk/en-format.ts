// English-only formatting helpers for the DataBrandix-style pages.
// The shared lib/format.ts renders Bengali digits; these pages must stay
// English-only, so dates are DD-MM-YYYY, times are 12-hour and money uses
// English digits with the ৳ symbol. Times/dates are shown in Asia/Dhaka.

const DH = "Asia/Dhaka";

function parts(value: string | Date): Intl.DateTimeFormatPart[] {
  const d = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: DH,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(d);
}

function pick(p: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPart["type"]): string {
  return p.find((x) => x.type === type)?.value ?? "";
}

/** "2026-12-25" or ISO timestamp -> "25-12-2026". */
export function fmtDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value.length === 10 ? value + "T00:00:00" : value);
  if (Number.isNaN(d.getTime())) return value;
  const p = parts(d);
  return `${pick(p, "day")}-${pick(p, "month")}-${pick(p, "year")}`;
}

/** ISO timestamp -> "25-12-2026, 11:00 AM". */
export function fmtDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const p = parts(d);
  return `${pick(p, "day")}-${pick(p, "month")}-${pick(p, "year")}, ${pick(p, "hour")}:${pick(p, "minute")} ${pick(p, "dayPeriod")}`;
}

/** "07:00:00" / "07:00" -> "7:00 AM". */
export function fmtTime12(value: string | null | undefined): string {
  if (!value) return "—";
  const m = value.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return value;
  let h = Number(m[1]);
  const min = m[2];
  const ap = h >= 12 ? "PM" : "AM";
  h = h % 12 === 0 ? 12 : h % 12;
  return `${h}:${min} ${ap}`;
}

/** 12500 -> "৳12,500" (English digits). */
export function fmtBDT(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return "—";
  return "৳" + Math.round(amount).toLocaleString("en-US");
}

/** 1234 -> "1,234". */
export function fmtNum(n: number): string {
  return n.toLocaleString("en-US");
}

/** Today in Asia/Dhaka as "YYYY-MM-DD". */
export function todayDhaka(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: DH }).format(new Date());
}

/** "YYYY-MM-DD" plus N days -> "YYYY-MM-DD". */
export function addDays(iso: string, days: number): string {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** "2026-12" -> "December 2026". */
export function fmtMonthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  if (!y || !m) return month;
  return new Date(y, m - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

/** "2026-12-01".."2026-12-31" for a "YYYY-MM" month. */
export function monthRange(month: string): { start: string; end: string } {
  const [y, m] = month.split("-").map(Number);
  const start = `${month}-01`;
  const last = new Date(y, m, 0).getDate();
  return { start, end: `${month}-${String(last).padStart(2, "0")}` };
}

/** Blue primary button (DataBrandix-style). Shared ui.tsx btnPrimary is purple. */
export const btnBlue =
  "inline-block bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl px-4 py-2.5 text-sm text-center disabled:opacity-60";

export const btnBlueSmall =
  "inline-block bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg px-3 py-1.5 text-xs text-center disabled:opacity-60";

export const btnGhostSmall =
  "inline-block bg-white border border-slate-300 font-semibold rounded-lg px-3 py-1.5 text-xs text-center";
