/**
 * Shared Log Contact helpers (pure functions — no "use client" directive,
 * so the lead-detail server actions can import this module too).
 *
 * BODY ENCODING — lead_notes has no channel / prospects / call-summary /
 * note / next-follow-up / reminder / duration columns, so a contact log is
 * stored as one body string (see
 * supabase/migrations/20261226-log-contact-parity.sql for the proposal to
 * give these their own columns):
 *
 *   [Phone Call] Prospects: Positive
 *   <note — required, free text, may span lines>
 *   Call Summary: <optional summary>          (label varies by channel:
 *     "Session Summary" for Physical Visit, "Message Summary" for
 *     WhatsApp Message / SMS, "Email Summary" for Email)
 *   Who called: Outbound         (connected Phone / WhatsApp calls only)
 *   Talk time: 12m 30s           (connected Phone / WhatsApp calls only)
 *   Info Sent via: WhatsApp, Email   (only when info was sent)
 *   Info Sent Items: <optional, only when present in a stored body>
 *   Admission Policy: <optional, Physical Visit → Admit only>
 *   Visit Scheduled: Yes                       (only when the contact
 *     moved the lead to Schedule Visit)
 *   Next Follow-up: 27-12-2026 11:00 AM
 *   Duration: 12 min            (optional)
 *   Reminder: On                (only when the reminder is on)
 *
 * Legacy rows (written before the Note / Call Summary split) have the old
 * summary as the free text after the header line; the parser returns it as
 * both Note and Call Summary, the same way the lead detail page shows it in
 * both of its Communication columns.
 */

export interface ParsedContact {
  /** Channel label as stored in the [..] prefix, e.g. "Phone Call". */
  channel: string;
  /** "positive" | "maybe" | "negative" | "declined" | "" when unknown. */
  prospects: string;
  prospectsLabel: string;
  note: string;
  summary: string;
  /** Label the summary was stored under, e.g. "Call Summary". */
  summaryLabel: string;
  /** e.g. "Outbound" — only for connected Phone / WhatsApp calls. */
  whoCalled: string;
  /** e.g. "12m 30s" — only for connected Phone / WhatsApp calls. */
  talkTime: string;
  /** e.g. "WhatsApp, Email" — only when info was sent with the contact. */
  infoSentVia: string;
  /** e.g. "Scholarship Info" — only when the stored body has the line. */
  infoSent: string;
  /** e.g. "Main Policy" — only for Physical Visit → Admit contacts. */
  admissionPolicy: string;
  /** True when the stored body carries a "Visit Scheduled: Yes" line. */
  visitScheduled: boolean;
  /** Already formatted "DD-MM-YYYY hh:mm AM", or "" when unknown. */
  nextFollowup: string;
  /** e.g. "12 min", or "" when not recorded. */
  duration: string;
  /** "On" | "Off" | "" when not recorded. */
  reminder: string;
}

const PROSPECT_LABEL_TO_VALUE: Record<string, string> = {
  Positive: "positive",
  Maybe: "maybe",
  Negative: "negative",
  Declined: "declined",
};

/** A lead_notes row is a contact log (not a plain note / system row). */
export function isContactLogRow(kind: string, body: string): boolean {
  if (kind === "call") return true;
  if (kind !== "note") return false;
  return /^\[[^\]\n]+\]/.test(body);
}

/** Summary label for a channel (DataBrandix screenshots 3–5). */
export function summaryLabelForChannel(channelLabel: string): string {
  if (channelLabel === "Physical Visit" || channelLabel === "In-person") return "Session Summary";
  if (channelLabel === "WhatsApp Message" || channelLabel === "SMS") return "Message Summary";
  if (channelLabel === "Email") return "Email Summary";
  return "Call Summary";
}

export function buildContactBody(input: {
  channelLabel: string;
  prospectsLabel: string;
  note: string;
  summary: string;
  nextFollowupLabel: string;
  durationMinutes: string;
  reminderOn: boolean;
  /** Defaults to summaryLabelForChannel(channelLabel). */
  summaryLabel?: string;
  /** Connected Phone / WhatsApp calls only: "Outbound" | "Inbound". */
  whoCalled?: string;
  /** Connected Phone / WhatsApp calls only, pre-formatted e.g. "12m 30s". */
  talkTime?: string;
  /** e.g. "WhatsApp, Email" — from the More details checkboxes. */
  infoSentVia?: string;
  /** e.g. "Admission Form, Brochure" — from the More details pills. */
  infoSentItems?: string;
  /** Physical Visit → Admit only. */
  admissionPolicy?: string;
  /** True when this contact moved the lead to Schedule Visit. */
  visitScheduled?: boolean;
}): string {
  const lines = [
    `[${input.channelLabel}] Prospects: ${input.prospectsLabel}`,
    input.note.trim(),
  ];
  if (input.summary.trim()) {
    lines.push(`${input.summaryLabel ?? summaryLabelForChannel(input.channelLabel)}: ${input.summary.trim()}`);
  }
  if (input.whoCalled?.trim()) lines.push(`Who called: ${input.whoCalled.trim()}`);
  if (input.talkTime?.trim()) lines.push(`Talk time: ${input.talkTime.trim()}`);
  if (input.infoSentVia?.trim()) lines.push(`Info Sent via: ${input.infoSentVia.trim()}`);
  if (input.infoSentItems?.trim()) lines.push(`Info Sent Items: ${input.infoSentItems.trim()}`);
  if (input.admissionPolicy?.trim()) lines.push(`Admission Policy: ${input.admissionPolicy.trim()}`);
  if (input.visitScheduled) lines.push("Visit Scheduled: Yes");
  if (input.nextFollowupLabel) lines.push(`Next Follow-up: ${input.nextFollowupLabel}`);
  if (input.durationMinutes.trim()) lines.push(`Duration: ${input.durationMinutes.trim()} min`);
  if (input.reminderOn) lines.push("Reminder: On");
  return lines.join("\n");
}

export function parseContactBody(body: string): ParsedContact {
  const lines = body.split("\n");
  const header = lines[0] ?? "";
  const m = header.match(/^\[([^\]]+)\]\s*Prospects:\s*(.+?)\s*$/);
  const channel = m ? m[1] : "";
  const prospectsLabel = m ? m[2] : "";
  let summary = "";
  let summaryLabel = "";
  let whoCalled = "";
  let talkTime = "";
  let infoSentVia = "";
  let infoSent = "";
  let admissionPolicy = "";
  let visitScheduled = false;
  let nextFollowup = "";
  let duration = "";
  let reminder = "";
  const rest: string[] = [];
  const SUMMARY_PREFIXES = ["Call Summary: ", "Session Summary: ", "Message Summary: ", "Email Summary: "];
  for (const line of lines.slice(1)) {
    const summaryPrefix = SUMMARY_PREFIXES.find((p) => line.startsWith(p));
    if (summaryPrefix) {
      summary = line.slice(summaryPrefix.length);
      summaryLabel = summaryPrefix.slice(0, -2);
    } else if (line.startsWith("Who called: ")) whoCalled = line.slice("Who called: ".length);
    else if (line.startsWith("Talk time: ")) talkTime = line.slice("Talk time: ".length);
    else if (line.startsWith("Info Sent via: ")) infoSentVia = line.slice("Info Sent via: ".length);
    else if (line.startsWith("Info Sent Items: ")) infoSent = line.slice("Info Sent Items: ".length);
    else if (line.startsWith("Admission Policy: ")) admissionPolicy = line.slice("Admission Policy: ".length);
    else if (line === "Visit Scheduled: Yes") visitScheduled = true;
    else if (line.startsWith("Next Follow-up: ")) nextFollowup = line.slice("Next Follow-up: ".length);
    else if (line.startsWith("Duration: ")) duration = line.slice("Duration: ".length);
    else if (line.startsWith("Reminder: ")) reminder = line.slice("Reminder: ".length);
    else rest.push(line);
  }
  const note = rest.join("\n").trim();
  // Legacy rows: the free text was the old summary — show it as both.
  if (!summary && note) {
    summary = note;
    summaryLabel = summaryLabelForChannel(channel);
  }
  if (!summaryLabel) summaryLabel = summaryLabelForChannel(channel);
  return {
    channel,
    prospects: PROSPECT_LABEL_TO_VALUE[prospectsLabel] ?? "",
    prospectsLabel,
    note,
    summary,
    summaryLabel,
    whoCalled,
    talkTime,
    infoSentVia,
    infoSent,
    admissionPolicy,
    visitScheduled,
    nextFollowup,
    duration,
    reminder,
  };
}

/* ------------------------------------------------------------------ */
/* Dates — English, DD-MM-YYYY, 12-hour clock (as on the detail page)  */
/* ------------------------------------------------------------------ */

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatDateDMY(d: Date): string {
  return `${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${d.getFullYear()}`;
}

/** "3:12 PM" — no leading zero on the hour (as in the DataBrandix header). */
function formatTime12(d: Date): string {
  let h = d.getHours();
  const ampm = h < 12 ? "AM" : "PM";
  h = h % 12 === 0 ? 12 : h % 12;
  return `${h}:${pad2(d.getMinutes())} ${ampm}`;
}

/** "03:12 PM" — padded hour (as in the CRM's detail-page formatter). */
function formatTime12Padded(d: Date): string {
  let h = d.getHours();
  const ampm = h < 12 ? "AM" : "PM";
  h = h % 12 === 0 ? 12 : h % 12;
  return `${pad2(h)}:${pad2(d.getMinutes())} ${ampm}`;
}

/** "25-12-2026 03:12 PM" (no comma, as in the DataBrandix contact list). */
export function formatDateTimeNoComma(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return `${formatDateDMY(d)} ${formatTime12Padded(d)}`;
}

/** "Today · 3:12 PM" / "Yesterday · 3:12 PM" / "25-12-2026 · 3:12 PM". */
export function relativeLastContact(value: string | null | undefined): string {
  if (!value) return "No previous contact";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const now = new Date();
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diffDays = Math.round((startOf(now) - startOf(d)) / 86400000);
  if (diffDays === 0) return `Today · ${formatTime12(d)}`;
  if (diffDays === 1) return `Yesterday · ${formatTime12(d)}`;
  return `${formatDateDMY(d)} · ${formatTime12(d)}`;
}

/** "1mo" / "5d" / "3h" / "Just now" since the lead was created. */
export function leadAgeLabel(createdAt: string | null | undefined): string {
  if (!createdAt) return "—";
  const created = new Date(createdAt);
  if (Number.isNaN(created.getTime())) return "—";
  const ms = Date.now() - created.getTime();
  if (ms < 0) return "0d";
  const days = Math.floor(ms / 86400000);
  if (days >= 30) return `${Math.floor(days / 30)}mo`;
  if (days >= 1) return `${days}d`;
  const hours = Math.floor(ms / 3600000);
  if (hours >= 1) return `${hours}h`;
  return "Just now";
}

/** First + last initials, e.g. "MH" — first two letters for a single word. */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
