"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite, isSocialMediaAssistant, type SessionUser } from "@/lib/auth";
import { isValidMobile, normaliseMobile, phoneDedupeKey } from "@/lib/format";
import { canAdmit } from "@/lib/can-admit";
import { LOST_REASONS, PROGRAMS, SOURCE_LABELS } from "@/lib/constants";
import type { LeadStage } from "@/lib/types";
import { STAGE_EN_LABELS } from "./stage-labels";
import {
  insertReassignNote,
  leadsHasColumn,
  NO_LOGIN_ADDED_BY_MESSAGE,
  NO_LOGIN_OWNER_MESSAGE,
  resolveOwnerTarget,
  updateLeadAddedBy,
  updateLeadOwner,
} from "@/lib/lead-owner";
import {
  buildContactBody,
  formatDateTimeNoComma,
  isContactLogRow,
} from "@/components/leads/log-contact-format";
import { logActivity, PANELS } from "@/lib/activity-log";

/*
 * Lead detail actions — Log Contact / stage / follow-up / lost / reassign / visit.
 *
 * KIND-CONSTRAINT WORKAROUND (read from supabase/schema.sql):
 * lead_notes.kind is CHECK-constrained to ('call','note','visit','followup','system').
 * There is NO 'whatsapp', 'sms' or 'email' kind, and no channel / prospects /
 * call-summary / note columns at all. So a contact log is stored as ONE body
 * string (built by buildContactBody in components/leads/log-contact-format.ts):
 *   "[Phone Call] Prospects: Positive" + note + "Call Summary: ..." +
 *   "Next Follow-up: ..." + optional "Duration: ... min" / "Reminder: On"
 * with kind 'call' for Phone Call and kind 'note' for every other channel.
 * The detail page counts and filters Communication tabs by that prefix, so
 * the totals and tab tables still work. First-class columns are proposed in
 * supabase/migrations/20261226-log-contact-parity.sql (NOT applied).
 *   - Stage changes are recorded as a second row with kind 'system' and body
 *     "Stage changed from <old> to <new>" so the Activity timeline shows them.
 *   - "Stay · log" (move = "stay") logs the contact without changing the stage.
 *   - Physical Visit + "Sudden Walk-in Visit" is the walk-in flow: the
 *     contact can move the lead to Visited / Admitted / Schedule Visit
 *     (Reschedule), bypassing the prospects-gated moves. Reschedule creates
 *     a real visits row; Admit records the admission policy in the body
 *     (there is no admission-policy column — see
 *     supabase/migrations/20261226-admission-journey-parity.sql, NOT applied)
 *     AND creates a real admissions row (admitted_by + source +
 *     admission policy) — see the Admit block in logContact and the
 *     proposal migration supabase/migrations/20261226-on-campus-admit.sql
 *     (NOT applied). Admitting is a FRONT-DESK power: any officer on
 *     campus may admit ANY lead, even one never handed over to them; the
 *     owner-only check (canActOnLead) is skipped only for move "admitted".
 *     The Action-menu "Change Stage" path may NOT admit: it offers no
 *     admission-policy choice, so changeStageDetail rejects stage
 *     "admitted" and the dropdown no longer lists it.
 *   - Admit also takes a booking amount (owner, 2026-12-31), MANDATORY
 *     on Admit (owner, 2026-12-31): under the admission fee (Main Policy
 *     → ৳12,500) the officer enters a booking amount and submits; an
 *     empty amount is rejected. The amount must be positive and not
 *     exceed the fee, and it is saved as a seat_bookings row (target =
 *     the fee, paid = the amount) so it shows on the Seat Bookings page.
 *     The other two policies have no known fee, so a booking under them
 *     is recorded in the timeline note only — no seat booking row, whose
 *     target would be invented.
 *   - Owner rule (2026-12-31, visit flow only — NOT DataBrandix parity):
 *     a Negative OR Declined prospect may only stay or be marked Visited
 *     in the walk-in flow; Admit and Reschedule Visit are hidden in the
 *     blue "Move to stage" box and rejected server-side. The amber-box
 *     Declined → Lost flow (MOVE_BY_PROSPECTS) is untouched.
 */

export interface LeadDetailActionResult {
  ok: boolean;
  error?: string;
}

const VALID_STAGES: LeadStage[] = [
  "new_lead",
  "in_contact",
  "hot_call",
  "visit_scheduled",
  "visited",
  "admitted",
  "rejected_lost",
];

/**
 * Channels — exactly the six in the DataBrandix Log Contact screenshots.
 * Legacy values ("whatsapp", "in_person", "note") are normalised by the
 * modal before submit; old stored bodies still parse via contactChannelOf.
 */
const CHANNELS = [
  "phone_call",
  "whatsapp_call",
  "whatsapp_message",
  "sms",
  "physical_visit",
  "email",
] as const;
type Channel = (typeof CHANNELS)[number];

const CHANNEL_LABELS: Record<Channel, string> = {
  phone_call: "Phone Call",
  whatsapp_call: "WhatsApp Call",
  whatsapp_message: "WhatsApp Message",
  sms: "SMS",
  physical_visit: "Physical Visit",
  email: "Email",
};

/** lead_notes.kind for a channel: only Phone Call has a 'call' kind. */
const CHANNEL_KIND: Record<Channel, "call" | "note"> = {
  phone_call: "call",
  whatsapp_call: "note",
  whatsapp_message: "note",
  sms: "note",
  physical_visit: "note",
  email: "note",
};

/**
 * Outcomes — the seven in DataBrandix screenshot 3, plus the two from
 * the Education Counselor deep dive (2026-12-26, §3.3): "One-to-one
 * session (met in person)" (Physical Visit only) and "No WhatsApp on
 * this number" (WhatsApp Call / WhatsApp Message only). "Sudden
 * Walk-in Visit" is only valid with Channel = Physical Visit (the
 * modal disables it otherwise and the server rejects it otherwise).
 * "Wrong number" uses the screenshot's lowercase-n casing; Bad Contacts
 * matching is case-insensitive so old "Wrong Number" rows still match.
 */
const OUTCOMES = [
  "Connected (talked)",
  "Sudden Walk-in Visit",
  "One-to-one session (met in person)",
  "No answer",
  "Wrong number",
  "Switched off",
  "Unreachable",
  "Busy",
  "No WhatsApp on this number",
];

/* Legacy outcomes REMOVED 2026-12-26 ("Call back later", "Not Interested"):
 * neither appears as a DataBrandix contact outcome anywhere in the
 * deep-dive specs — "Not interested" exists only as a Lost Reason
 * (LOST_REASONS), and "Call back later" only in this CRM's own My Calls
 * filter for legacy rows. Disinterest is covered by Prospects =
 * Declined. Rows already stored with those outcomes keep matching in
 * My Calls / the timeline / Bad Contacts (all match case-insensitively
 * on the stored string). */

/**
 * Admission policies for Physical Visit → Admit (screenshot 4).
 * fee_policies holds semester policies ("Spring-2027 Bi-Semester", …), NOT
 * these three admission-policy names, so these are static options. There
 * is no admission-policy column anywhere — the chosen value is stored as
 * an "Admission Policy: …" line in the contact body.
 */
const ADMISSION_POLICIES = ["40% Waiver Policy", "Main Policy", "Sister Concern"] as const;

/**
 * Admission fee (৳) per policy for the Admit → Booking flow (owner,
 * 2026-12-31). Only Main Policy's fee is known: ৳12,500. The other two
 * policies have NO fee recorded here — do not guess them from the fee
 * sheet (its sister-concern figures do not map cleanly onto these three
 * Admit labels). The booking amount is capped at the fee where the fee
 * is known; where it is not known the booking is recorded in the
 * timeline note only (no seat_bookings row: its target would be
 * invented). Must match ADMISSION_FEES in
 * components/leads/LogContactModal.tsx.
 */
const ADMISSION_FEES: Record<string, number> = {
  "Main Policy": 12500,
};

const CAMPUSES = ["panthapath", "mohakhali", "uttara"] as const;

const PROSPECTS = ["positive", "maybe", "negative", "declined"] as const;
const PROSPECT_LABELS: Record<string, string> = {
  positive: "Positive",
  maybe: "Maybe",
  negative: "Negative",
  declined: "Declined",
};

/**
 * Prospects-gated stage moves (enforced server-side as well as in the modal):
 *   Positive -> Stay / In Contact / Hot Call / Schedule Visit
 *   Maybe    -> Stay / In Contact
 *   Negative -> Stay only (log only)
 *   Declined -> Stay / Lost (Lost needs a lost reason)
 */
const MOVE_BY_PROSPECTS: Record<string, readonly string[]> = {
  positive: ["stay", "in_contact", "hot_call", "visit_scheduled"],
  maybe: ["stay", "in_contact"],
  negative: ["stay"],
  declined: ["stay", "rejected_lost"],
};

/** "Info Sent Items" pills in the Log Contact More details section
 *  (deep dive §3.3). The server keeps only these values. */
const INFO_SENT_ITEMS = [
  "Admission Form",
  "Brochure",
  "Class Schedule",
  "Eligibility Info",
  "Fee Structure",
  "Scholarship Info",
] as const;

/**
 * Academic & Results completeness (deep dive §3.3 / §3.5): Log Contact
 * — and admission — cannot be saved while Program level, Interested
 * program or Qualification type is missing. program_level and program
 * are live columns on leads; qualification_type is NOT — it only exists
 * in the proposal migration supabase/migrations/20261226-add-lead-
 * parity.sql (NOT applied). Until that migration is applied the column
 * cannot be read, so it is reported as a gap
 * (qualificationTypeColumnMissing) instead of blocking every save:
 * blocking on a field nobody can fill would make Log Contact unusable.
 * Once the migration is applied the same check starts enforcing it.
 */
export interface AcademicStatus {
  complete: boolean;
  missing: string[];
  qualificationTypeColumnMissing: boolean;
}

async function getAcademicStatus(
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  leadId: string
): Promise<AcademicStatus> {
  const { data: lead } = await supabase
    .from("leads")
    .select("program_level, program")
    .eq("id", leadId)
    .single();
  const missing: string[] = [];
  if (!lead?.program_level?.trim()) missing.push("Program level");
  if (!lead?.program?.trim()) missing.push("Interested program");
  // Best-effort probe: selecting a column that does not exist yet fails
  // (PGRST204 / 42703) — that means the migration has not been applied.
  let qualificationTypeColumnMissing = false;
  const { data: qual, error: qualError } = await supabase
    .from("leads")
    .select("qualification_type")
    .eq("id", leadId)
    .single();
  if (qualError) {
    qualificationTypeColumnMissing = true;
  } else if (
    !String((qual as { qualification_type?: string | null } | null)?.qualification_type ?? "").trim()
  ) {
    missing.push("Qualification type");
  }
  return { complete: missing.length === 0, missing, qualificationTypeColumnMissing };
}

function academicIncompleteError(missing: string[]): string {
  return `Academic & Results incomplete — Log Contact cannot be saved until it is complete. Missing: ${missing.join(", ")}.`;
}

function isAdmin(session: SessionUser): boolean {
  const role = session.profile?.role;
  return role === "super_admin" || role === "coordinator";
}

/** Officers may act only on their own leads (or unassigned ones); admins on any.
 * Social Media Assistants may NOT act on any lead — not even one they
 * added themselves. Their role is add-only: canWrite() is true for
 * them (they are not viewers), and without this explicit deny the
 * owner check below would let them act on their own leads. Every
 * lead-detail server action funnels through this helper (Log Contact,
 * stage / lost / follow-up / visit, Admission Journey, Student Contact,
 * Career & University, Academic Details), except reassignOfficer
 * (admin-only) and the admit move (canAdmit — SMA excluded by
 * omission there too). */
async function canActOnLead(
  session: SessionUser,
  lead: { owner_id: string | null }
): Promise<boolean> {
  if (isSocialMediaAssistant(session)) return false;
  if (!canWrite(session)) return false;
  if (isAdmin(session)) return true;
  return lead.owner_id === null || lead.owner_id === session.authId;
}

/**
 * Admitting is a FRONT-DESK power, not an ownership power: any officer
 * working on campus may admit ANY lead — including one never handed over
 * to them (e.g. a walk-in student at the front desk). Viewers stay
 * read-only (canWrite). Ownership is still enforced for every other
 * action via canActOnLead; only move "admitted" uses this check.
 * The rule itself lives in @/lib/can-admit: counselors cannot admit
 * (deep dive §3.5 — the admit page 403s for that role).
 */

function combineDateTime(date: string, time: string): string | null {
  if (!date || !time) return null;
  const d = new Date(`${date}T${time}:00`);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

/** Parse a datetime-local value ("2026-12-27T11:00") to an ISO string. */
function parseDateTimeLocal(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

/** Log a contact: insert the contact note, move the stage, set follow-up. */
export async function logContact(
  _prevState: LeadDetailActionResult,
  formData: FormData
): Promise<LeadDetailActionResult> {
  const session = await requireUser();
  if (!canWrite(session)) {
    return { ok: false, error: "Viewers are read-only and cannot log contacts." };
  }

  const leadId = String(formData.get("lead_id") ?? "");
  const channel = String(formData.get("channel") ?? "").toLowerCase() as Channel;
  const outcome = String(formData.get("outcome") ?? "").trim();
  const summary = String(formData.get("summary") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();
  const prospects = String(formData.get("prospects") ?? "").toLowerCase();
  const move = String(formData.get("move") ?? "stay").toLowerCase();
  const lostReason = String(formData.get("lost_reason") ?? "").trim();
  const duration = String(formData.get("duration") ?? "").trim();
  const reminderOn = formData.get("reminder") === "on";
  // Physical Visit flow fields (only read when the walk-in flow applies).
  const admissionPolicy = String(formData.get("admission_policy") ?? "").trim();
  const visitDate = String(formData.get("visit_date") ?? "");
  const visitTime = String(formData.get("visit_time") ?? "");
  const visitCampus = String(formData.get("visit_campus") ?? "").toLowerCase();
  // Connected-call fields (Phone / WhatsApp Call + Connected only).
  const whoCalled = String(formData.get("who_called") ?? "").trim();
  const talkMinutesRaw = String(formData.get("talk_minutes") ?? "").trim();
  const talkSecondsRaw = String(formData.get("talk_seconds") ?? "").trim();
  // More details — Student Communication.
  const infoSentViaParts: string[] = [];
  if (formData.get("info_via_whatsapp") === "on") infoSentViaParts.push("WhatsApp");
  if (formData.get("info_via_email") === "on") infoSentViaParts.push("Email");
  const infoSentVia = infoSentViaParts.join(", ");
  const infoSentItems = String(formData.get("info_sent_items") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => (INFO_SENT_ITEMS as readonly string[]).includes(s))
    .join(", ");
  // Schedule Visit handover fields (amber Move box — see below).
  const handoverOfficerId = String(formData.get("handover_officer_id") ?? "");
  const handoverNote = String(formData.get("handover_note") ?? "").trim();

  if (!leadId) return { ok: false, error: "Lead is missing." };
  if (!CHANNELS.includes(channel)) return { ok: false, error: "Please select a channel." };
  if (!OUTCOMES.includes(outcome)) return { ok: false, error: "Please select an outcome." };
  // Owner rule (2026-12-31, NOT DataBrandix parity): a Physical Visit
  // allows only the two in-person outcomes — the modal hides the rest,
  // and the server rejects any other outcome here.
  if (
    channel === "physical_visit" &&
    outcome !== "Sudden Walk-in Visit" &&
    outcome !== "One-to-one session (met in person)"
  ) {
    return {
      ok: false,
      error: "A Physical Visit only allows Sudden Walk-in Visit or One-to-one session (met in person).",
    };
  }
  if (outcome === "Sudden Walk-in Visit" && channel !== "physical_visit") {
    return { ok: false, error: "Sudden Walk-in Visit is only available for a Physical Visit." };
  }
  // Role-dependent channels / outcomes (deep dive §3.3): counselors have
  // no Physical Visit channel; One-to-one session needs Physical Visit;
  // No WhatsApp needs a WhatsApp channel.
  const isCounselor = session.profile?.role === "counselor";
  if (isCounselor && channel === "physical_visit") {
    return { ok: false, error: "Education Counselors cannot log a Physical Visit." };
  }
  if (outcome === "One-to-one session (met in person)" && channel !== "physical_visit") {
    return { ok: false, error: "One-to-one session (met in person) is only available for a Physical Visit." };
  }
  if (
    outcome === "No WhatsApp on this number" &&
    channel !== "whatsapp_call" &&
    channel !== "whatsapp_message"
  ) {
    return { ok: false, error: "No WhatsApp on this number is only available for a WhatsApp Call or WhatsApp Message." };
  }
  if (!note) return { ok: false, error: "Please write a note." };
  if (!PROSPECTS.includes(prospects as (typeof PROSPECTS)[number])) {
    return { ok: false, error: "Please select a prospect rating." };
  }
  // Walk-in flow (Physical Visit + Sudden Walk-in Visit) bypasses the
  // prospects-gated moves: Visited / Admit / Reschedule Visit are open
  // whatever the prospect rating is (screenshot 4–5 show Maybe with them).
  // Owner rule (2026-12-31, visit flow only — NOT DataBrandix parity):
  // a Negative OR Declined prospect may only stay or be marked Visited;
  // Admit and Reschedule Visit are rejected. The amber-box handover gate
  // below (prospects !== "positive") is untouched, as is
  // MOVE_BY_PROSPECTS — so Declined → Lost still works.
  const isVisitFlow = channel === "physical_visit" && outcome === "Sudden Walk-in Visit";
  const VISIT_FLOW_MOVES = ["stay", "visited", "admitted", "visit_scheduled"];
  const allowedMoves =
    isVisitFlow && (prospects === "negative" || prospects === "declined")
      ? ["stay", "visited"]
      : isVisitFlow
        ? VISIT_FLOW_MOVES
        : (MOVE_BY_PROSPECTS[prospects] ?? []);
  if (!allowedMoves.includes(move)) {
    return { ok: false, error: "That stage move is not available for this prospect rating." };
  }
  if (move === "rejected_lost" && !LOST_REASONS.includes(lostReason)) {
    return { ok: false, error: "Please select a lost reason." };
  }
  if (move === "admitted" && !(ADMISSION_POLICIES as readonly string[]).includes(admissionPolicy)) {
    return { ok: false, error: "Please select an admission policy." };
  }
  // Booking under the admission fee (owner, 2026-12-31): MANDATORY on
  // Admit (owner, 2026-12-31) — an empty amount is rejected, so an Admit
  // always carries a booking. A given amount must be a positive whole
  // number of taka, and where the policy's fee is known it must not
  // exceed that fee (the booking is "under" the fee). The cap is an
  // interpretation of the owner's wording, not a stated limit — he can
  // correct it.
  const bookingAmountRaw = String(formData.get("booking_amount") ?? "").trim();
  let bookingAmount: number | null = null;
  if (move === "admitted") {
    if (bookingAmountRaw === "") {
      return { ok: false, error: "Booking amount is required to admit this student." };
    }
    if (!/^\d+$/.test(bookingAmountRaw)) {
      return { ok: false, error: "Booking amount must be a whole number of taka." };
    }
    bookingAmount = parseInt(bookingAmountRaw, 10);
    if (bookingAmount <= 0) {
      return { ok: false, error: "Booking amount must be more than ৳0." };
    }
    const admissionFee = ADMISSION_FEES[admissionPolicy];
    if (admissionFee !== undefined && bookingAmount > admissionFee) {
      return {
        ok: false,
        error: `Booking amount cannot be more than the admission fee (৳${admissionFee.toLocaleString("en-US")}).`,
      };
    }
  }
  let rescheduleAt: string | null = null;
  if (isVisitFlow && move === "visit_scheduled") {
    if (!CAMPUSES.includes(visitCampus as (typeof CAMPUSES)[number])) {
      return { ok: false, error: "Please select a campus for the rescheduled visit." };
    }
    rescheduleAt = combineDateTime(visitDate, visitTime);
    if (!rescheduleAt) {
      return { ok: false, error: "Please set a valid visit date and time." };
    }
  }
  // Connected calls (Phone / WhatsApp Call + Connected) need Who called
  // and a Talk time of at most 3 hours (deep dive §3.3).
  const isConnectedCall =
    (channel === "phone_call" || channel === "whatsapp_call") && outcome === "Connected (talked)";
  let talkTimeLabel = "";
  if (isConnectedCall) {
    if (whoCalled !== "Outbound" && whoCalled !== "Inbound") {
      return { ok: false, error: "Please select who called (Outbound or Inbound)." };
    }
    const talkMinutes = /^\d{1,3}$/.test(talkMinutesRaw) ? parseInt(talkMinutesRaw, 10) : NaN;
    const talkSeconds = /^\d{1,2}$/.test(talkSecondsRaw) ? parseInt(talkSecondsRaw, 10) : NaN;
    if (Number.isNaN(talkMinutes) || Number.isNaN(talkSeconds)) {
      return { ok: false, error: "Please enter the talk time in minutes and seconds." };
    }
    if (talkSeconds > 59) {
      return { ok: false, error: "Seconds must be between 0 and 59." };
    }
    const totalTalkSeconds = talkMinutes * 60 + talkSeconds;
    if (totalTalkSeconds <= 0) {
      return { ok: false, error: "Talk time must be more than 0." };
    }
    if (totalTalkSeconds > 3 * 3600) {
      return { ok: false, error: "Talk time cannot be more than 3 hours." };
    }
    talkTimeLabel =
      talkMinutes > 0 && talkSeconds > 0
        ? `${talkMinutes}m ${talkSeconds}s`
        : talkMinutes > 0
          ? `${talkMinutes}m`
          : `${talkSeconds}s`;
  }
  if (duration && !/^\d{1,3}$/.test(duration)) {
    return { ok: false, error: "Duration must be a number of minutes." };
  }

  // Next follow-up: the modal posts one datetime-local value; fall back to
  // the old separate date + time fields if it is missing.
  const followupAtRaw = String(formData.get("followup_at") ?? "");
  const followupDate = String(formData.get("followup_date") ?? "");
  const followupTime = String(formData.get("followup_time") ?? "");
  const nextFollowupAt = followupAtRaw
    ? parseDateTimeLocal(followupAtRaw)
    : combineDateTime(followupDate, followupTime);
  if (!nextFollowupAt) {
    return { ok: false, error: "Please set a valid next follow-up date and time." };
  }

  const supabase = await createServerSupabase();
  const { data: lead } = await supabase
    .from("leads")
    .select("id, name, mobile, stage, owner_id, owner_name, lost_reason, program, source")
    .eq("id", leadId)
    .single();
  if (!lead) return { ok: false, error: "Lead not found." };
  // Admit is a front-desk power: any officer on campus may admit any lead,
  // even one never handed over to them. Every other move keeps the
  // owner-only rule.
  const isAdmit = move === "admitted";
  if (isAdmit ? !canAdmit(session) : !(await canActOnLead(session, lead))) {
    return {
      ok: false,
      error: isAdmit
        ? isCounselor
          ? "Education Counselors cannot admit students — admission is an Admission Officer permission."
          : "Viewers are read-only and cannot admit students."
        : "You can only log contacts on your own leads.",
    };
  }

  // Academic gating (deep dive §3.3 / §3.5): Log Contact — including the
  // Admit path — cannot be saved while Academic & Results is incomplete.
  const academic = await getAcademicStatus(supabase, leadId);
  if (!academic.complete) {
    return { ok: false, error: academicIncompleteError(academic.missing) };
  }

  // Schedule Visit handover (deep dive §3.4): the amber Move box is the
  // ONLY handover path. Validate the visit + officer + note up front,
  // before the contact is saved, so a bad handover cannot leave a
  // half-saved contact behind. The visit row and the handovers row are
  // created after the contact insert below.
  const isHandoverVisit = move === "visit_scheduled" && !isVisitFlow;
  let handoverAt: string | null = null;
  let handoverOfficer: { id: string; full_name: string } | null = null;
  if (isHandoverVisit) {
    if (!CAMPUSES.includes(visitCampus as (typeof CAMPUSES)[number])) {
      return { ok: false, error: "Please select a campus for the visit." };
    }
    handoverAt = combineDateTime(visitDate, visitTime);
    if (!handoverAt) {
      return { ok: false, error: "Please set a valid visit date and time." };
    }
    if (!handoverOfficerId) {
      return { ok: false, error: "Please select an Admission Officer to hand the lead over to." };
    }
    if (!handoverNote) {
      return { ok: false, error: "Please write a note for the Admission Officer." };
    }
    const { data: officerRow } = await supabase
      .from("profiles_public")
      .select("id, full_name, role")
      .eq("id", handoverOfficerId)
      .single();
    if (!officerRow || officerRow.role !== "officer") {
      return { ok: false, error: "Please select an Admission Officer." };
    }
    handoverOfficer = { id: officerRow.id, full_name: officerRow.full_name };
  }

  const authorName = session.profile?.full_name ?? "";
  const oldStage = lead.stage as LeadStage;
  const channelLabel = CHANNEL_LABELS[channel];

  // One body string carries channel / prospects / note / summary /
  // next follow-up / duration / reminder (no columns exist for them).
  // The summary label follows the channel (Session Summary for a visit,
  // Message Summary for WhatsApp Message / SMS, Email Summary for Email).
  const body = buildContactBody({
    channelLabel,
    prospectsLabel: PROSPECT_LABELS[prospects],
    note,
    summary,
    nextFollowupLabel: formatDateTimeNoComma(nextFollowupAt),
    durationMinutes: duration,
    reminderOn,
    whoCalled: isConnectedCall ? whoCalled : undefined,
    talkTime: isConnectedCall ? talkTimeLabel : undefined,
    infoSentVia: infoSentVia || undefined,
    infoSentItems: infoSentItems || undefined,
    admissionPolicy: move === "admitted" ? admissionPolicy : undefined,
    visitScheduled: move === "visit_scheduled",
  });

  const { error: noteError } = await supabase.from("lead_notes").insert({
    lead_id: leadId,
    author_id: session.authId,
    author_name: authorName,
    kind: CHANNEL_KIND[channel],
    body,
    outcome,
  });
  if (noteError) {
    return { ok: false, error: "Contact could not be saved: " + noteError.message };
  }

  // Move the stage (unless "Stay · log"), stamp last contact + next follow-up.
  const updates: {
    stage?: LeadStage;
    last_contact_at: string;
    next_followup_at: string;
    lost_reason?: string | null;
    updated_at: string;
  } = {
    last_contact_at: new Date().toISOString(),
    next_followup_at: nextFollowupAt,
    updated_at: new Date().toISOString(),
  };
  let newStage: LeadStage | null = null;
  if (move === "rejected_lost") {
    newStage = "rejected_lost";
    updates.stage = "rejected_lost";
    updates.lost_reason = lostReason;
  } else if (move !== "stay") {
    newStage = move as LeadStage;
    updates.stage = move as LeadStage;
    updates.lost_reason = null;
  }
  // "Stay · log" leaves stage and lost_reason untouched.

  const { error: leadError } = await supabase
    .from("leads")
    .update(updates)
    .eq("id", leadId);
  if (leadError) {
    return { ok: false, error: "Lead could not be updated: " + leadError.message };
  }

  // Record the stage change so the Activity timeline shows it.
  if (newStage !== null && newStage !== oldStage) {
    const stageNote =
      newStage === "rejected_lost"
        ? `Stage changed from ${STAGE_EN_LABELS[oldStage] ?? oldStage} to Lost (reason: ${lostReason})`
        : `Stage changed from ${STAGE_EN_LABELS[oldStage] ?? oldStage} to ${STAGE_EN_LABELS[newStage]}`;
    await supabase.from("lead_notes").insert({
      lead_id: leadId,
      author_id: session.authId,
      author_name: authorName,
      kind: "system",
      body: stageNote,
      outcome: "",
    });
  }

  if (isAdmit) {
    // Admitting creates a REAL admissions row. Before this change the lead
    // only moved to stage "admitted" and never appeared on the Admitted
    // Students page, which reads the admissions table. followup_by is the
    // admitting officer, so the row shows in their own admissions list
    // (officers see only rows they followed up). The fee keeps the table
    // default (12500) — the admission policy is not a fee, and no
    // policy-to-fee mapping exists. type follows the lead's own source:
    // a referred lead is a referral admission, anything else is fresh.
    const { data: existingAdmission } = await supabase
      .from("admissions")
      .select("id")
      .eq("lead_id", leadId)
      .limit(1)
      .maybeSingle();
    if (!existingAdmission) {
      // Handover or walk-in? A handover row for this lead addressed to the
      // admitting officer means the lead reached them through a handover;
      // anything else is a front-desk walk-in (on campus). Read-only on
      // the handovers table — the handover flow itself is untouched.
      const { data: handoverRow } = await supabase
        .from("handovers")
        .select("id")
        .eq("lead_id", leadId)
        .eq("to_officer_id", session.authId)
        .limit(1)
        .maybeSingle();
      const admissionSource: "handover" | "walk_in" = handoverRow ? "handover" : "walk_in";
      const { data: inserted, error: admissionError } = await supabase
        .from("admissions")
        .insert({
          lead_id: leadId,
          student_name: lead.name ?? "",
          program: lead.program ?? "",
          type: lead.source === "referral" ? "referral" : "fresh",
          admitted_on: todayISO(),
          followup_by: authorName,
        })
        .select("id")
        .single();
      if (admissionError || !inserted) {
        return {
          ok: false,
          error:
            "Lead admitted but the admission record could not be created: " +
            (admissionError?.message ?? "unknown error"),
        };
      }
      // admitted_by / source / admission_policy live in columns proposed
      // in supabase/migrations/20261226-on-campus-admit.sql (NOT applied
      // yet). Until the migration is applied this update fails silently
      // and the same facts are recorded in the system note below, so the
      // record is never lost; once applied, the update starts persisting.
      await supabase
        .from("admissions")
        .update({
          admitted_by: session.authId,
          admitted_by_name: authorName,
          source: admissionSource,
          admission_policy: admissionPolicy,
        })
        .eq("id", inserted.id);
      await supabase.from("lead_notes").insert({
        lead_id: leadId,
        author_id: session.authId,
        author_name: authorName,
        kind: "system",
        body: `Admitted by ${authorName} via ${admissionSource === "handover" ? "handover" : "walk-in (on campus)"} under ${admissionPolicy}.`,
        outcome: "",
      });
      await logActivity(supabase, session, {
        panel: PANELS.admissions,
        action: "lead_admitted",
        leadId,
        leadMobile: lead.mobile ?? "",
        detail: `Admitted by ${authorName} via ${admissionSource === "handover" ? "handover" : "walk-in (on campus)"} under ${admissionPolicy}.`,
      });
    }

    // Booking under the admission fee (owner, 2026-12-31). The
    // seat_bookings table is live (supabase/schema.sql) with exactly the
    // columns this needs — target_amount (the fee), paid_amount (the
    // booking), status, policy, booked_by — so no migration is needed.
    // The row shows on the Seat Bookings page (Target / Paid / Balance).
    // Where the fee is known the booking is a real seat booking; where
    // it is not known (40% Waiver Policy, Sister Concern) the amount is
    // recorded in the timeline note only — a seat booking without a
    // known target would invent one.
    if (bookingAmount !== null) {
      const admissionFee = ADMISSION_FEES[admissionPolicy];
      if (admissionFee !== undefined) {
        const { error: bookingError } = await supabase.from("seat_bookings").insert({
          lead_id: leadId,
          lead_name: lead.name ?? "",
          program: lead.program ?? "",
          target_amount: admissionFee,
          paid_amount: bookingAmount,
          status: bookingAmount >= admissionFee ? "ready" : "waiting",
          policy: admissionPolicy,
          booked_by: authorName,
        });
        if (bookingError) {
          return {
            ok: false,
            error: "Lead admitted but the seat booking could not be created: " + bookingError.message,
          };
        }
        await supabase.from("lead_notes").insert({
          lead_id: leadId,
          author_id: session.authId,
          author_name: authorName,
          kind: "system",
          body: `Seat booking: ৳${bookingAmount.toLocaleString("en-US")} paid of ৳${admissionFee.toLocaleString("en-US")} admission fee (${admissionPolicy}).`,
          outcome: "",
        });
        await logActivity(supabase, session, {
          panel: PANELS.seats,
          action: "seat_booked",
          leadId,
          leadMobile: lead.mobile ?? "",
          detail: `Seat booked for ${lead.name ?? ""} (${lead.program ?? "—"}): paid ৳${bookingAmount} of ৳${admissionFee} (${admissionPolicy}).`,
        });
        revalidatePath("/seats");
      } else {
        await supabase.from("lead_notes").insert({
          lead_id: leadId,
          author_id: session.authId,
          author_name: authorName,
          kind: "system",
          body: `Booking of ৳${bookingAmount.toLocaleString("en-US")} recorded under ${admissionPolicy} — admission fee not set yet, so no seat booking was created.`,
          outcome: "",
        });
      }
    }
  }

  if (isVisitFlow) {
    // The student is here now — today's visit counts as arrived. Mark any
    // upcoming visit scheduled for today as visited (best effort; nothing
    // to mark when the student walked in without an appointment).
    const today = todayISO();
    const { data: todaysVisits } = await supabase
      .from("visits")
      .select("id, scheduled_for")
      .eq("lead_id", leadId)
      .eq("status", "upcoming");
    const arrived = (todaysVisits ?? []).filter(
      (v) => String(v.scheduled_for).slice(0, 10) === today
    );
    for (const v of arrived) {
      await supabase.from("visits").update({ status: "visited" }).eq("id", v.id);
    }
  }

  if (isVisitFlow && move === "visit_scheduled" && rescheduleAt) {
    // Reschedule creates a REAL visits row (the old "Schedule Visit moves
    // stage only" gap). It keeps the lead's current owner: the new visit
    // is assigned to them, not to whoever happens to be logging it.
    const ownerId = lead.owner_id ?? session.authId;
    const ownerName = lead.owner_name || authorName;
    const { error: visitError } = await supabase.from("visits").insert({
      lead_id: leadId,
      lead_name: lead.name ?? "",
      campus: visitCampus,
      scheduled_for: rescheduleAt,
      status: "upcoming",
      assigned_officer_id: ownerId,
      assigned_officer_name: ownerName,
      followup_responsible: ownerName,
      notes: summary || note,
    });
    if (visitError) {
      return { ok: false, error: "Contact saved but the rescheduled visit could not be created: " + visitError.message };
    }
    await supabase.from("lead_notes").insert({
      lead_id: leadId,
      author_id: session.authId,
      author_name: authorName,
      kind: "visit",
      body: `Visit rescheduled for ${visitDate} ${visitTime} at ${visitCampus}.` + (summary ? ` ${summary}` : ""),
      outcome: "",
    });
    await logActivity(supabase, session, {
      panel: PANELS.visits,
      action: "visit_scheduled",
      leadId,
      leadMobile: lead.mobile ?? "",
      detail: `Visit rescheduled for ${lead.name ?? "lead"} on ${visitDate} ${visitTime} at ${visitCampus}.`,
    });
  }

  if (isHandoverVisit && handoverAt && handoverOfficer) {
    // Schedule Visit IS the handover (deep dive §3.4). The handover
    // row, owner transfer and timeline note below mirror createHandover
    // in app/(app)/handovers/actions.ts — same table, same columns,
    // same try-full-then-fallback insert — instead of calling that
    // server action: importing a server action into this "use server"
    // file breaks the production build ("use server" files may only
    // export async functions; the cross-import turns the handovers
    // module's exports into reference objects when /handovers page
    // data is collected). The Positive gate is satisfied by
    // construction: Schedule Visit is only open for Positive prospects,
    // and the contact just saved carries this save's prospect rating.
    // (Reschedule above is NOT a handover: it keeps the current owner.)
    if (prospects !== "positive") {
      return { ok: false, error: "Only Positive leads can be handed over — log a Positive contact first." };
    }
    if (lead.owner_id === handoverOfficer.id) {
      return { ok: false, error: "That officer already owns this lead." };
    }
    const handoverReason = "Wants to visit campus";
    const timelineBody =
      `Lead handed over from ${lead.owner_name || authorName || "Unassigned"} to ${handoverOfficer.full_name} (reason: ${handoverReason}).` +
      (handoverNote ? ` Note: ${handoverNote}` : "");
    // Try with the proposal-migration columns first; fall back to the
    // columns that exist today when they are missing (same as
    // createHandover). The reason + note always land in the timeline
    // note above, so they are never lost either way.
    const { error: handoverError } = await supabase.from("handovers").insert({
      lead_id: leadId,
      lead_name: lead.name ?? "",
      program: lead.program ?? "",
      from_officer: authorName,
      from_officer_id: session.authId,
      to_officer_id: handoverOfficer.id,
      to_officer_name: handoverOfficer.full_name,
      status: "to_call",
      reason: handoverReason,
      note: handoverNote,
    });
    if (handoverError) {
      const missingColumn =
        handoverError.code === "PGRST204" ||
        handoverError.code === "42703" ||
        /reason|note|from_officer_id/.test(handoverError.message ?? "");
      if (!missingColumn) {
        return { ok: false, error: "Contact saved but the handover failed: " + handoverError.message };
      }
      const { error: retryError } = await supabase.from("handovers").insert({
        lead_id: leadId,
        lead_name: lead.name ?? "",
        program: lead.program ?? "",
        from_officer: authorName,
        to_officer_id: handoverOfficer.id,
        to_officer_name: handoverOfficer.full_name,
        status: "to_call",
      });
      if (retryError) {
        return { ok: false, error: "Contact saved but the handover failed: " + retryError.message };
      }
    }
    const { error: ownerError } = await supabase
      .from("leads")
      .update({
        owner_id: handoverOfficer.id,
        owner_name: handoverOfficer.full_name,
        updated_at: new Date().toISOString(),
      })
      .eq("id", leadId);
    if (ownerError) {
      return { ok: false, error: "Handover saved but the lead owner could not be changed: " + ownerError.message };
    }
    await supabase.from("lead_notes").insert({
      lead_id: leadId,
      author_id: session.authId,
      author_name: authorName,
      kind: "system",
      body: timelineBody,
      outcome: "",
    });
    const { error: handoverVisitError } = await supabase.from("visits").insert({
      lead_id: leadId,
      lead_name: lead.name ?? "",
      campus: visitCampus,
      scheduled_for: handoverAt,
      status: "upcoming",
      assigned_officer_id: handoverOfficer.id,
      assigned_officer_name: handoverOfficer.full_name,
      followup_responsible: handoverOfficer.full_name,
      notes: handoverNote,
    });
    if (handoverVisitError) {
      return {
        ok: false,
        error: "Contact saved and handed over but the visit could not be created: " + handoverVisitError.message,
      };
    }
    await supabase.from("lead_notes").insert({
      lead_id: leadId,
      author_id: session.authId,
      author_name: authorName,
      kind: "visit",
      body: `Visit scheduled for ${visitDate} ${visitTime} at ${visitCampus} with ${handoverOfficer.full_name}.`,
      outcome: "",
    });
    await logActivity(supabase, session, {
      panel: PANELS.handovers,
      action: "handover_created",
      leadId,
      leadMobile: lead.mobile ?? "",
      detail: `Lead handed over from ${lead.owner_name || authorName || "Unassigned"} to ${handoverOfficer.full_name} (reason: ${handoverReason}); visit scheduled ${visitDate} ${visitTime} at ${visitCampus}.`,
    });
  }

  await logActivity(supabase, session, {
    panel: PANELS.log_contact,
    action: "contact_logged",
    leadId,
    leadMobile: lead.mobile ?? "",
    detail: `Contact logged: ${channelLabel} — ${outcome}. Prospects: ${PROSPECT_LABELS[prospects]}. Stage: ${STAGE_EN_LABELS[oldStage] ?? oldStage} → ${newStage ? (STAGE_EN_LABELS[newStage] ?? newStage) : (STAGE_EN_LABELS[oldStage] ?? oldStage)}.`,
  });

  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/leads");
  revalidatePath("/desk");
  revalidatePath("/visits");
  revalidatePath("/admissions");
  revalidatePath("/handovers");
  return { ok: true };
}

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export interface LogContactHistoryRow {
  id: string;
  kind: string;
  body: string;
  outcome: string;
  authorName: string;
  createdAt: string;
}

export interface LogContactContext {
  stage: string;
  createdAt: string;
  lastContactAt: string | null;
  contactCount: number;
  contacts: LogContactHistoryRow[];
  /** Academic & Results completeness (deep dive §3.3): Log Contact
   *  cannot be saved while incomplete. */
  academicComplete: boolean;
  /** Labels of the missing fields, e.g. ["Interested program"]. */
  missingAcademicFields: string[];
  /** True when leads.qualification_type has no live column yet (see
   *  getAcademicStatus) — it cannot be completed until the pending
   *  migration is applied, so it is not counted in missingAcademicFields. */
  qualificationTypeColumnMissing: boolean;
}

/**
 * Context for the Log Contact modal header and Previous Contacts list:
 * current stage, lead age, last contact, and the contact-log rows
 * (kind 'call' or a channel-prefixed 'note'; system / follow-up / visit
 * rows and plain notes are not contacts).
 */
export async function getLogContactContext(
  leadId: string
): Promise<{ ok: boolean; error?: string; context?: LogContactContext }> {
  const session = await requireUser();
  // Read-only lead data (stage + contact history) — Social Media
  // Assistants cannot view lead detail, so they get nothing here either.
  if (isSocialMediaAssistant(session)) {
    return { ok: false, error: "Social Media Assistants cannot view lead details." };
  }
  if (!leadId) return { ok: false, error: "Lead is missing." };

  const supabase = await createServerSupabase();
  const { data: lead } = await supabase
    .from("leads")
    .select("id, stage, created_at, last_contact_at")
    .eq("id", leadId)
    .single();
  if (!lead) return { ok: false, error: "Lead not found." };

  const { data: notes } = await supabase
    .from("lead_notes")
    .select("id, kind, body, outcome, author_name, created_at")
    .eq("lead_id", leadId)
    .order("created_at", { ascending: false })
    .limit(200);
  const contacts: LogContactHistoryRow[] = (notes ?? [])
    .filter((n) => isContactLogRow(n.kind, n.body))
    .map((n) => ({
      id: n.id,
      kind: n.kind,
      body: n.body,
      outcome: n.outcome ?? "",
      authorName: n.author_name ?? "",
      createdAt: n.created_at,
    }));

  const academic = await getAcademicStatus(supabase, leadId);

  return {
    ok: true,
    context: {
      stage: lead.stage,
      createdAt: lead.created_at,
      lastContactAt: lead.last_contact_at,
      contactCount: contacts.length,
      contacts,
      academicComplete: academic.complete,
      missingAcademicFields: academic.missing,
      qualificationTypeColumnMissing: academic.qualificationTypeColumnMissing,
    },
  };
}

/** Save the Admission Journey panel: prospect rating + assigned campus + next follow-up. */
export async function updateAdmissionJourney(
  _prevState: LeadDetailActionResult & { warning?: string },
  formData: FormData
): Promise<LeadDetailActionResult & { warning?: string }> {
  const session = await requireUser();
  if (!canWrite(session)) {
    return { ok: false, error: "Viewers are read-only and cannot edit the admission journey." };
  }
  const leadId = String(formData.get("lead_id") ?? "");
  const prospects = String(formData.get("prospects") ?? "").toLowerCase();
  const campusRaw = String(formData.get("campus") ?? "").toLowerCase();
  const followupRaw = String(formData.get("next_followup_at") ?? "");
  const followupAt = parseDateTimeLocal(followupRaw);
  if (!leadId) return { ok: false, error: "Lead is missing." };
  if (!followupAt) {
    return { ok: false, error: "Please pick a next follow-up date and time." };
  }
  if (prospects && !PROSPECTS.includes(prospects as (typeof PROSPECTS)[number])) {
    return { ok: false, error: "Please select a valid prospect rating." };
  }
  if (campusRaw && !CAMPUSES.includes(campusRaw as (typeof CAMPUSES)[number])) {
    return { ok: false, error: "Please select a valid campus." };
  }

  const supabase = await createServerSupabase();
  const { data: lead } = await supabase
    .from("leads")
    .select("id, owner_id, campus, next_followup_at")
    .eq("id", leadId)
    .single();
  if (!lead) return { ok: false, error: "Lead not found." };
  if (!(await canActOnLead(session, lead))) {
    return { ok: false, error: "You can only edit the journey of your own leads." };
  }

  // Assigned Campus lives on leads.campus today, so it saves immediately.
  // Next Follow-up lives on leads.next_followup_at — the same column the
  // desk/home overdue and today-follow-up logic reads.
  const campus = campusRaw || null;
  const { error: campusError } = await supabase
    .from("leads")
    .update({ campus, next_followup_at: followupAt, updated_at: new Date().toISOString() })
    .eq("id", leadId);
  if (campusError) {
    return { ok: false, error: "Campus could not be saved: " + campusError.message };
  }
  if (campus !== (lead.campus ?? null)) {
    await supabase.from("lead_notes").insert({
      lead_id: leadId,
      author_id: session.authId,
      author_name: session.profile?.full_name ?? "",
      kind: "system",
      body: campus
        ? `Assigned campus changed to ${campus}.`
        : "Assigned campus cleared.",
      outcome: "",
    });
  }
  const oldFollowup = lead.next_followup_at ? new Date(lead.next_followup_at).getTime() : null;
  if (oldFollowup !== new Date(followupAt).getTime()) {
    await supabase.from("lead_notes").insert({
      lead_id: leadId,
      author_id: session.authId,
      author_name: session.profile?.full_name ?? "",
      kind: "system",
      body: `Next follow-up changed to ${followupRaw.replace("T", " ")}.`,
      outcome: "",
    });
  }

  // Prospect has NO column on leads today (it lives on the latest contact
  // log's "Prospects: …" line) — see the proposal migration
  // supabase/migrations/20261226-admission-journey-parity.sql, NOT applied.
  // Attempt the column update so it starts working the moment the
  // migration is applied; until then the panel keeps showing the latest
  // contact's rating and reports the gap instead of failing the save.
  let warning: string | undefined;
  if (prospects) {
    const { error: prospectError } = await supabase
      .from("leads")
      .update({ prospects, updated_at: new Date().toISOString() })
      .eq("id", leadId);
    if (prospectError) {
      warning =
        "Campus saved. Prospect could not be saved yet — it needs the pending leads.prospects migration (see 20261226-admission-journey-parity.sql); the panel still shows the latest contact's rating.";
    }
  }

  await logActivity(supabase, session, {
    panel: PANELS.leads,
    action: "journey_updated",
    leadId,
    detail: `Admission journey updated: prospect ${prospects ? PROSPECT_LABELS[prospects] ?? prospects : "—"}, campus ${campus || "—"}, next follow-up ${followupRaw.replace("T", " ")}.`,
  });

  revalidatePath(`/leads/${leadId}`);
  return { ok: true, warning };
}

/** Change stage from the Action dropdown (no contact log).
 * Admitting is NOT available here: this path offers no admission-policy
 * choice, so stage "admitted" is rejected — admit only via Log Contact →
 * Physical Visit → Sudden Walk-in Visit → Admit, which requires a policy.
 */
export async function changeStageDetail(
  _prevState: LeadDetailActionResult,
  formData: FormData
): Promise<LeadDetailActionResult> {
  const session = await requireUser();
  if (!canWrite(session)) {
    return { ok: false, error: "Viewers are read-only and cannot change the stage." };
  }
  const leadId = String(formData.get("lead_id") ?? "");
  const stage = String(formData.get("stage") ?? "") as LeadStage;
  if (!leadId) return { ok: false, error: "Lead is missing." };
  if (!VALID_STAGES.includes(stage)) return { ok: false, error: "Please select a valid stage." };
  if (stage === "admitted") {
    return {
      ok: false,
      error:
        "To admit a student, use Log Contact → Physical Visit → Sudden Walk-in Visit → Admit and select an admission policy.",
    };
  }

  const supabase = await createServerSupabase();
  const { data: lead } = await supabase
    .from("leads")
    .select("id, stage, owner_id, lost_reason")
    .eq("id", leadId)
    .single();
  if (!lead) return { ok: false, error: "Lead not found." };
  if (!(await canActOnLead(session, lead))) {
    return { ok: false, error: "You can only change the stage of your own leads." };
  }

  const oldStage = lead.stage as LeadStage;
  const { error } = await supabase
    .from("leads")
    .update({
      stage,
      lost_reason: stage === "rejected_lost" ? lead.lost_reason ?? null : null,
    })
    .eq("id", leadId);
  if (error) return { ok: false, error: "Stage could not be changed: " + error.message };

  if (stage !== oldStage) {
    await supabase.from("lead_notes").insert({
      lead_id: leadId,
      author_id: session.authId,
      author_name: session.profile?.full_name ?? "",
      kind: "system",
      body: `Stage changed from ${STAGE_EN_LABELS[oldStage] ?? oldStage} to ${STAGE_EN_LABELS[stage]}`,
      outcome: "",
    });
    await logActivity(supabase, session, {
      panel: PANELS.leads,
      action: "stage_changed",
      leadId,
      detail: `Stage changed: ${STAGE_EN_LABELS[oldStage] ?? oldStage} → ${STAGE_EN_LABELS[stage]}.`,
    });
  }
  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/leads");
  revalidatePath("/desk");
  return { ok: true };
}

/** Mark the lead as Lost with a lost reason. */
export async function markAsLost(
  _prevState: LeadDetailActionResult,
  formData: FormData
): Promise<LeadDetailActionResult> {
  const session = await requireUser();
  if (!canWrite(session)) {
    return { ok: false, error: "Viewers are read-only and cannot mark a lead as lost." };
  }
  const leadId = String(formData.get("lead_id") ?? "");
  const lostReason = String(formData.get("lost_reason") ?? "").trim();
  if (!leadId) return { ok: false, error: "Lead is missing." };
  if (!lostReason) return { ok: false, error: "Please select a lost reason." };

  const supabase = await createServerSupabase();
  const { data: lead } = await supabase
    .from("leads")
    .select("id, stage, owner_id, lost_reason")
    .eq("id", leadId)
    .single();
  if (!lead) return { ok: false, error: "Lead not found." };
  if (!(await canActOnLead(session, lead))) {
    return { ok: false, error: "You can only mark your own leads as lost." };
  }

  const oldStage = lead.stage as LeadStage;
  const { error } = await supabase
    .from("leads")
    .update({ stage: "rejected_lost", lost_reason: lostReason })
    .eq("id", leadId);
  if (error) return { ok: false, error: "Lead could not be marked as lost: " + error.message };

  await supabase.from("lead_notes").insert({
    lead_id: leadId,
    author_id: session.authId,
    author_name: session.profile?.full_name ?? "",
    kind: "system",
    body: `Stage changed from ${STAGE_EN_LABELS[oldStage] ?? oldStage} to Lost (reason: ${lostReason})`,
    outcome: "",
  });
  await logActivity(supabase, session, {
    panel: PANELS.leads,
    action: "lead_lost",
    leadId,
    detail: `Lead marked as lost (reason: ${lostReason}). Stage: ${STAGE_EN_LABELS[oldStage] ?? oldStage} → Lost.`,
  });
  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/leads");
  revalidatePath("/desk");
  return { ok: true };
}

/** Set the next follow-up date/time only. */
export async function setFollowUp(
  _prevState: LeadDetailActionResult,
  formData: FormData
): Promise<LeadDetailActionResult> {
  const session = await requireUser();
  if (!canWrite(session)) {
    return { ok: false, error: "Viewers are read-only and cannot set a follow-up." };
  }
  const leadId = String(formData.get("lead_id") ?? "");
  const followupDate = String(formData.get("followup_date") ?? "");
  const followupTime = String(formData.get("followup_time") ?? "");
  if (!leadId) return { ok: false, error: "Lead is missing." };
  const at = combineDateTime(followupDate, followupTime);
  if (!at) {
    return { ok: false, error: "Please set a valid follow-up date and time." };
  }

  const supabase = await createServerSupabase();
  const { data: lead } = await supabase
    .from("leads")
    .select("id, owner_id")
    .eq("id", leadId)
    .single();
  if (!lead) return { ok: false, error: "Lead not found." };
  if (!(await canActOnLead(session, lead))) {
    return { ok: false, error: "You can only set a follow-up on your own leads." };
  }

  const { error } = await supabase
    .from("leads")
    .update({ next_followup_at: at })
    .eq("id", leadId);
  if (error) return { ok: false, error: "Follow-up could not be saved: " + error.message };

  await supabase.from("lead_notes").insert({
    lead_id: leadId,
    author_id: session.authId,
    author_name: session.profile?.full_name ?? "",
    kind: "followup",
    body: `Next follow-up set to ${followupDate} ${followupTime}.`,
    outcome: "",
  });
  await logActivity(supabase, session, {
    panel: PANELS.leads,
    action: "followup_set",
    leadId,
    detail: `Next follow-up set to ${followupDate} ${followupTime}.`,
  });
  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/desk");
  return { ok: true };
}

/** Reassign the lead to another employee (Super Admin / Coordinator only).
 * The picker lists ALL Active employees; a no-login employee is
 * selectable in the roster sense (see src/lib/lead-owner.ts) — with a
 * login the owner_id path is used exactly as before, without one the
 * assignment is recorded via owner_employee_id once migration
 * 20261228-lead-owner-employee.sql runs, and refused honestly until then. */
export async function reassignOfficer(
  _prevState: LeadDetailActionResult,
  formData: FormData
): Promise<LeadDetailActionResult> {
  const session = await requireUser();
  if (!isAdmin(session)) {
    return { ok: false, error: "Only a Super Admin or Coordinator can reassign a lead." };
  }
  const leadId = String(formData.get("lead_id") ?? "");
  const toOfficerId = String(formData.get("to_officer_id") ?? "");
  if (!leadId) return { ok: false, error: "Lead is missing." };
  if (!toOfficerId) return { ok: false, error: "Please select an officer." };

  const supabase = await createServerSupabase();
  const target = await resolveOwnerTarget(toOfficerId);
  if (!target) return { ok: false, error: "Officer not found." };
  const { data: lead } = await supabase
    .from("leads")
    .select("id, name, mobile, owner_name")
    .eq("id", leadId)
    .single();
  if (!lead) return { ok: false, error: "Lead not found." };

  const updated = await updateLeadOwner(supabase, leadId, target);
  if (!updated.ok) return { ok: false, error: updated.error };

  await insertReassignNote(
    supabase,
    leadId,
    session.authId,
    session.profile?.full_name ?? "",
    lead.owner_name,
    target.name
  );
  await logActivity(supabase, session, {
    panel: PANELS.leads,
    action: "lead_transferred",
    leadId,
    leadMobile: lead.mobile ?? "",
    detail: `Lead reassigned from ${lead.owner_name || "Unassigned"} to ${target.name}.`,
  });
  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/leads");
  return { ok: true };
}

/** Schedule a campus visit for this lead (inline form on the detail page). */
export async function scheduleVisit(
  _prevState: LeadDetailActionResult,
  formData: FormData
): Promise<LeadDetailActionResult> {
  const session = await requireUser();
  if (!canWrite(session)) {
    return { ok: false, error: "Viewers are read-only and cannot schedule a visit." };
  }
  const leadId = String(formData.get("lead_id") ?? "");
  const campus = String(formData.get("campus") ?? "");
  const visitDate = String(formData.get("visit_date") ?? "");
  const visitTime = String(formData.get("visit_time") ?? "");
  const notes = String(formData.get("notes") ?? "").trim();
  if (!leadId) return { ok: false, error: "Lead is missing." };
  if (!["mohakhali", "panthapath", "uttara"].includes(campus)) {
    return { ok: false, error: "Please select a campus." };
  }
  const scheduledFor = combineDateTime(visitDate, visitTime);
  if (!scheduledFor) {
    return { ok: false, error: "Please set a valid visit date and time." };
  }

  const supabase = await createServerSupabase();
  const { data: lead } = await supabase
    .from("leads")
    .select("id, name, mobile, stage, owner_id")
    .eq("id", leadId)
    .single();
  if (!lead) return { ok: false, error: "Lead not found." };
  if (!(await canActOnLead(session, lead))) {
    return { ok: false, error: "You can only schedule a visit for your own leads." };
  }

  const { error } = await supabase.from("visits").insert({
    lead_id: leadId,
    lead_name: lead.name,
    campus,
    scheduled_for: scheduledFor,
    status: "upcoming",
    assigned_officer_id: session.authId,
    assigned_officer_name: session.profile?.full_name ?? "",
    followup_responsible: session.profile?.full_name ?? "",
    notes,
  });
  if (error) return { ok: false, error: "Visit could not be scheduled: " + error.message };

  await logActivity(supabase, session, {
    panel: PANELS.visits,
    action: "visit_scheduled",
    leadId,
    leadMobile: lead.mobile ?? "",
    detail: `Visit scheduled for ${lead.name} on ${visitDate} ${visitTime} at ${campus}.`,
  });

  await supabase.from("lead_notes").insert({
    lead_id: leadId,
    author_id: session.authId,
    author_name: session.profile?.full_name ?? "",
    kind: "visit",
    body: `Visit scheduled for ${visitDate} ${visitTime} at ${campus}.` + (notes ? ` ${notes}` : ""),
    outcome: "",
  });

  // Move the lead into the visit stage when it is still in an early stage.
  const currentStage = lead.stage as LeadStage;
  if (["new_lead", "in_contact", "hot_call"].includes(currentStage)) {
    await supabase.from("leads").update({ stage: "visit_scheduled" }).eq("id", leadId);
    await supabase.from("lead_notes").insert({
      lead_id: leadId,
      author_id: session.authId,
      author_name: session.profile?.full_name ?? "",
      kind: "system",
      body: `Stage changed from ${STAGE_EN_LABELS[currentStage]} to Schedule Visit`,
      outcome: "",
    });
  }

  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/visits");
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Edit forms for the lead detail cards (2026-12-27, Task 1).          */
/*                                                                     */
/* updateStudentContact — Student & Contact card. Live columns        */
/* (name, mobile, mobile_digits, email, source, owner_id/owner_name)  */
/* save immediately. Three fields live only in proposal-only          */
/* migrations, so each is attempted in its own update and, when the   */
/* column is missing, reported as a warning instead of failing the    */
/* save (same pattern as updateAdmissionJourney's prospect warning):   */
/*   guardian name/phone -> leads.parent_name / parent_phone          */
/*     (20261225-databrandix-parity.sql §1)                            */
/*   WhatsApp toggle -> leads.whatsapp_on_mobile                      */
/*     (20261226-add-lead-parity.sql)                                 */
/*   referrer -> leads.referrer_name                                  */
/*     (20261226-lead-detail-parity.sql §2), falling back to           */
/*     admissions.referred_by when an admissions row exists.          */
/* A warning is only added when the user actually typed a value that  */
/* could not be saved — an empty field fails silently.                */
/*                                                                     */
/* updateCareerAnswers — Career & University card. The card has no    */
/* backing model at all (no columns, no questionnaire table), so it   */
/* stores free-form question/answer pairs in the proposal-only table  */
/* public.lead_career_answers                                         */
/* (supabase/migrations/20261227-lead-career-answers.sql, NOT run).   */
/* Until that migration is applied the save fails with a clear error  */
/* naming the migration. The save replaces the lead's rows            */
/* (delete-then-insert); if the insert fails after the delete, the    */
/* error is reported honestly.                                        */
/*                                                                     */
/* Both actions enforce the same rule as the other detail actions:    */
/* viewers are read-only; Super Admin / Coordinator may edit any      */
/* lead; officers and counselors may edit only their own (or          */
/* unassigned) leads (canActOnLead). Lead Owner changes are           */
/* admin-only, mirroring reassignOfficer.                              */
/* ------------------------------------------------------------------ */

export interface UpdateStudentContactResult extends LeadDetailActionResult {
  warning?: string;
}

const VALID_SOURCES = ["web", "facebook", "referral", "walk_in", "phone"] as const;

/** True when a Supabase error means "column/table does not exist yet" —
 *  i.e. a proposal-only migration has not been applied. */
function isMissingColumnError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === "PGRST204" ||
    error.code === "42703" ||
    error.code === "42P01" ||
    /column .* does not exist/i.test(error.message ?? "") ||
    /Could not find the .* column/i.test(error.message ?? "") ||
    /relation .* does not exist/i.test(error.message ?? "")
  );
}

/** Save the Student & Contact edit form. */
export async function updateStudentContact(
  _prevState: UpdateStudentContactResult,
  formData: FormData
): Promise<UpdateStudentContactResult> {
  const session = await requireUser();
  if (!canWrite(session)) {
    return { ok: false, error: "Viewers are read-only and cannot edit a lead." };
  }

  const leadId = String(formData.get("lead_id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const mobile = normaliseMobile(String(formData.get("mobile") ?? ""));
  const email = String(formData.get("email") ?? "").trim();
  const source = String(formData.get("source") ?? "").trim();
  const sourceReason = String(formData.get("source_reason") ?? "").trim();
  const referrer = String(formData.get("referrer") ?? "").trim();
  const ownerId = String(formData.get("owner_id") ?? "").trim();
  const addedByRaw = String(formData.get("added_by") ?? "").trim();
  const guardianName = String(formData.get("guardian_name") ?? "").trim();
  const guardianPhone = String(formData.get("guardian_phone") ?? "").trim();
  const whatsappOnMobile = formData.get("whatsapp_on_mobile") === "on";

  if (!leadId) return { ok: false, error: "Lead is missing." };
  if (!name) return { ok: false, error: "Please enter the lead's name." };
  if (!isValidMobile(mobile)) {
    return { ok: false, error: "Please enter a valid mobile number (01XXXXXXXXX)." };
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  if (!(VALID_SOURCES as readonly string[]).includes(source)) {
    return { ok: false, error: "Please select a valid source." };
  }

  const supabase = await createServerSupabase();
  // select("*") so the roster columns (owner_employee_id, added_by_id /
  // added_by_name / added_by_employee_id) read best-effort when their
  // proposal migrations have run, and are simply absent before that.
  const { data: lead } = await supabase
    .from("leads")
    .select("*")
    .eq("id", leadId)
    .single();
  if (!lead) return { ok: false, error: "Lead not found." };
  if (!(await canActOnLead(session, lead))) {
    return { ok: false, error: "You can only edit your own leads." };
  }
  // Source-change reason (DataBrandix "Update Lead Contact" modal).
  // There is NO finance-history store in this CRM (grep: no
  // finance_history anywhere in supabase/ or src/), so the reason is
  // recorded as a lead_notes system row on the Activity timeline
  // instead — see the insert below. If BOSS wants a dedicated
  // finance-history store like DataBrandix, that is a separate product
  // decision; no table is invented here.
  const oldSource = (lead.source as string | null) ?? "";
  const sourceChanged = source !== oldSource;

  // Mobile must stay unique across leads.
  const digits = phoneDedupeKey(mobile);
  const { data: clash } = await supabase
    .from("leads")
    .select("id")
    .eq("mobile_digits", digits)
    .neq("id", leadId)
    .limit(1)
    .maybeSingle();
  if (clash) return { ok: false, error: "Another lead already uses this mobile number." };

  // Lead Owner may only be changed by a Super Admin / Coordinator.
  // The picker lists ALL Active employees (emp:<id> values); a bare
  // profile id still resolves through the legacy profiles path.
  // Change detection compares BOTH the login id and the roster id, so
  // re-picking the same employee (in either form) is not a change.
  const oldOwnerName = (lead.owner_name as string) ?? "";
  const oldOwnerEmployeeId =
    ("owner_employee_id" in lead ? (lead.owner_employee_id as string | null) : null) ?? null;
  let ownerName = oldOwnerName;
  let ownerChanged = false;
  let ownerTarget: Awaited<ReturnType<typeof resolveOwnerTarget>> = undefined;
  let ownerLegacyId: string | null = null;
  if (ownerId) {
    const sameAuth = ownerId === (lead.owner_id as string | null);
    const sameEmployee =
      ownerId.startsWith("emp:") && ownerId.slice(4) === oldOwnerEmployeeId;
    if (!sameAuth && !sameEmployee) {
      if (!isAdmin(session)) {
        return { ok: false, error: "Only a Super Admin or Coordinator can change the Lead Owner." };
      }
      ownerTarget = await resolveOwnerTarget(ownerId);
      if (ownerTarget) {
        // Refuse a no-login transfer up front when the roster column
        // does not exist yet — before any other field is saved.
        if (!ownerTarget.hasProfile && !(await leadsHasColumn(supabase, "owner_employee_id"))) {
          return { ok: false, error: NO_LOGIN_OWNER_MESSAGE };
        }
        ownerName = ownerTarget.name;
        ownerChanged = true;
      } else {
        const { data: officer } = await supabase
          .from("profiles_public")
          .select("id, full_name, role")
          .eq("id", ownerId)
          .single();
        if (!officer) return { ok: false, error: "Lead Owner not found." };
        ownerLegacyId = officer.id;
        ownerName = officer.full_name;
        ownerChanged = true;
      }
    }
  }

  // Added By may only be changed by a Super Admin. It is historical
  // fact: the change is recorded on the timeline (below) so the
  // original creator is preserved in history, never silently rewritten.
  const oldAddedByName =
    ("added_by_name" in lead ? (lead.added_by_name as string | null) : null) ?? "";
  const oldAddedByEmployeeId =
    ("added_by_employee_id" in lead ? (lead.added_by_employee_id as string | null) : null) ?? null;
  const oldAddedById =
    ("added_by_id" in lead ? (lead.added_by_id as string | null) : null) ?? null;
  let addedByChanged = false;
  let addedByNewName = oldAddedByName;
  let addedByTarget: Awaited<ReturnType<typeof resolveOwnerTarget>> = undefined;
  let addedByLegacyId: string | null = null;
  if (addedByRaw) {
    const sameAuth =
      addedByRaw === oldAddedById ||
      (addedByRaw.startsWith("auth:") && addedByRaw.slice(5) === oldAddedById);
    const sameEmployee =
      addedByRaw.startsWith("emp:") && addedByRaw.slice(4) === oldAddedByEmployeeId;
    // The card only submits added_by when the admin actually changed the
    // select (its name is omitted otherwise), so a submitted value here
    // is always a real change request — even for leads created before
    // Added By was stored, where nothing is on the row yet.
    if (!sameAuth && !sameEmployee) {
      if (!isAdmin(session)) {
        return { ok: false, error: "Only a Super Admin can change Added By." };
      }
      addedByTarget = await resolveOwnerTarget(addedByRaw);
      if (addedByTarget) {
        if (!addedByTarget.hasProfile && !(await leadsHasColumn(supabase, "added_by_employee_id"))) {
          return { ok: false, error: NO_LOGIN_ADDED_BY_MESSAGE };
        }
        addedByNewName = addedByTarget.name;
        addedByChanged = true;
      } else {
        const { data: addedByProfile } = await supabase
          .from("profiles_public")
          .select("id, full_name")
          .eq("id", addedByRaw)
          .single();
        if (!addedByProfile) return { ok: false, error: "Added By not found." };
        addedByLegacyId = addedByProfile.id;
        addedByNewName = addedByProfile.full_name;
        addedByChanged = true;
      }
    }
  }

  const updates: Record<string, unknown> = {
    name,
    mobile,
    mobile_digits: digits,
    email,
    source,
    updated_at: new Date().toISOString(),
  };
  const { error } = await supabase.from("leads").update(updates).eq("id", leadId);
  if (error) return { ok: false, error: "Contact could not be saved: " + error.message };

  // Apply the owner change through the shared helper (roster link +
  // pre-migration fallback). Legacy bare-profile ids use the old path.
  if (ownerChanged) {
    if (ownerTarget) {
      const res = await updateLeadOwner(supabase, leadId, ownerTarget);
      if (!res.ok) return { ok: false, error: res.error };
    } else if (ownerLegacyId) {
      const { error: legacyError } = await supabase
        .from("leads")
        .update({ owner_id: ownerLegacyId, owner_name: ownerName })
        .eq("id", leadId);
      if (legacyError) return { ok: false, error: "Contact could not be saved: " + legacyError.message };
    }
  }

  // Apply the Added By change the same way.
  if (addedByChanged) {
    if (addedByTarget) {
      const res = await updateLeadAddedBy(supabase, leadId, addedByTarget);
      if (!res.ok) return { ok: false, error: res.error };
    } else if (addedByLegacyId) {
      const { error: legacyError } = await supabase
        .from("leads")
        .update({ added_by_id: addedByLegacyId, added_by_name: addedByNewName })
        .eq("id", leadId);
      if (legacyError) {
        if (isMissingColumnError(legacyError)) {
          const { error: nameOnlyError } = await supabase
            .from("leads")
            .update({ added_by_name: addedByNewName })
            .eq("id", leadId);
          if (nameOnlyError && !isMissingColumnError(nameOnlyError)) {
            return { ok: false, error: "Added By could not be saved: " + nameOnlyError.message };
          }
          if (nameOnlyError) {
            return {
              ok: false,
              error:
                "Added By could not be saved yet — it needs the pending added_by migration (20261226-add-lead-parity.sql for added_by_id / added_by_name, plus 20261228-lead-owner-employee.sql for added_by_employee_id).",
            };
          }
        } else {
          return { ok: false, error: "Added By could not be saved: " + legacyError.message };
        }
      }
    }
  }

  const warnings: string[] = [];

  // Guardian details — proposal-only columns parent_name / parent_phone.
  const { error: guardianError } = await supabase
    .from("leads")
    .update({ parent_name: guardianName, parent_phone: guardianPhone })
    .eq("id", leadId);
  if (guardianError) {
    if (isMissingColumnError(guardianError)) {
      if (guardianName || guardianPhone) {
        warnings.push(
          "Guardian name/phone could not be saved yet — they need the pending parent_name / parent_phone migration (20261225-databrandix-parity.sql §1)."
        );
      }
    } else {
      return { ok: false, error: "Guardian details could not be saved: " + guardianError.message };
    }
  }

  // WhatsApp toggle — proposal-only column whatsapp_on_mobile.
  const { error: whatsappError } = await supabase
    .from("leads")
    .update({ whatsapp_on_mobile: whatsappOnMobile })
    .eq("id", leadId);
  if (whatsappError) {
    if (isMissingColumnError(whatsappError)) {
      if (whatsappOnMobile) {
        warnings.push(
          "The WhatsApp toggle could not be saved yet — it needs the pending whatsapp_on_mobile migration (20261226-add-lead-parity.sql)."
        );
      }
    } else {
      return { ok: false, error: "WhatsApp setting could not be saved: " + whatsappError.message };
    }
  }

  // Referrer — proposal-only column leads.referrer_name; fall back to
  // admissions.referred_by when an admissions row exists for this lead.
  const { error: referrerError } = await supabase
    .from("leads")
    .update({ referrer_name: referrer })
    .eq("id", leadId);
  if (referrerError) {
    if (isMissingColumnError(referrerError)) {
      if (referrer) {
        const { data: adm } = await supabase
          .from("admissions")
          .select("id")
          .eq("lead_id", leadId)
          .limit(1)
          .maybeSingle();
        if (adm) {
          const { error: admError } = await supabase
            .from("admissions")
            .update({ referred_by: referrer })
            .eq("id", (adm as { id: string }).id);
          if (admError) {
            warnings.push("Referrer could not be saved: " + admError.message);
          }
        } else {
          warnings.push(
            "Referrer could not be saved yet — it needs the pending referrer_name migration (20261226-lead-detail-parity.sql §2)."
          );
        }
      }
    } else {
      return { ok: false, error: "Referrer could not be saved: " + referrerError.message };
    }
  }

  await supabase.from("lead_notes").insert({
    lead_id: leadId,
    author_id: session.authId,
    author_name: session.profile?.full_name ?? "",
    kind: "system",
    body: `Contact details updated by ${session.profile?.full_name ?? "user"}.`,
    outcome: "",
  });

  // Dedicated owner-change note (this card previously wrote only the
  // generic note above) — same format reassignOfficer uses.
  if (ownerChanged) {
    await insertReassignNote(
      supabase,
      leadId,
      session.authId,
      session.profile?.full_name ?? "",
      oldOwnerName,
      ownerName
    );
  }

  // Added By is historical fact: record the ORIGINAL value so history
  // is not silently rewritten.
  if (addedByChanged) {
    const oldName =
      oldAddedByName ||
      String(formData.get("added_by_old_name") ?? "").trim() ||
      "Unknown";
    await supabase.from("lead_notes").insert({
      lead_id: leadId,
      author_id: session.authId,
      author_name: session.profile?.full_name ?? "",
      kind: "system",
      body: `Added by changed from ${oldName} to ${addedByNewName}. Original creator preserved in history.`,
      outcome: "",
    });
  }

  // Record a source change (with the reason, when given) on the
  // timeline. DataBrandix keeps this in the finance history; this CRM
  // has no finance-history store, so the timeline row is the record.
  if (sourceChanged) {
    const oldLabel =
      SOURCE_LABELS[oldSource as keyof typeof SOURCE_LABELS] ?? oldSource;
    const newLabel =
      SOURCE_LABELS[source as keyof typeof SOURCE_LABELS] ?? source;
    await supabase.from("lead_notes").insert({
      lead_id: leadId,
      author_id: session.authId,
      author_name: session.profile?.full_name ?? "",
      kind: "system",
      body:
        `Lead source changed from ${oldLabel} to ${newLabel}` +
        (sourceReason ? ` — reason: ${sourceReason}` : ""),
      outcome: "",
    });
  }

  await logActivity(supabase, session, {
    panel: PANELS.leads,
    action: "lead_updated",
    leadId,
    leadMobile: (lead.mobile as string | null) ?? "",
    detail: `Contact details updated for ${name}${sourceChanged ? ` (source: ${oldSource || "—"} → ${source})` : ""}.`,
  });
  if (ownerChanged) {
    await logActivity(supabase, session, {
      panel: PANELS.leads,
      action: "lead_transferred",
      leadId,
      leadMobile: (lead.mobile as string | null) ?? "",
      detail: `Lead reassigned from ${oldOwnerName || "Unassigned"} to ${ownerName}.`,
    });
  }
  if (addedByChanged) {
    await logActivity(supabase, session, {
      panel: PANELS.leads,
      action: "added_by_changed",
      leadId,
      leadMobile: (lead.mobile as string | null) ?? "",
      detail: `Added by changed from ${oldAddedByName || "Unknown"} to ${addedByNewName}.`,
    });
  }

  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/leads");
  return { ok: true, warning: warnings.length > 0 ? warnings.join(" ") : undefined };
}

/** Save the Career & University edit form (question/answer pairs). */
export async function updateCareerAnswers(
  _prevState: LeadDetailActionResult,
  formData: FormData
): Promise<LeadDetailActionResult> {
  const session = await requireUser();
  if (!canWrite(session)) {
    return { ok: false, error: "Viewers are read-only and cannot edit career answers." };
  }

  const leadId = String(formData.get("lead_id") ?? "");
  if (!leadId) return { ok: false, error: "Lead is missing." };

  const questions = formData.getAll("question").map((v) => String(v).trim());
  const answers = formData.getAll("answer").map((v) => String(v).trim());
  const rows: { question: string; answer: string }[] = [];
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i] ?? "";
    const a = answers[i] ?? "";
    if (!q && !a) continue;
    if (q && !a) return { ok: false, error: `Please write an answer for "${q}".` };
    if (!q && a) return { ok: false, error: "Each answer needs a question." };
    rows.push({ question: q, answer: a });
  }

  const supabase = await createServerSupabase();
  const { data: lead } = await supabase
    .from("leads")
    .select("id, mobile, owner_id")
    .eq("id", leadId)
    .single();
  if (!lead) return { ok: false, error: "Lead not found." };
  if (!(await canActOnLead(session, lead))) {
    return { ok: false, error: "You can only edit career answers for your own leads." };
  }

  // Replace the lead's rows. The table exists only after the proposal
  // migration runs — a missing table fails here with a clear error.
  const { error: deleteError } = await supabase
    .from("lead_career_answers")
    .delete()
    .eq("lead_id", leadId);
  if (deleteError) {
    if (isMissingColumnError(deleteError)) {
      return {
        ok: false,
        error:
          "Career answers cannot be saved yet — they need the pending migration supabase/migrations/20261227-lead-career-answers.sql. Ask BOSS to approve it first.",
      };
    }
    return { ok: false, error: "Career answers could not be saved: " + deleteError.message };
  }
  if (rows.length > 0) {
    const { error: insertError } = await supabase.from("lead_career_answers").insert(
      rows.map((r, i) => ({
        lead_id: leadId,
        question: r.question,
        answer: r.answer,
        sort_order: i,
      }))
    );
    if (insertError) {
      return { ok: false, error: "Career answers could not be saved: " + insertError.message };
    }
  }

  await logActivity(supabase, session, {
    panel: PANELS.leads,
    action: "career_updated",
    leadId,
    leadMobile: lead.mobile ?? "",
    detail: `Career answers updated (${rows.length} answer${rows.length === 1 ? "" : "s"}).`,
  });

  revalidatePath(`/leads/${leadId}`);
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* updateAcademicDetails — Academic & Results card (DataBrandix       */
/* "Update Lead Contact" modal, Academic Details section).            */
/*                                                                     */
/* LIVE columns (save immediately): program_level, program, campus.   */
/* program stores the same "UG - ME" format as the Add Lead form      */
/* (PROGRAMS in lib/constants.ts); campus is check-constrained to     */
/* mohakhali / panthapath / uttara (supabase/schema.sql).             */
/*                                                                     */
/* Proposal-only columns — each attempted in its own update and, when */
/* the column is missing, reported as a warning instead of failing    */
/* the save (same best-effort pattern as updateStudentContact):        */
/*   qualification_type      -> 20261226-add-lead-parity.sql          */
/*   previous_institution    -> 20261226-add-lead-parity.sql AND      */
/*                              20261226-lead-detail-parity.sql §1    */
/*                              (both add it; one attempt covers both)*/
/*   ssc_gpa / hsc_gpa / diploma_cgpa / diploma_technology            */
/*                           -> 20261226-lead-detail-parity.sql §1   */
/*                                                                     */
/* COLUMN-NAME COLLISION — DO NOT FIX SILENTLY: the two migrations     */
/* add DIFFERENT names for the same concept. lead-detail-parity §1     */
/* adds `qualification`, add-lead-parity adds `qualification_type`,    */
/* and both add `previous_institution`. CANONICAL CHOICE:             */
/* `qualification_type` — it is the name the Add Lead form already    */
/* reads/writes, and getAcademicStatus above already probes            */
/* qualification_type to gate Log Contact / admission, so saving      */
/* here is what makes that gate enforceable. Only qualification_type  */
/* is attempted; `qualification` is never written. If BOSS approves   */
/* the migrations, lead-detail-parity §1 should drop its              */
/* `qualification` line (and its duplicate previous_institution      */
/* line) to avoid two columns for one concept.                        */
/* A warning is only added when the user actually entered a value     */
/* that could not be saved — an empty field fails silently.            */
/*                                                                     */
/* Permission: same rule as updateStudentContact — viewers read-only; */
/* Super Admin / Coordinator may edit any lead; officers and          */
/* counselors only their own (or unassigned) leads (canActOnLead).    */
/* Lead Owner is NOT touched here.                                     */
/* ------------------------------------------------------------------ */

export interface UpdateAcademicDetailsResult extends LeadDetailActionResult {
  warning?: string;
}

const VALID_PROGRAM_LEVELS = ["Undergrad", "Postgrad"] as const;

/** Parse a GPA/CGPA input: "" clears the value; otherwise a number in range. */
function parseGpa(
  raw: string,
  max: number,
  label: string
): { value: number | null; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { value: null };
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0 || n > max) {
    return {
      value: null,
      error: `${label} must be a number between 0 and ${max}.`,
    };
  }
  return { value: n };
}

/** Save the Academic & Results edit form. */
export async function updateAcademicDetails(
  _prevState: UpdateAcademicDetailsResult,
  formData: FormData
): Promise<UpdateAcademicDetailsResult> {
  const session = await requireUser();
  if (!canWrite(session)) {
    return { ok: false, error: "Viewers are read-only and cannot edit a lead." };
  }

  const leadId = String(formData.get("lead_id") ?? "");
  const qualificationType = String(formData.get("qualification_type") ?? "").trim();
  const programLevel = String(formData.get("program_level") ?? "").trim();
  const program = String(formData.get("program") ?? "").trim();
  const campusRaw = String(formData.get("campus") ?? "").trim();
  const previousInstitution = String(formData.get("previous_institution") ?? "").trim();
  const ssc = parseGpa(String(formData.get("ssc_gpa") ?? ""), 5, "SSC GPA");
  if (ssc.error) return { ok: false, error: ssc.error };
  const hsc = parseGpa(String(formData.get("hsc_gpa") ?? ""), 5, "HSC GPA");
  if (hsc.error) return { ok: false, error: hsc.error };
  const diploma = parseGpa(
    String(formData.get("diploma_cgpa") ?? ""),
    4,
    "Diploma CGPA"
  );
  if (diploma.error) return { ok: false, error: diploma.error };
  const diplomaTechnology = String(formData.get("diploma_technology") ?? "").trim();

  if (!leadId) return { ok: false, error: "Lead is missing." };
  if (campusRaw && !(CAMPUSES as readonly string[]).includes(campusRaw)) {
    return { ok: false, error: "Please select a valid campus." };
  }

  const supabase = await createServerSupabase();
  const { data: lead } = await supabase
    .from("leads")
    .select("id, mobile, owner_id, program, program_level")
    .eq("id", leadId)
    .single();
  if (!lead) return { ok: false, error: "Lead not found." };
  if (!(await canActOnLead(session, lead))) {
    return { ok: false, error: "You can only edit academic details for your own leads." };
  }
  // Program must be one of the Add Lead program values ("UG - ME"
  // format) — except the lead's own stored value, which is kept so a
  // legacy value is never silently wiped by an unrelated edit.
  const currentProgram = (lead.program as string | null) ?? "";
  if (
    program &&
    program !== currentProgram &&
    !(PROGRAMS as readonly string[]).includes(program)
  ) {
    return { ok: false, error: "Please select a valid interested program." };
  }
  // Same guard for program level: accept the stored value as-is.
  const currentLevel = (lead.program_level as string | null) ?? "";
  if (
    programLevel !== currentLevel &&
    !(VALID_PROGRAM_LEVELS as readonly string[]).includes(programLevel)
  ) {
    return { ok: false, error: "Please select a valid program level." };
  }

  // Live columns.
  const { error } = await supabase
    .from("leads")
    .update({
      program_level: programLevel,
      program,
      campus: campusRaw || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", leadId);
  if (error) return { ok: false, error: "Academic details could not be saved: " + error.message };

  const warnings: string[] = [];

  // Qualification Type — canonical column qualification_type
  // (20261226-add-lead-parity.sql). The `qualification` column in
  // 20261226-lead-detail-parity.sql §1 is the same concept under a
  // different name and is deliberately NOT attempted (see header).
  const { error: qualError } = await supabase
    .from("leads")
    .update({ qualification_type: qualificationType || null })
    .eq("id", leadId);
  if (qualError) {
    if (isMissingColumnError(qualError)) {
      if (qualificationType) {
        warnings.push(
          "Qualification Type could not be saved yet — it needs the pending qualification_type migration (20261226-add-lead-parity.sql)."
        );
      }
    } else {
      return { ok: false, error: "Qualification Type could not be saved: " + qualError.message };
    }
  }

  // Previous Institution — added by BOTH proposal migrations
  // (20261226-add-lead-parity.sql and 20261226-lead-detail-parity.sql
  // §1); a single attempt covers whichever one ran.
  const { error: prevError } = await supabase
    .from("leads")
    .update({ previous_institution: previousInstitution })
    .eq("id", leadId);
  if (prevError) {
    if (isMissingColumnError(prevError)) {
      if (previousInstitution) {
        warnings.push(
          "Previous Institution could not be saved yet — it needs the pending previous_institution migration (20261226-add-lead-parity.sql or 20261226-lead-detail-parity.sql §1)."
        );
      }
    } else {
      return { ok: false, error: "Previous Institution could not be saved: " + prevError.message };
    }
  }

  // GPA / CGPA / technology — 20261226-lead-detail-parity.sql §1.
  const { error: gpaError } = await supabase
    .from("leads")
    .update({
      ssc_gpa: ssc.value,
      hsc_gpa: hsc.value,
      diploma_cgpa: diploma.value,
      diploma_technology: diplomaTechnology || null,
    })
    .eq("id", leadId);
  if (gpaError) {
    if (isMissingColumnError(gpaError)) {
      if (ssc.value !== null || hsc.value !== null || diploma.value !== null || diplomaTechnology) {
        warnings.push(
          "SSC / HSC GPA, Diploma CGPA and Diploma Technology could not be saved yet — they need the pending migration 20261226-lead-detail-parity.sql §1."
        );
      }
    } else {
      return { ok: false, error: "GPA details could not be saved: " + gpaError.message };
    }
  }

  await supabase.from("lead_notes").insert({
    lead_id: leadId,
    author_id: session.authId,
    author_name: session.profile?.full_name ?? "",
    kind: "system",
    body: `Academic details updated by ${session.profile?.full_name ?? "user"}.`,
    outcome: "",
  });

  await logActivity(supabase, session, {
    panel: PANELS.leads,
    action: "academic_updated",
    leadId,
    leadMobile: lead.mobile ?? "",
    detail: `Academic details updated${program ? ` (program: ${program})` : ""}.`,
  });

  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/leads");
  return { ok: true, warning: warnings.length > 0 ? warnings.join(" ") : undefined };
}
