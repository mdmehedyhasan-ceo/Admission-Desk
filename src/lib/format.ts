// One place for all money/number/date formatting so the whole app stays
// consistent. Currency uses the taka symbol (৳) with Western digits;
// dates are DD-MM-YYYY with 12-hour times.

/** 12500 -> "৳12,500" (Western digits) */
export function formatMoney(amount: number): string {
  const grouped = Math.round(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return "৳" + grouped;
}

/** Normalise a Bangladeshi mobile number to 01XXXXXXXXX (11 digits). */
export function normaliseMobile(input: string): string {
  const digits = input.replace(/[^0-9]/g, "");
  if (digits.length === 11 && digits.startsWith("01")) return digits;
  if (digits.length === 13 && digits.startsWith("8801")) return "0" + digits.slice(3);
  if (digits.length === 10 && digits.startsWith("1")) return "0" + digits;
  return digits;
}

export function isValidMobile(input: string): boolean {
  return /^01[3-9]\d{8}$/.test(normaliseMobile(input));
}

export function isValidPassword(pw: string): boolean {
  return pw.length >= 8 && /[A-Za-z]/.test(pw) && /[0-9]/.test(pw);
}

/** Phone digits used as the dedupe key (same rule as the CRM extension). */
export function phoneDedupeKey(input: string): string {
  const digits = input.replace(/[^0-9]/g, "");
  if (digits.length === 13 && digits.startsWith("8801")) return "0" + digits.slice(3);
  return digits;
}

/* ---------------- English date/time helpers (new code uses these) ---------------- */

function toDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function time12h(d: Date): string {
  let h = d.getHours();
  const ampm = h < 12 ? "AM" : "PM";
  h = h % 12 === 0 ? 12 : h % 12;
  return `${pad(h)}:${pad(d.getMinutes())} ${ampm}`;
}

/** "2026-12-25" / ISO timestamp -> "25-12-2026" */
export function formatDate(value: string | Date | null | undefined): string {
  const d = toDate(value);
  if (!d) return "—";
  return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`;
}

/** ISO timestamp -> "25-12-2026 11:00 AM" */
export function formatDateTime(value: string | Date | null | undefined): string {
  const d = toDate(value);
  if (!d) return "—";
  return `${formatDate(d)} ${time12h(d)}`;
}

/** ISO timestamp -> "11:00 AM" */
export function formatTime(value: string | Date | null | undefined): string {
  const d = toDate(value);
  if (!d) return "—";
  return time12h(d);
}

/** ISO timestamp -> "Today" / "Yesterday" / "2 days ago" (calendar days). */
export function formatRelative(value: string | Date | null | undefined): string {
  const d = toDate(value);
  if (!d) return "—";
  const now = new Date();
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate());
  const diffDays = Math.round(
    (startOf(now).getTime() - startOf(d).getTime()) / 86400000
  );
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays > 1) return `${diffDays} days ago`;
  if (diffDays === -1) return "Tomorrow";
  return `in ${-diffDays} days`;
}
