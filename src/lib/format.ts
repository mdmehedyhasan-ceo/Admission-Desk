// One place for all money/number formatting so the whole app stays
// consistent (Bengali digits everywhere, same as the IDS app).

const BN_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];

export function toBnDigits(value: string | number): string {
  return String(value).replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]);
}

/** 687000 -> "৳৬,৮৭,০০০" */
export function formatBDT(amount: number): string {
  const grouped = Math.round(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return "৳" + toBnDigits(grouped);
}

/** 2000 -> "২,০০০" */
export function formatNumber(n: number): string {
  return toBnDigits(n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ","));
}

/** "2026-12-05" -> "৫ ডিসেম্বর, ২০২৬" */
const BN_MONTHS = [
  "জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন",
  "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর",
];

export function formatDateBn(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  return `${toBnDigits(d)} ${BN_MONTHS[m - 1]}, ${toBnDigits(y)}`;
}

/** "2026-12-05T14:30:00" -> "৫ ডিসেম্বর, ২০২৬, দুপুর ২:৩০" */
export function formatDateTimeBn(value: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const datePart = `${toBnDigits(d.getDate())} ${BN_MONTHS[d.getMonth()]}, ${toBnDigits(d.getFullYear())}`;
  let h = d.getHours();
  const m = d.getMinutes();
  const ampm = h < 12 ? "সকাল" : h < 15 ? "দুপুর" : h < 18 ? "বিকাল" : "সন্ধ্যা";
  h = h % 12 === 0 ? 12 : h % 12;
  return `${datePart}, ${ampm} ${toBnDigits(h)}:${toBnDigits(String(m).padStart(2, "0"))}`;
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
