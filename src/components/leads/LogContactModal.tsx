"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { LeadStage } from "@/lib/types";
import { LOST_REASONS } from "@/lib/constants";
import {
  getLogContactContext,
  logContact,
  changeStageDetail,
  markAsLost,
  setFollowUp,
  reassignOfficer,
  scheduleVisit,
  type LeadDetailActionResult,
  type LogContactContext,
  type LogContactHistoryRow,
} from "@/app/(app)/leads/[id]/actions";
import { STAGE_EN_LABELS } from "@/app/(app)/leads/[id]/stage-labels";
import {
  formatDateTimeNoComma,
  initialsOf,
  leadAgeLabel,
  parseContactBody,
  relativeLastContact,
} from "./log-contact-format";

/* ------------------------------------------------------------------ */
/* Shared bits                                                         */
/* ------------------------------------------------------------------ */

const STAGE_OPTIONS: { value: LeadStage; label: string }[] = [
  { value: "new_lead", label: "New Lead" },
  { value: "in_contact", label: "Stay In Contact" },
  { value: "hot_call", label: "Hot Call" },
  { value: "visit_scheduled", label: "Schedule Visit" },
  { value: "visited", label: "Visited" },
  // No "admitted" here on purpose: Change Stage offers no admission-policy
  // choice, so admitting is only via Log Contact → Physical Visit →
  // Sudden Walk-in Visit → Admit (policy required). changeStageDetail
  // rejects stage "admitted" server-side as well.
  { value: "rejected_lost", label: "Lost" },
];

const CAMPUSES = [
  { value: "panthapath", label: "Panthapath" },
  { value: "mohakhali", label: "Mohakhali" },
  { value: "uttara", label: "Uttara" },
];

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Tomorrow, for the Schedule Visit handover prefill (deep dive §3.3). */
function tomorrowISO(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const inputCls = "w-full rounded-xl border border-slate-300 px-3 py-2.5 bg-white text-sm";
const labelCls = "block text-sm font-semibold mb-1";
const btnNavy = "inline-flex items-center gap-1.5 bg-slate-800 hover:bg-slate-900 text-white font-semibold rounded-lg px-3.5 py-2 text-sm";
const btnBlue = "inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg px-3.5 py-2 text-sm";
const btnGreen = "inline-flex items-center gap-1.5 bg-green-600 hover:bg-green-700 text-white font-semibold rounded-lg px-3.5 py-2 text-sm";
const btnGhost = "inline-flex items-center gap-1.5 bg-white border border-slate-300 font-semibold rounded-lg px-3.5 py-2 text-sm";

function ActionResult({ state }: { state: LeadDetailActionResult }) {
  if (state.ok) return <p className="text-sm font-semibold text-green-700">Saved.</p>;
  if (state.error) return <p className="text-sm font-semibold text-red-700">{state.error}</p>;
  return null;
}

function Icon({ d, className = "w-4 h-4" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
  );
}

function TargetIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="3" fill="currentColor" stroke="none" />
    </svg>
  );
}

const PHONE_D =
  "M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z";
const CHAT_D =
  "M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H12m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 01-2.555-.337A5.972 5.972 0 015.41 20.97a5.969 5.969 0 01-.474-.065 4.48 4.48 0 00.978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25z";
const CALENDAR_D =
  "M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5";
const BELL_D =
  "M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0";
const CHECK_D = "M4.5 12.75l6 6 9-13.5";
const LOCK_D =
  "M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z";
const USER_D =
  "M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z";
const DOC_D =
  "M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125.504 1.125-1.125V11.25a9 9 0 00-9-9z";
const TREND_UP_D =
  "M2.25 18L9 11.25l4.306 4.307a11.95 11.95 0 015.814-5.519l2.74-1.22m0 0l-5.94-2.28m5.94 2.28l-2.28 5.941";
const FLAME_D =
  "M15.362 5.214A8.252 8.252 0 0112 21 8.25 8.25 0 016.038 7.047 8.287 8.287 0 009 9.601a8.983 8.983 0 013.361-6.867 8.21 8.21 0 003 2.48zM12 18a3.75 3.75 0 00.495-7.468 5.99 5.99 0 00-1.925 3.547 5.975 5.975 0 01-2.133-1.001A3.75 3.75 0 0012 18z";
const NO_SYMBOL_D =
  "M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636";
const PAUSE_D = "M9 5v14M15 5v14";

/* ------------------------------------------------------------------ */
/* Log Contact modal (DataBrandix screenshots are the authority)       */
/* ------------------------------------------------------------------ */

/**
 * "call" is a legacy alias for "phone_call"; "whatsapp" for
 * "whatsapp_message"; "in_person" for "physical_visit". The older trigger
 * buttons (e.g. the lead-detail action row) still pass the old values.
 * The modal normalises them on open.
 */
export type Channel =
  | "call"
  | "phone_call"
  | "whatsapp_call"
  | "whatsapp"
  | "whatsapp_message"
  | "sms"
  | "email"
  | "in_person"
  | "physical_visit";

type ChannelValue = "phone_call" | "whatsapp_call" | "whatsapp_message" | "sms" | "physical_visit" | "email";

/** Exactly the six channels in DataBrandix screenshot 1. */
const CHANNEL_OPTIONS: { value: ChannelValue; label: string }[] = [
  { value: "phone_call", label: "Phone Call" },
  { value: "whatsapp_call", label: "WhatsApp Call" },
  { value: "whatsapp_message", label: "WhatsApp Message" },
  { value: "sms", label: "SMS" },
  { value: "physical_visit", label: "Physical Visit" },
  { value: "email", label: "Email" },
];

function normalizeChannel(channel: Channel): ChannelValue {
  if (channel === "call") return "phone_call";
  if (channel === "whatsapp") return "whatsapp_message";
  if (channel === "in_person") return "physical_visit";
  return channel;
}

/**
 * Outcomes — the seven in DataBrandix screenshot 3, in that order, plus
 * the two from the Education Counselor deep dive (2026-12-26, §3.3).
 * Must match the OUTCOMES list in app/(app)/leads/[id]/actions.ts.
 * "Sudden Walk-in Visit" and "One-to-one session (met in person)" are
 * disabled unless Channel is Physical Visit; "No WhatsApp on this
 * number" is disabled unless the channel is WhatsApp Call / WhatsApp
 * Message. Counselors never see "Sudden Walk-in Visit" at all (it
 * belongs to officer views) and never get the Physical Visit channel,
 * so "One-to-one session" stays disabled for them.
 * Legacy outcomes "Call back later" / "Not Interested" were removed
 * 2026-12-26 (see actions.ts).
 * "Wrong number" uses the screenshot's lowercase-n casing.
 *
 * Owner rule (2026-12-31, NOT DataBrandix parity — the deep dive records
 * no per-channel outcome hiding): when Channel is Physical Visit the
 * outcome list is filtered to exactly the two in-person outcomes below
 * (hidden, not disabled); every other channel keeps the full list.
 */
const PHYSICAL_VISIT_OUTCOMES = [
  "Sudden Walk-in Visit",
  "One-to-one session (met in person)",
] as const;
const OUTCOME_OPTIONS: {
  value: string;
  needsPhysicalVisit?: boolean;
  needsWhatsApp?: boolean;
  officerOnly?: boolean;
}[] = [
  { value: "Connected (talked)" },
  { value: "Sudden Walk-in Visit", needsPhysicalVisit: true, officerOnly: true },
  { value: "One-to-one session (met in person)", needsPhysicalVisit: true },
  { value: "No answer" },
  { value: "Wrong number" },
  { value: "Switched off" },
  { value: "Unreachable" },
  { value: "Busy" },
  { value: "No WhatsApp on this number", needsWhatsApp: true },
];

/** Summary field label/placeholder per channel (screenshots 3–5). */
const SUMMARY_COPY: Record<ChannelValue, { label: string; placeholder: string }> = {
  phone_call: { label: "Call Summary", placeholder: "What the student said (Bangla is fine)" },
  whatsapp_call: { label: "Call Summary", placeholder: "What the student said (Bangla is fine)" },
  whatsapp_message: { label: "Message Summary", placeholder: "What was discussed in the message (Bangla is fine)" },
  sms: { label: "Message Summary", placeholder: "What was sent / what the student replied (Bangla is fine)" },
  physical_visit: { label: "Session Summary", placeholder: "What was discussed during the visit (Bangla is fine)" },
  email: { label: "Email Summary", placeholder: "What was written in the email (Bangla is fine)" },
};

/** Admission policies for Physical Visit → Admit (screenshot 4). Static:
 * fee_policies holds semester policies, not these three names (see actions.ts). */
const ADMISSION_POLICIES = ["40% Waiver Policy", "Main Policy", "Sister Concern"] as const;

/** Admission fee (৳) per policy for the Admit → Booking flow (owner,
 *  2026-12-31). Only Main Policy is known: ৳12,500. The other two fees
 *  are NOT set — do not guess them from the fee sheet. Must match
 *  ADMISSION_FEES in app/(app)/leads/[id]/actions.ts. */
const ADMISSION_FEES: Record<string, number> = {
  "Main Policy": 12500,
};

/** "Info Sent Items" pills in More details (deep dive §3.3). Must match
 *  INFO_SENT_ITEMS in app/(app)/leads/[id]/actions.ts. */
const INFO_SENT_ITEMS = [
  "Admission Form",
  "Brochure",
  "Class Schedule",
  "Eligibility Info",
  "Fee Structure",
  "Scholarship Info",
] as const;

type ProspectValue = "positive" | "maybe" | "negative" | "declined";

const PROSPECTS: {
  value: ProspectValue;
  label: string;
  dot: string;
  selected: string;
}[] = [
  { value: "positive", label: "Positive", dot: "bg-green-500", selected: "border-green-500 bg-green-50 text-green-700" },
  { value: "maybe", label: "Maybe", dot: "bg-amber-500", selected: "border-amber-500 bg-amber-50 text-amber-700" },
  { value: "negative", label: "Negative", dot: "bg-orange-500", selected: "border-orange-500 bg-orange-50 text-orange-700" },
  { value: "declined", label: "Declined", dot: "bg-red-500", selected: "border-red-500 bg-red-50 text-red-700" },
];

const PROSPECT_PILL: Record<string, string> = {
  positive: "bg-green-50 text-green-700",
  maybe: "bg-amber-50 text-amber-700",
  negative: "bg-orange-50 text-orange-700",
  declined: "bg-red-50 text-red-700",
};

type MoveValue = "stay" | "in_contact" | "hot_call" | "visit_scheduled" | "rejected_lost" | "visited" | "admitted";

/** Physical Visit → Sudden Walk-in Visit stage buttons (screenshots 4–5). */
type VisitMove = "visited" | "admit" | "reschedule";

const VISIT_MOVE_OPTIONS: { value: VisitMove; label: string; icon: MoveIconKind }[] = [
  { value: "visited", label: "Visited", icon: "check" },
  { value: "admit", label: "Admit", icon: "user" },
  { value: "reschedule", label: "Reschedule Visit", icon: "calendar" },
];

/**
 * Prospects-gated stage moves (mirrored server-side in actions.ts):
 *   Positive -> Stay / In Contact / Hot Call / Schedule Visit
 *   Maybe    -> Stay / In Contact
 *   Negative -> Stay only (log only)
 *   Declined -> Stay / Lost (Lost needs a lost reason)
 */
const ALLOWED_MOVES: Record<ProspectValue, MoveValue[]> = {
  positive: ["stay", "in_contact", "hot_call", "visit_scheduled"],
  maybe: ["stay", "in_contact"],
  negative: ["stay"],
  declined: ["stay", "rejected_lost"],
};

const MOVE_HINTS: Record<ProspectValue, string> = {
  positive: "Positive — In Contact / Hot Call / Schedule Visit are open.",
  maybe: "Maybe — only In Contact is open. Hot Call and Schedule Visit stay locked.",
  negative: "Negative — no stage move. This contact is logged only.",
  declined: "Declined — no stage move. Choose Lost below to mark this lead as lost.",
};

type MoveIconKind = "pause" | "chat" | "flame" | "calendar" | "lost" | "check" | "user";

const MOVE_OPTIONS: { value: MoveValue; label: string; icon: MoveIconKind }[] = [
  { value: "stay", label: "Stay · log", icon: "pause" },
  { value: "in_contact", label: "In Contact", icon: "chat" },
  { value: "hot_call", label: "Hot Call", icon: "flame" },
  { value: "visit_scheduled", label: "Schedule Visit", icon: "calendar" },
  { value: "rejected_lost", label: "Lost", icon: "lost" },
];

const MOVE_ICONS: Record<MoveIconKind, string> = {
  pause: PAUSE_D,
  chat: CHAT_D,
  flame: FLAME_D,
  calendar: CALENDAR_D,
  lost: NO_SYMBOL_D,
  check: CHECK_D,
  user: USER_D,
};

function stageTone(stage: string): string {
  if (stage === "hot_call") return "bg-amber-100 text-amber-800";
  if (stage === "rejected_lost") return "bg-red-100 text-red-700";
  if (stage === "admitted" || stage === "visited") return "bg-green-100 text-green-700";
  return "bg-slate-100 text-slate-700";
}

function channelTone(channel: string): { bg: string; d: string } {
  switch (channel) {
    case "SMS":
      return { bg: "bg-sky-500", d: CHAT_D };
    case "Email":
      return { bg: "bg-blue-600", d: CHAT_D };
    case "Physical Visit":
    case "In-person":
      return { bg: "bg-violet-600", d: USER_D };
    case "WhatsApp Message":
      return { bg: "bg-green-600", d: CHAT_D };
    case "WhatsApp Call":
      return { bg: "bg-green-600", d: PHONE_D };
    case "Note":
      return { bg: "bg-slate-500", d: CHAT_D };
    default:
      return { bg: "bg-green-600", d: PHONE_D };
  }
}

/** Grey for no-answer style outcomes, green for connected / walk-in. */
function outcomeTone(outcome: string): string {
  if (outcome === "Connected (talked)" || outcome === "Sudden Walk-in Visit") {
    return "bg-green-50 text-green-700";
  }
  return "bg-slate-100 text-slate-600";
}

function PreviousContactRow({ row }: { row: LogContactHistoryRow }) {
  const parsed = parseContactBody(row.body);
  const channelLabel = parsed.channel || (row.kind === "call" ? "Call" : "Note");
  const tone = channelTone(channelLabel);
  // Footer matches the screenshots: "25-12-2026 12:44 pm · Officer Name"
  // (lowercase am/pm, no comma).
  const when = formatDateTimeNoComma(row.createdAt).replace(/ AM$/, " am").replace(/ PM$/, " pm");
  return (
    <li className="relative ml-2 border-l-2 border-slate-200 pb-5 pl-4 last:pb-0">
      <span
        className={`absolute -left-3 top-0 flex h-6 w-6 items-center justify-center rounded-md ${tone.bg} text-white`}
      >
        <Icon d={tone.d} className="h-3.5 w-3.5" />
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-bold">{channelLabel}</span>
        {row.outcome && (
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${outcomeTone(row.outcome)}`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            {row.outcome}
          </span>
        )}
        {parsed.prospects && (
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
              PROSPECT_PILL[parsed.prospects] ?? "bg-slate-100 text-slate-600"
            }`}
          >
            {parsed.prospectsLabel}
          </span>
        )}
        {channelLabel === "Physical Visit" && (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
            One-to-one session (met in person)
          </span>
        )}
        {parsed.visitScheduled && (
          <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">
            → Visit Scheduled
          </span>
        )}
      </div>
      {parsed.note && (
        <div className="mt-2 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">
          Note: {parsed.note}
        </div>
      )}
      {parsed.summary && (
        <p className="mt-1.5 text-sm text-slate-700">
          <span className="text-slate-500">{parsed.summaryLabel}:</span> {parsed.summary}
        </p>
      )}
      {parsed.whoCalled && (
        <p className="mt-0.5 text-sm text-slate-700">
          <span className="text-slate-500">Who called:</span> {parsed.whoCalled}
        </p>
      )}
      {parsed.talkTime && (
        <p className="mt-0.5 text-sm text-slate-700">
          <span className="text-slate-500">Talk time:</span> {parsed.talkTime}
        </p>
      )}
      {parsed.infoSentVia && (
        <p className="mt-0.5 text-sm text-slate-700">
          <span className="text-slate-500">Info Sent via:</span> {parsed.infoSentVia}
        </p>
      )}
      {parsed.infoSent && (
        <p className="mt-0.5 text-sm text-slate-700">
          <span className="text-slate-500">Info Sent Items:</span> {parsed.infoSent}
        </p>
      )}
      {parsed.admissionPolicy && (
        <p className="mt-0.5 text-sm text-slate-700">
          <span className="text-slate-500">Admission Policy:</span> {parsed.admissionPolicy}
        </p>
      )}
      {parsed.nextFollowup && (
        <p className="mt-0.5 text-sm text-slate-700">
          <span className="text-slate-500">Next Follow-up:</span> {parsed.nextFollowup}
        </p>
      )}
      {parsed.duration && (
        <p className="mt-0.5 text-xs text-slate-500">Duration: {parsed.duration}</p>
      )}
      <p className="mt-1 text-xs text-slate-500">
        {when} · {row.authorName || "—"}
      </p>
    </li>
  );
}

export function LogContactModal({
  leadId,
  leadName,
  leadStage,
  open,
  presetChannel,
  officers,
  canAdmit = true,
  viewerRole,
  onClose,
}: {
  leadId: string;
  leadName: string;
  leadStage?: LeadStage;
  open: boolean;
  presetChannel: Channel;
  officers?: OfficerOption[];
  /** Counselors cannot admit (DataBrandix counselor deep dive §3.5 —
      the admit page 403s for that role). When false, the Physical Visit
      → Admit option is hidden and the server rejects an admit anyway.
      Defaults to true so older call sites keep working. */
  canAdmit?: boolean;
  /** Role of the current user (e.g. "counselor"). Counselors get no
   *  Physical Visit channel and a restricted outcome list (deep dive
   *  §3.3). Unknown roles behave as non-counselor. */
  viewerRole?: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(logContact, {
    ok: false,
  } as LeadDetailActionResult);
  // Schedule Visit handover fields (amber Move box — the only handover
  // path, deep dive §3.4). Filled when move is Schedule Visit.
  const [handoverOfficer, setHandoverOfficer] = useState("");
  const [handoverNote, setHandoverNote] = useState("");
  // More details — Student Communication: Info Sent Items pills.
  const [infoSentItems, setInfoSentItems] = useState<string[]>([]);
  const [channel, setChannel] = useState<ChannelValue>(normalizeChannel(presetChannel));
  const [outcome, setOutcome] = useState("");
  const [prospects, setProspects] = useState<ProspectValue>("positive");
  const [move, setMove] = useState<MoveValue>("stay");
  const [lostReason, setLostReason] = useState("");
  const [followupAt, setFollowupAt] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);
  // Physical Visit → Sudden Walk-in Visit flow (screenshots 4–5).
  const [visitMove, setVisitMove] = useState<VisitMove>("visited");
  const [admissionPolicy, setAdmissionPolicy] = useState("");
  // Booking under the admission fee (owner, 2026-12-31): amount entered
  // in the Admit section, submitted with the admission (see below).
  // MANDATORY on Admit (owner, 2026-12-31) — empty is rejected.
  const [bookingAmount, setBookingAmount] = useState("");
  const [visitDate, setVisitDate] = useState(todayISO());
  const [visitTime, setVisitTime] = useState("11:00");
  const [visitCampus, setVisitCampus] = useState("");
  const [context, setContext] = useState<LogContactContext | null>(null);
  const [contextError, setContextError] = useState("");
  const [formKey, setFormKey] = useState(0);
  const submittedRef = useRef(false);

  // Fresh state + previous contacts every time the modal opens.
  useEffect(() => {
    if (!open) return;
    // Counselors have no Physical Visit channel: a preset of it falls
    // back to Phone Call (no call site presets it — this is defensive).
    setChannel(
      viewerRole === "counselor" && normalizeChannel(presetChannel) === "physical_visit"
        ? "phone_call"
        : normalizeChannel(presetChannel)
    );
    setOutcome("");
    setProspects("positive");
    setMove("stay");
    setLostReason("");
    setFollowupAt("");
    setDetailsOpen(false);
    setVisitMove("visited");
    setAdmissionPolicy("");
    setBookingAmount("");
    setVisitDate(todayISO());
    setVisitTime("11:00");
    setVisitCampus("");
    setHandoverOfficer("");
    setHandoverNote("");
    setInfoSentItems([]);
    setContext(null);
    setContextError("");
    submittedRef.current = false;
    setFormKey((k) => k + 1);
    let cancelled = false;
    getLogContactContext(leadId).then((res) => {
      if (cancelled) return;
      if (res.ok && res.context) setContext(res.context);
      else setContextError(res.error ?? "Previous contacts could not be loaded.");
    });
    return () => {
      cancelled = true;
    };
  }, [open, presetChannel, leadId, viewerRole]);

  // Close on a successful save. The guard matters because the action state
  // survives the modal closing: without it, a stale ok=true would close
  // the modal the moment it is opened again. Handover is NOT prompted
  // here — it happens only via Log Contact → Schedule Visit (deep dive
  // §3.4), so a save closes the modal like any other save.
  useEffect(() => {
    if (state.ok && open && submittedRef.current) {
      submittedRef.current = false;
      onClose();
      router.refresh();
    }
  }, [state, open, onClose, router]);

  const isVisitFlow = channel === "physical_visit" && outcome === "Sudden Walk-in Visit";
  const isCounselor = viewerRole === "counselor";
  const isConnectedCall =
    (channel === "phone_call" || channel === "whatsapp_call") && outcome === "Connected (talked)";
  /** Amber-box Schedule Visit (not the visit-flow Reschedule). */
  const isHandoverMove = move === "visit_scheduled" && !isVisitFlow;
  const visibleChannels = CHANNEL_OPTIONS.filter(
    (c) => !(isCounselor && c.value === "physical_visit")
  );
  const visibleOutcomes = OUTCOME_OPTIONS.filter((o) => !(isCounselor && o.officerOnly)).filter(
    (o) =>
      channel !== "physical_visit" ||
      (PHYSICAL_VISIT_OUTCOMES as readonly string[]).includes(o.value)
  );
  const handoverOfficers = (officers ?? []).filter((o) => o.role === "officer");
  /** Save is blocked while Academic & Results is incomplete (§3.3). */
  const academicBlocked = !!context && !context.academicComplete;
  const summaryCopy = SUMMARY_COPY[channel];

  // Drive the submitted `move` from the visit buttons while in the flow;
  // leaving the flow falls back to the prospects-gated "stay". Counselors
  // cannot admit, so a stray "admit" selection falls back to "visited".
  // Owner rule (2026-12-31, blue box only): a Negative OR Declined
  // prospect may not Admit or Reschedule — if the prospect becomes
  // Negative / Declined while admit/reschedule is selected, fall back
  // to "visited" so the hidden selection cannot resurrect when the flow
  // is re-entered.
  useEffect(() => {
    if (isVisitFlow) {
      const prospectBlocked =
        (prospects === "negative" || prospects === "declined") &&
        (visitMove === "admit" || visitMove === "reschedule");
      const effectiveVisitMove = prospectBlocked ? "visited" : visitMove;
      if (prospectBlocked) setVisitMove("visited");
      const effectiveMove =
        !canAdmit && effectiveVisitMove === "admit" ? "visited" : effectiveVisitMove;
      setMove(
        effectiveMove === "visited" ? "visited" : effectiveMove === "admit" ? "admitted" : "visit_scheduled"
      );
    } else if (move === "visited" || move === "admitted") {
      setMove("stay");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVisitFlow, visitMove, canAdmit, prospects]);

  if (!open) return null;

  const stage = context?.stage ?? leadStage ?? "";
  const stageLabel = stage ? (STAGE_EN_LABELS[stage as LeadStage] ?? stage) : "";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Log Contact">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
        <form
          key={formKey}
          action={formAction}
          onSubmit={() => {
            submittedRef.current = true;
          }}
          className="flex min-h-0 flex-1 flex-col"
        >
          <input type="hidden" name="lead_id" value={leadId} />
          <input type="hidden" name="prospects" value={prospects} />
          <input type="hidden" name="move" value={move} />
          <input type="hidden" name="admission_policy" value={admissionPolicy} />
          <input type="hidden" name="visit_date" value={visitDate} />
          <input type="hidden" name="visit_time" value={visitTime} />
          <input type="hidden" name="visit_campus" value={visitCampus} />
          <input type="hidden" name="handover_officer_id" value={handoverOfficer} />
          <input type="hidden" name="handover_note" value={handoverNote} />
          <input type="hidden" name="info_sent_items" value={infoSentItems.join(", ")} />

          {/* Header: avatar, LOG CONTACT • N contacts, name, stage, last contact / lead age */}
          <div className="flex items-start gap-3 border-b border-slate-100 px-5 pb-4 pt-5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-600 text-lg font-bold text-white">
              {initialsOf(leadName)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold tracking-wider text-blue-600">LOG CONTACT</span>
                {context && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">
                    <Icon d={CHAT_D} className="h-3 w-3" />
                    {context.contactCount} contacts
                  </span>
                )}
              </div>
              <h2 className="mt-0.5 truncate text-lg font-bold leading-tight">{leadName}</h2>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-500">
                {stageLabel && (
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ${stageTone(stage)}`}>
                    <span className="h-1.5 w-1.5 rounded-full bg-current" />
                    {stageLabel}
                  </span>
                )}
                <span>
                  Last contact {context ? relativeLastContact(context.lastContactAt) : "…"} · Lead age{" "}
                  {context ? leadAgeLabel(context.createdAt) : "…"}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="px-1 text-2xl leading-none text-slate-400 hover:text-slate-700"
            >
              ×
            </button>
          </div>

          {/* Scrollable body */}
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-4">
            {academicBlocked && context && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3">
                <p className="text-sm font-bold text-red-800">
                  Academic &amp; Results incomplete — Log Contact cannot be saved until it is complete.
                </p>
                <p className="mt-0.5 text-sm text-red-700">
                  Missing: {context.missingAcademicFields.join(", ")}.
                </p>
                {context.qualificationTypeColumnMissing && (
                  <p className="mt-1 text-xs text-red-700">
                    Qualification type is not stored in the CRM yet — it needs the pending
                    leads migration (supabase/migrations/20261226-add-lead-parity.sql).
                  </p>
                )}
              </div>
            )}
            <section>
              <div className="flex items-center gap-3">
                <h3 className="text-xs font-bold tracking-wider text-slate-500">THIS CONTACT</h3>
                <span className="h-px flex-1 bg-slate-200" />
              </div>

              <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelCls} htmlFor="log-channel">Channel *</label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md bg-blue-600 text-white">
                      <Icon d={PHONE_D} className="h-3.5 w-3.5" />
                    </span>
                    <select
                      id="log-channel"
                      name="channel"
                      value={channel}
                      onChange={(e) => {
                        const next = e.target.value as ChannelValue;
                        setChannel(next);
                        // Outcomes tied to a channel are cleared when it changes.
                        // Switching INTO Physical Visit clears any outcome that
                        // is not one of the two in-person outcomes (owner rule
                        // 2026-12-31) — a hidden value must not stay selected.
                        // Clearing the outcome also exits the visit flow, so
                        // reset the visit button to "visited": a stale
                        // admit/reschedule must not resurrect if Sudden
                        // Walk-in Visit is picked again later.
                        if (
                          next === "physical_visit" &&
                          !(PHYSICAL_VISIT_OUTCOMES as readonly string[]).includes(outcome)
                        ) {
                          setOutcome("");
                          setVisitMove("visited");
                        }
                        if (
                          next !== "physical_visit" &&
                          (outcome === "Sudden Walk-in Visit" ||
                            outcome === "One-to-one session (met in person)")
                        ) {
                          setOutcome("");
                          setVisitMove("visited");
                        }
                        if (
                          next !== "whatsapp_call" &&
                          next !== "whatsapp_message" &&
                          outcome === "No WhatsApp on this number"
                        ) {
                          setOutcome("");
                        }
                      }}
                      className={inputCls + " appearance-none pl-11 pr-8"}
                      required
                    >
                      <option value="" disabled>-- Select channel --</option>
                      {visibleChannels.map((c) => (
                        <option key={c.value} value={c.value}>{c.label}</option>
                      ))}
                    </select>
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">▾</span>
                  </div>
                </div>
                <div>
                  <label className={labelCls} htmlFor="log-outcome">Outcome *</label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md bg-indigo-500 text-white">
                      <TargetIcon className="h-3.5 w-3.5" />
                    </span>
                    <select
                      id="log-outcome"
                      name="outcome"
                      value={outcome}
                      onChange={(e) => {
                        const nextOutcome = e.target.value;
                        setOutcome(nextOutcome);
                        // Leaving the walk-in outcome exits the visit flow:
                        // reset the visit button so a stale admit/reschedule
                        // cannot resurrect if it is picked again later.
                        if (nextOutcome !== "Sudden Walk-in Visit") {
                          setVisitMove("visited");
                        }
                      }}
                      className={inputCls + " appearance-none pl-11 pr-8"}
                      required
                    >
                      <option value="" disabled>-- Select --</option>
                      {visibleOutcomes.map((o) => (
                        <option
                          key={o.value}
                          value={o.value}
                          disabled={
                            (o.needsPhysicalVisit && channel !== "physical_visit") ||
                            (o.needsWhatsApp &&
                              channel !== "whatsapp_call" &&
                              channel !== "whatsapp_message")
                          }
                        >
                          {o.value}
                        </option>
                      ))}
                    </select>
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">▾</span>
                  </div>
                  {isVisitFlow && (
                    <p className="mt-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-700">
                        <span className="h-1.5 w-1.5 rounded-full bg-green-500" />
                        Talked to student
                      </span>
                    </p>
                  )}
                </div>
              </div>

              {/* Connected call fields (deep dive §3.3): Who called + Talk time */}
              {isConnectedCall && (
                <div className="mt-4 rounded-xl border border-green-200 bg-green-50 p-4">
                  <p>
                    <span className="inline-flex items-center gap-1 rounded-full bg-green-600 px-2.5 py-1 text-xs font-semibold text-white">
                      <span className="h-1.5 w-1.5 rounded-full bg-white" />
                      Talked to student
                    </span>
                  </p>
                  <div className="mt-3">
                    <span className={labelCls}>Who called?</span>
                    <div className="mt-1 flex flex-wrap gap-4">
                      {(["Outbound", "Inbound"] as const).map((w) => (
                        <label
                          key={w}
                          className="inline-flex cursor-pointer items-center gap-1.5 text-sm font-semibold text-slate-700"
                        >
                          <input
                            type="radio"
                            name="who_called"
                            value={w}
                            defaultChecked={w === "Outbound"}
                            className="h-4 w-4 accent-green-600"
                          />
                          {w}
                        </label>
                      ))}
                    </div>
                  </div>
                  <div className="mt-3">
                    <label className={labelCls} htmlFor="log-talk-minutes">Talk time *</label>
                    <div className="flex items-center gap-2">
                      <input
                        id="log-talk-minutes"
                        type="number"
                        name="talk_minutes"
                        min={0}
                        max={180}
                        required
                        placeholder="Minutes"
                        className={inputCls}
                      />
                      <span className="text-sm font-semibold text-slate-500">:</span>
                      <input
                        id="log-talk-seconds"
                        type="number"
                        name="talk_seconds"
                        min={0}
                        max={59}
                        required
                        placeholder="Seconds"
                        className={inputCls}
                      />
                    </div>
                    <p className="mt-1 text-xs text-slate-500">Up to 3 hours in total.</p>
                  </div>
                </div>
              )}

              <div className="mt-4">
                <label className={labelCls} htmlFor="log-summary">{summaryCopy.label}</label>
                <textarea
                  id="log-summary"
                  name="summary"
                  rows={3}
                  placeholder={summaryCopy.placeholder}
                  className={inputCls}
                />
              </div>

              <div className="mt-4">
                <span className={labelCls}>Prospects</span>
                <div className="mt-1 flex flex-wrap gap-2">
                  {PROSPECTS.map((p) => {
                    const selected = prospects === p.value;
                    return (
                      <button
                        key={p.value}
                        type="button"
                        onClick={() => {
                          setProspects(p.value);
                          // Owner rule (2026-12-31, blue box only): Negative
                          // OR Declined hides Admit / Reschedule Visit —
                          // reset BOTH the submitted move and the visit
                          // button, or the hidden selection resurrects
                          // via the visit-flow effect. The effect above
                          // is the backstop.
                          if (
                            (p.value === "negative" || p.value === "declined") &&
                            (visitMove === "admit" || visitMove === "reschedule")
                          ) {
                            setVisitMove("visited");
                          }
                          if (!ALLOWED_MOVES[p.value].includes(move)) setMove("stay");
                        }}
                        className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-semibold ${
                          selected ? p.selected : "border-slate-300 bg-white text-slate-600"
                        }`}
                        aria-pressed={selected}
                      >
                        <span className={`h-2 w-2 rounded-full ${selected ? p.dot : "bg-slate-300"}`} />
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Move to stage — Physical Visit flow (blue box, screenshots 4–5) */}
              {isVisitFlow ? (
                <div className="mt-4 rounded-xl border border-sky-200 bg-sky-50 p-4">
                  <p className="flex items-center gap-2 text-sm font-bold text-sky-800">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-sky-500 text-white">
                      <Icon d={TREND_UP_D} className="h-3.5 w-3.5" />
                    </span>
                    Move to stage
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {VISIT_MOVE_OPTIONS.filter(
                      (opt) =>
                        (canAdmit || opt.value !== "admit") &&
                        // Owner rule (2026-12-31, blue box only): Negative
                        // and Declined prospects see Visited only — Admit
                        // and Reschedule Visit are hidden (not disabled).
                        // Positive and Maybe see all three. The amber-box
                        // Declined → Lost flow is separate and untouched.
                        ((prospects !== "negative" && prospects !== "declined") ||
                          opt.value === "visited")
                    ).map((opt) => {
                      const selected = visitMove === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setVisitMove(opt.value)}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold ${
                            selected
                              ? "border-sky-500 bg-white text-slate-800 shadow-sm"
                              : "border-slate-300 bg-white text-slate-700"
                          }`}
                          aria-pressed={selected}
                        >
                          <Icon d={MOVE_ICONS[opt.icon]} className="h-4 w-4" />
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  {!canAdmit && (
                    <p className="mt-3 text-xs text-slate-600">
                      Admission is an Admission Officer permission — your role
                      cannot admit a student. Hand the lead over to an officer
                      instead.
                    </p>
                  )}
                  {canAdmit && visitMove === "admit" && (
                    <div className="mt-4 border-t border-dashed border-sky-300 pt-4">
                      <label className={labelCls} htmlFor="log-admission-policy">Admission Policy *</label>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-3 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md bg-blue-600 text-white">
                          <Icon d={DOC_D} className="h-3.5 w-3.5" />
                        </span>
                        <select
                          id="log-admission-policy"
                          value={admissionPolicy}
                          onChange={(e) => setAdmissionPolicy(e.target.value)}
                          className={inputCls + " appearance-none pl-11 pr-8"}
                          required
                        >
                          <option value="" disabled>-- Select --</option>
                          {ADMISSION_POLICIES.map((p) => (
                            <option key={p} value={p}>{p}</option>
                          ))}
                        </select>
                        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">▾</span>
                      </div>
                      {/* Booking under the admission fee (owner, 2026-12-31).
                          Shown once a policy is picked. Main Policy shows
                          its fee (৳12,500) and caps the amount at it; the
                          other policies have no known fee, so the fee is
                          shown as not set and the amount is recorded in
                          the contact note only (see actions.ts). The
                          Submit button submits this same form — admission
                          + booking together; the footer Save does the
                          same. Booking is MANDATORY on Admit (owner,
                          2026-12-31): an empty amount is rejected in the
                          UI (required + custom message) and server-side. */}
                      {admissionPolicy && (
                        <div className="mt-4 border-t border-dashed border-sky-300 pt-4">
                          <span className={labelCls}>Booking</span>
                          {ADMISSION_FEES[admissionPolicy] !== undefined ? (
                            <p className="mt-1 text-sm text-slate-700">
                              Admission fee:{" "}
                              <span className="font-bold">
                                ৳{ADMISSION_FEES[admissionPolicy].toLocaleString("en-US")}
                              </span>
                              <span className="text-slate-500"> — booking is under this fee.</span>
                            </p>
                          ) : (
                            <p className="mt-1 text-sm text-amber-800">
                              Admission fee:{" "}
                              <span className="font-bold">Not set yet — to be confirmed.</span>
                            </p>
                          )}
                          <div className="mt-3">
                            <label className={labelCls} htmlFor="log-booking-amount">Booking amount (৳) *</label>
                            <input
                              id="log-booking-amount"
                              type="number"
                              name="booking_amount"
                              min={1}
                              max={ADMISSION_FEES[admissionPolicy]}
                              value={bookingAmount}
                              onChange={(e) => {
                                e.currentTarget.setCustomValidity("");
                                setBookingAmount(e.target.value);
                              }}
                              onInvalid={(e) => {
                                if (e.currentTarget.validity.valueMissing) {
                                  e.currentTarget.setCustomValidity(
                                    "Booking amount is required to admit this student."
                                  );
                                } else {
                                  e.currentTarget.setCustomValidity("");
                                }
                              }}
                              required
                              placeholder="e.g. 5000"
                              className={inputCls}
                            />
                            {ADMISSION_FEES[admissionPolicy] !== undefined ? (
                              <p className="mt-1 text-xs text-slate-500">
                                Enter an amount up to the admission fee (৳
                                {ADMISSION_FEES[admissionPolicy].toLocaleString("en-US")}).
                                A booking amount is required to admit this student.
                              </p>
                            ) : (
                              <p className="mt-1 text-xs text-slate-500">
                                The amount is recorded in the contact note; the seat booking
                                is created once the fee for this policy is confirmed.
                                A booking amount is required to admit this student.
                              </p>
                            )}
                          </div>
                          <button
                            type="submit"
                            disabled={pending || academicBlocked}
                            className={btnGreen + " mt-3 disabled:opacity-60"}
                          >
                            <Icon d={CHECK_D} className="h-4 w-4" />
                            {pending ? "Saving..." : "Submit Booking"}
                          </button>
                          <p className="mt-1 text-xs text-slate-500">
                            Submits the admission together with this booking.
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                  {visitMove === "reschedule" && (
                    <div className="mt-4 border-t border-dashed border-sky-300 pt-4">
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <div>
                          <label className={labelCls} htmlFor="log-visit-date">Visit Date *</label>
                          <input
                            id="log-visit-date"
                            type="date"
                            value={visitDate}
                            onChange={(e) => setVisitDate(e.target.value)}
                            required
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className={labelCls} htmlFor="log-visit-time">Visit Time *</label>
                          <input
                            id="log-visit-time"
                            type="time"
                            value={visitTime}
                            onChange={(e) => setVisitTime(e.target.value)}
                            required
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className={labelCls} htmlFor="log-visit-campus">Campus *</label>
                          <select
                            id="log-visit-campus"
                            value={visitCampus}
                            onChange={(e) => setVisitCampus(e.target.value)}
                            className={inputCls}
                            required
                          >
                            <option value="" disabled>-- Select --</option>
                            {CAMPUSES.map((c) => (
                              <option key={c.value} value={c.value}>{c.label}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <p className="mt-3 text-xs text-slate-600">
                        Reschedule keeps the lead&rsquo;s current owner, and the new visit is assigned to them.
                      </p>
                      <p className="mt-1 text-xs text-slate-600">
                        Student is here now — this records today&rsquo;s visit as arrived. Pick Admit, Visited or Reschedule.
                      </p>
                    </div>
                  )}
                </div>
              ) : (
              /* Move to stage — amber box, Prospects-gated */
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
                <p className="flex items-center gap-2 text-sm font-bold text-amber-800">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-500 text-white">
                    <Icon d={TREND_UP_D} className="h-3.5 w-3.5" />
                  </span>
                  Move to stage
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {MOVE_OPTIONS.map((opt) => {
                    const allowed = ALLOWED_MOVES[prospects].includes(opt.value);
                    const selected = move === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={!allowed}
                        onClick={() => {
                          setMove(opt.value);
                          // Schedule Visit is the handover: prefill
                          // tomorrow at 11:00 AM (deep dive §3.3).
                          if (opt.value === "visit_scheduled") {
                            setVisitDate(tomorrowISO());
                            setVisitTime("11:00");
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold disabled:cursor-not-allowed ${
                          selected
                            ? "border-amber-500 bg-white text-slate-800 shadow-sm"
                            : allowed
                              ? "border-slate-300 bg-white text-slate-700"
                              : "border-slate-200 bg-slate-100 text-slate-400"
                        }`}
                        aria-pressed={selected}
                        title={allowed ? undefined : "Locked for this prospect rating"}
                      >
                        <Icon d={MOVE_ICONS[opt.icon]} className="h-4 w-4" />
                        {opt.label}
                        {!allowed && <Icon d={LOCK_D} className="h-3.5 w-3.5" />}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2.5 text-xs text-amber-800/80">{MOVE_HINTS[prospects]}</p>
                {isHandoverMove && (
                  <div className="mt-4 border-t border-dashed border-amber-300 pt-4">
                    <p className="text-sm font-bold text-amber-800">
                      Schedule Visit — hands the lead over to an Admission Officer
                    </p>
                    <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div>
                        <label className={labelCls} htmlFor="log-handover-visit-date">Visit Date *</label>
                        <input
                          id="log-handover-visit-date"
                          type="date"
                          value={visitDate}
                          onChange={(e) => setVisitDate(e.target.value)}
                          required
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls} htmlFor="log-handover-visit-time">Visit Time *</label>
                        <input
                          id="log-handover-visit-time"
                          type="time"
                          value={visitTime}
                          onChange={(e) => setVisitTime(e.target.value)}
                          required
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls} htmlFor="log-handover-visit-campus">Campus *</label>
                        <select
                          id="log-handover-visit-campus"
                          value={visitCampus}
                          onChange={(e) => setVisitCampus(e.target.value)}
                          className={inputCls}
                          required
                        >
                          <option value="" disabled>-- Select --</option>
                          {CAMPUSES.map((c) => (
                            <option key={c.value} value={c.value}>{c.label}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="mt-3">
                      <label className={labelCls} htmlFor="log-handover-officer">Assign to Admission Officer *</label>
                      <select
                        id="log-handover-officer"
                        value={handoverOfficer}
                        onChange={(e) => setHandoverOfficer(e.target.value)}
                        className={inputCls}
                        required
                      >
                        <option value="" disabled>-- Select Officer --</option>
                        {handoverOfficers.map((o) => (
                          <option key={o.id} value={o.id}>{o.full_name}</option>
                        ))}
                      </select>
                      {handoverOfficers.length === 0 && (
                        <p className="mt-1 text-xs text-amber-800">
                          No Admission Officers are available in this view — open the lead page to schedule a visit and hand over.
                        </p>
                      )}
                    </div>
                    <div className="mt-3">
                      <label className={labelCls} htmlFor="log-handover-note">Note for the Admission Officer *</label>
                      <textarea
                        id="log-handover-note"
                        rows={2}
                        value={handoverNote}
                        onChange={(e) => setHandoverNote(e.target.value)}
                        required
                        placeholder="Anything the receiving officer should know"
                        className={inputCls}
                      />
                    </div>
                    <p className="mt-3 text-xs text-slate-600">
                      Saving hands this lead over to the chosen officer and books the visit with them.
                    </p>
                  </div>
                )}
                {move === "rejected_lost" && (
                  <div className="mt-3">
                    <label className={labelCls} htmlFor="log-lost-reason">Lost reason *</label>
                    <select
                      id="log-lost-reason"
                      name="lost_reason"
                      value={lostReason}
                      onChange={(e) => setLostReason(e.target.value)}
                      className={inputCls}
                      required
                    >
                      <option value="" disabled>Select a lost reason</option>
                      {LOST_REASONS.map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              )}

              {/* Next Follow-up */}
              <div className="mt-4">
                <label className={labelCls} htmlFor="log-followup">Next Follow-up *</label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md bg-blue-600 text-white">
                    <Icon d={CALENDAR_D} className="h-3.5 w-3.5" />
                  </span>
                  {!followupAt && (
                    <span className="pointer-events-none absolute left-11 top-1/2 -translate-y-1/2 text-sm text-slate-400">
                      Pick date &amp; time
                    </span>
                  )}
                  <input
                    id="log-followup"
                    type="datetime-local"
                    name="followup_at"
                    value={followupAt}
                    onChange={(e) => setFollowupAt(e.target.value)}
                    required
                    className={inputCls + " pl-11" + (followupAt ? "" : " text-transparent")}
                  />
                </div>
              </div>

              {/* Send Reminder */}
              <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-400 text-white">
                    <Icon d={BELL_D} className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-bold">Send Reminder</p>
                    <p className="text-xs text-slate-500">Remind me on the follow-up day</p>
                  </div>
                </div>
                <label className="relative inline-flex shrink-0 cursor-pointer items-center">
                  <input type="checkbox" name="reminder" defaultChecked className="peer sr-only" />
                  <span className="h-6 w-11 rounded-full bg-slate-300 transition peer-checked:bg-blue-600" />
                  <span className="pointer-events-none absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
                  <span className="sr-only">Send reminder</span>
                </label>
              </div>

              {/* More details */}
              <div className="mt-4">
                <button
                  type="button"
                  onClick={() => setDetailsOpen((v) => !v)}
                  className="inline-flex items-center gap-1 text-sm font-semibold text-blue-600"
                  aria-expanded={detailsOpen}
                >
                  <span className={`inline-block transition-transform ${detailsOpen ? "rotate-90" : ""}`}>›</span>
                  More details
                </button>
                {detailsOpen && (
                  <div className="mt-3 space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    {/* Student Communication (deep dive §3.3) */}
                    <div>
                      <span className={labelCls}>Student Communication</span>
                      <div className="mt-1 flex flex-wrap gap-4">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-sm font-semibold text-slate-700">
                          <input type="checkbox" name="info_via_whatsapp" className="h-4 w-4 accent-blue-600" />
                          Info Sent via WhatsApp
                        </label>
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-sm font-semibold text-slate-700">
                          <input type="checkbox" name="info_via_email" className="h-4 w-4 accent-blue-600" />
                          Info Sent via Email
                        </label>
                      </div>
                      <div className="mt-2">
                        <span className="block text-sm font-semibold">Info Sent Items</span>
                        <div className="mt-1.5 flex flex-wrap gap-2">
                          {INFO_SENT_ITEMS.map((item) => {
                            const selected = infoSentItems.includes(item);
                            return (
                              <button
                                key={item}
                                type="button"
                                onClick={() =>
                                  setInfoSentItems((prev) =>
                                    prev.includes(item)
                                      ? prev.filter((i) => i !== item)
                                      : [...prev, item]
                                  )
                                }
                                className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                                  selected
                                    ? "border-blue-600 bg-blue-50 text-blue-700"
                                    : "border-slate-300 bg-white text-slate-600"
                                }`}
                                aria-pressed={selected}
                              >
                                {item}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                    <div>
                      <label className={labelCls} htmlFor="log-duration">Call duration (minutes)</label>
                      <input
                        id="log-duration"
                        type="number"
                        name="duration"
                        min={1}
                        max={999}
                        placeholder="e.g. 5"
                        className={inputCls}
                      />
                      <p className="mt-1 text-xs text-slate-500">Optional — saved with this contact log.</p>
                    </div>
                  </div>
                )}
              </div>

              {/* Note */}
              <div className="mt-4">
                <label className={labelCls} htmlFor="log-note">Note *</label>
                <textarea
                  id="log-note"
                  name="note"
                  rows={3}
                  required
                  placeholder="What happened / what was said"
                  className={inputCls}
                />
              </div>
            </section>

            {/* Previous contacts */}
            <section>
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-bold tracking-wider text-slate-500">PREVIOUS CONTACTS</h3>
                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-bold text-blue-700">
                  {context ? context.contactCount : "…"}
                </span>
              </div>
              <div className="mt-3">
                {contextError && <p className="text-sm font-semibold text-red-700">{contextError}</p>}
                {!context && !contextError && (
                  <p className="text-sm text-slate-500">Loading previous contacts…</p>
                )}
                {context && context.contacts.length === 0 && (
                  <p className="text-sm text-slate-500">No previous contacts yet.</p>
                )}
                {context && context.contacts.length > 0 && (
                  <ol>
                    {context.contacts.map((c) => (
                      <PreviousContactRow key={c.id} row={c} />
                    ))}
                  </ol>
                )}
              </div>
            </section>
          </div>

          {/* Footer */}
          <div className="flex items-center gap-2 border-t border-slate-100 px-5 py-4">
            <div className="mr-auto">
              <ActionResult state={state} />
            </div>
            <button type="button" onClick={onClose} className={btnGhost}>
              Close
            </button>
            <button
              type="submit"
              disabled={pending || academicBlocked}
              title={academicBlocked ? "Academic & Results is incomplete — Log Contact cannot be saved yet" : undefined}
              className={btnBlue + " disabled:opacity-60"}
            >
              <Icon d={CHECK_D} className="h-4 w-4" />
              {pending ? "Saving..." : "Save"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Header band + action buttons (client interactivity for the page)    */
/* ------------------------------------------------------------------ */

export interface OfficerOption {
  id: string;
  full_name: string;
  /** profiles role ('officer' | 'coordinator' | 'super_admin'). Needed to
   *  filter the handover list to Admission Officers (role 'officer'). */
  role?: string;
}

export function LeadDetailActions({
  leadId,
  leadName,
  leadStage,
  leadMobile,
  writable,
  isAdmin,
  officers,
}: {
  leadId: string;
  leadName: string;
  leadStage: LeadStage;
  leadMobile: string;
  writable: boolean;
  isAdmin: boolean;
  officers: OfficerOption[];
}) {
  const router = useRouter();
  const [starred, setStarred] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalChannel, setModalChannel] = useState<Channel>("phone_call");
  const [actionOpen, setActionOpen] = useState(false);
  const [actionView, setActionView] = useState<"menu" | "stage" | "lost" | "reassign">("menu");
  const [followUpOpen, setFollowUpOpen] = useState(false);
  const [visitOpen, setVisitOpen] = useState(false);

  const [followUpState, followUpAction, followUpPending] = useActionState(setFollowUp, {
    ok: false,
  } as LeadDetailActionResult);
  const [lostState, lostAction, lostPending] = useActionState(markAsLost, {
    ok: false,
  } as LeadDetailActionResult);
  const [stageState, stageAction, stagePending] = useActionState(changeStageDetail, {
    ok: false,
  } as LeadDetailActionResult);
  const [reassignState, reassignAction, reassignPending] = useActionState(reassignOfficer, {
    ok: false,
  } as LeadDetailActionResult);
  const [visitState, visitAction, visitPending] = useActionState(scheduleVisit, {
    ok: false,
  } as LeadDetailActionResult);

  useEffect(() => {
    if (followUpState.ok) {
      setFollowUpOpen(false);
      router.refresh();
    }
  }, [followUpState, router]);
  useEffect(() => {
    if (lostState.ok) {
      setActionOpen(false);
      setActionView("menu");
      router.refresh();
    }
  }, [lostState, router]);
  useEffect(() => {
    if (stageState.ok) {
      setActionOpen(false);
      setActionView("menu");
      router.refresh();
    }
  }, [stageState, router]);
  useEffect(() => {
    if (reassignState.ok) {
      setActionOpen(false);
      setActionView("menu");
      router.refresh();
    }
  }, [reassignState, router]);
  useEffect(() => {
    if (visitState.ok) {
      setVisitOpen(false);
      router.refresh();
    }
  }, [visitState, router]);

  const initial = leadName.trim().charAt(0).toUpperCase() || "?";

  function openModal(channel: Channel) {
    setModalChannel(channel);
    setModalOpen(true);
  }

  return (
    <>
      {/* Blue header band */}
      <div className="bg-blue-600 rounded-2xl px-5 py-5 flex flex-wrap items-center gap-4">
        <div className="w-16 h-16 rounded-full bg-white text-blue-700 text-3xl font-bold flex items-center justify-center shrink-0">
          {initial}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-white truncate">{leadName}</h1>
            <button
              type="button"
              onClick={() => setStarred((v) => !v)}
              aria-label={starred ? "Remove priority star" : "Mark as priority"}
              title="Priority (visual only — not saved)"
              className={`text-2xl leading-none ${starred ? "text-yellow-300" : "text-yellow-300/40 hover:text-yellow-300/70"}`}
            >
              ★
            </button>
          </div>
          <p className="text-sm text-blue-100 mt-0.5">{leadMobile}</p>
        </div>

        {writable && (
          <div className="flex flex-wrap gap-2 relative">
            <button type="button" onClick={() => { setFollowUpOpen((v) => !v); setVisitOpen(false); setActionOpen(false); }} className={btnNavy}>
              Set to Follow-Up
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => { setActionOpen((v) => !v); setActionView("menu"); setFollowUpOpen(false); setVisitOpen(false); }}
                className={btnBlue}
                aria-haspopup="true"
                aria-expanded={actionOpen}
              >
                Action ▾
              </button>
              {actionOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-white rounded-xl shadow-xl border border-slate-200 py-1 z-40 text-slate-800">
                  {actionView === "menu" && (
                    <>
                      <button type="button" onClick={() => setActionView("stage")} className="block w-full text-left px-4 py-2 text-sm hover:bg-slate-100">
                        Change Stage ›
                      </button>
                      <button type="button" onClick={() => setActionView("lost")} className="block w-full text-left px-4 py-2 text-sm hover:bg-slate-100">
                        Mark as Lost
                      </button>
                      {isAdmin && (
                        <button type="button" onClick={() => setActionView("reassign")} className="block w-full text-left px-4 py-2 text-sm hover:bg-slate-100">
                          Reassign Officer
                        </button>
                      )}
                    </>
                  )}
                  {actionView === "stage" && (
                    <form action={stageAction} className="p-3 space-y-2">
                      <input type="hidden" name="lead_id" value={leadId} />
                      <p className="text-sm font-semibold">Change Stage</p>
                      <select name="stage" defaultValue={leadStage} className={inputCls}>
                        {STAGE_OPTIONS.map((s) => (
                          <option key={s.value} value={s.value}>{s.label}</option>
                        ))}
                      </select>
                      <ActionResult state={stageState} />
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setActionView("menu")} className={btnGhost}>Back</button>
                        <button type="submit" disabled={stagePending} className={btnBlue + " disabled:opacity-60"}>
                          {stagePending ? "Saving..." : "Change"}
                        </button>
                      </div>
                    </form>
                  )}
                  {actionView === "lost" && (
                    <form action={lostAction} className="p-3 space-y-2">
                      <input type="hidden" name="lead_id" value={leadId} />
                      <p className="text-sm font-semibold">Mark as Lost</p>
                      <select name="lost_reason" className={inputCls} required defaultValue="">
                        <option value="" disabled>Select a lost reason</option>
                        {LOST_REASONS.map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                      <ActionResult state={lostState} />
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setActionView("menu")} className={btnGhost}>Back</button>
                        <button type="submit" disabled={lostPending} className="inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg px-3.5 py-2 text-sm disabled:opacity-60">
                          {lostPending ? "Saving..." : "Mark as Lost"}
                        </button>
                      </div>
                    </form>
                  )}
                  {actionView === "reassign" && isAdmin && (
                    <form action={reassignAction} className="p-3 space-y-2">
                      <input type="hidden" name="lead_id" value={leadId} />
                      <p className="text-sm font-semibold">Reassign Officer</p>
                      <select name="to_officer_id" className={inputCls} required defaultValue="">
                        <option value="" disabled>Select an officer</option>
                        {officers.map((o) => (
                          <option key={o.id} value={o.id}>{o.full_name}</option>
                        ))}
                      </select>
                      <ActionResult state={reassignState} />
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setActionView("menu")} className={btnGhost}>Back</button>
                        <button type="submit" disabled={reassignPending} className={btnBlue + " disabled:opacity-60"}>
                          {reassignPending ? "Saving..." : "Reassign"}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>

            <button type="button" onClick={() => openModal("phone_call")} className={btnNavy}>
              Log Contact
            </button>
            <button type="button" onClick={() => { setVisitOpen((v) => !v); setFollowUpOpen(false); setActionOpen(false); }} className={btnNavy}>
              Visit
            </button>
            {/* "Call" opens the Log Contact modal with Channel preset to Phone Call.
                It does NOT dial anything — no telephony exists in this CRM. */}
            <button type="button" onClick={() => openModal("phone_call")} className={btnBlue} title="Log a call — does not dial the number">
              Call
            </button>
            <button type="button" onClick={() => openModal("whatsapp_message")} className={btnGreen}>
              WhatsApp
            </button>
          </div>
        )}
      </div>

      {/* Set to Follow-Up inline form */}
      {writable && followUpOpen && (
        <div className="bg-white rounded-2xl shadow-card p-4">
          <h2 className="font-bold mb-3">Set to Follow-Up</h2>
          <form action={followUpAction} className="flex flex-wrap gap-2 items-end">
            <input type="hidden" name="lead_id" value={leadId} />
            <div>
              <label className={labelCls} htmlFor="fu-date">Date</label>
              <input id="fu-date" type="date" name="followup_date" defaultValue={todayISO()} required className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="fu-time">Time</label>
              <input id="fu-time" type="time" name="followup_time" defaultValue="11:00" required className={inputCls} />
            </div>
            <button type="submit" disabled={followUpPending} className={btnBlue + " disabled:opacity-60"}>
              {followUpPending ? "Saving..." : "Set Follow-Up"}
            </button>
          </form>
          <div className="mt-2"><ActionResult state={followUpState} /></div>
        </div>
      )}

      {/* Schedule Visit inline form */}
      {writable && visitOpen && (
        <div className="bg-white rounded-2xl shadow-card p-4">
          <h2 className="font-bold mb-3">Schedule Visit</h2>
          <form action={visitAction} className="flex flex-wrap gap-2 items-end">
            <input type="hidden" name="lead_id" value={leadId} />
            <div>
              <label className={labelCls} htmlFor="visit-campus">Campus</label>
              <select id="visit-campus" name="campus" className={inputCls} required defaultValue="panthapath">
                {CAMPUSES.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="visit-date">Date</label>
              <input id="visit-date" type="date" name="visit_date" defaultValue={todayISO()} required className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="visit-time">Time</label>
              <input id="visit-time" type="time" name="visit_time" defaultValue="11:00" required className={inputCls} />
            </div>
            <div className="flex-1 min-w-48">
              <label className={labelCls} htmlFor="visit-notes">Notes</label>
              <input id="visit-notes" type="text" name="notes" placeholder="Visit notes (optional)" className={inputCls} />
            </div>
            <button type="submit" disabled={visitPending} className={btnBlue + " disabled:opacity-60"}>
              {visitPending ? "Saving..." : "Schedule Visit"}
            </button>
          </form>
          <div className="mt-2"><ActionResult state={visitState} /></div>
          <p className="text-xs text-slate-500 mt-2">
            You can also manage all visits on the <a href="/visits" className="text-blue-600 font-semibold">Visit Management</a> page.
          </p>
        </div>
      )}

      <LogContactModal
        leadId={leadId}
        leadName={leadName}
        leadStage={leadStage}
        open={modalOpen}
        presetChannel={modalChannel}
        onClose={() => setModalOpen(false)}
      />
    </>
  );
}
