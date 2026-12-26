/**
 * Colocated helpers for the lead detail page.
 * English-only date/time formatting (DD-MM-YYYY, 12-hour clock, lowercase
 * am/pm, no comma) to match the DataBrandix screenshots.
 */

export function fmtDT(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  let h = d.getHours();
  const ampm = h < 12 ? "am" : "pm";
  h = h % 12 === 0 ? 12 : h % 12;
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${dd}-${mm}-${yyyy} ${String(h).padStart(2, "0")}:${min} ${ampm}`;
}

export function fmtD(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}-${mm}-${d.getFullYear()}`;
}

/** True when a note body starts with a "[Channel]" prefix (see actions.ts). */
export function isChannelNote(body: string, channel: string): boolean {
  return body.startsWith(`[${channel}]`);
}

/** Channel encoded at the start of a note body, if any. */
export function channelOf(body: string): "WhatsApp" | "SMS" | "Email" | null {
  if (isChannelNote(body, "WhatsApp") || body.startsWith("[WhatsApp Message]")) return "WhatsApp";
  if (isChannelNote(body, "SMS")) return "SMS";
  if (isChannelNote(body, "Email")) return "Email";
  return null;
}

/**
 * Full contact channel encoded at the start of a note body, as written by
 * the Log Contact modal (new format). Check "WhatsApp Call" before
 * "WhatsApp": a "[WhatsApp Call]" body must not match the plain prefix.
 * Legacy prefixes are normalised to the current labels: "[WhatsApp]" →
 * "WhatsApp Message", "[In-person]" → "Physical Visit".
 * Returns null for bodies with no channel prefix (plain notes).
 */
export function contactChannelOf(
  body: string
):
  | "Phone Call"
  | "WhatsApp Call"
  | "WhatsApp Message"
  | "SMS"
  | "Email"
  | "Physical Visit"
  | "Note"
  | null {
  if (body.startsWith("[Phone Call]")) return "Phone Call";
  if (body.startsWith("[WhatsApp Call]")) return "WhatsApp Call";
  if (body.startsWith("[WhatsApp Message]")) return "WhatsApp Message";
  if (isChannelNote(body, "WhatsApp")) return "WhatsApp Message";
  if (isChannelNote(body, "SMS")) return "SMS";
  if (isChannelNote(body, "Email")) return "Email";
  if (body.startsWith("[Physical Visit]")) return "Physical Visit";
  if (body.startsWith("[In-person]")) return "Physical Visit";
  if (body.startsWith("[Note]")) return "Note";
  return null;
}

/** "24 Dec · 8:42 PM" — short day/month + 12-hour time (Journey panel). */
export function fmtDayMonthTime(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  let h = d.getHours();
  const ampm = h < 12 ? "AM" : "PM";
  h = h % 12 === 0 ? 12 : h % 12;
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${d.getDate()} ${months[d.getMonth()]} · ${h}:${min} ${ampm}`;
}

/** Prospects rating stored on the first line of a contact-log body. */
export function prospectsOf(body: string): string | null {
  const m = body.match(/Prospects:\s*([A-Za-z]+)/);
  return m ? m[1] : null;
}

/** Summary text stored after the first line of a contact-log body. */
export function noteSummary(body: string): string {
  const nl = body.indexOf("\n");
  if (nl >= 0) return body.slice(nl + 1).trim();
  return "";
}

/** Whole days between two dates (never negative). */
export function wholeDaysBetween(from: Date, to: Date): number {
  return Math.max(0, Math.floor((to.getTime() - from.getTime()) / 86_400_000));
}
