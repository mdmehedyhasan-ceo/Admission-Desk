"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite, type SessionUser } from "@/lib/auth";
import { canAdmit } from "@/lib/can-admit";
import { LOST_REASONS } from "@/lib/constants";
import type { LeadStage } from "@/lib/types";
import { STAGE_EN_LABELS } from "./stage-labels";
import {
  buildContactBody,
  formatDateTimeNoComma,
  isContactLogRow,
} from "@/components/leads/log-contact-format";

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

/** Officers may act only on their own leads (or unassigned ones); admins on any. */
async function canActOnLead(
  session: SessionUser,
  lead: { owner_id: string | null }
): Promise<boolean> {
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
  const isVisitFlow = channel === "physical_visit" && outcome === "Sudden Walk-in Visit";
  const VISIT_FLOW_MOVES = ["stay", "visited", "admitted", "visit_scheduled"];
  const allowedMoves = isVisitFlow ? VISIT_FLOW_MOVES : (MOVE_BY_PROSPECTS[prospects] ?? []);
  if (!allowedMoves.includes(move)) {
    return { ok: false, error: "That stage move is not available for this prospect rating." };
  }
  if (move === "rejected_lost" && !LOST_REASONS.includes(lostReason)) {
    return { ok: false, error: "Please select a lost reason." };
  }
  if (move === "admitted" && !(ADMISSION_POLICIES as readonly string[]).includes(admissionPolicy)) {
    return { ok: false, error: "Please select an admission policy." };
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
    .select("id, name, stage, owner_id, owner_name, lost_reason, program, source")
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
  }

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
  await requireUser();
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

/** Save the Admission Journey panel: prospect rating + assigned campus. */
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
  if (!leadId) return { ok: false, error: "Lead is missing." };
  if (prospects && !PROSPECTS.includes(prospects as (typeof PROSPECTS)[number])) {
    return { ok: false, error: "Please select a valid prospect rating." };
  }
  if (campusRaw && !CAMPUSES.includes(campusRaw as (typeof CAMPUSES)[number])) {
    return { ok: false, error: "Please select a valid campus." };
  }

  const supabase = await createServerSupabase();
  const { data: lead } = await supabase
    .from("leads")
    .select("id, owner_id, campus")
    .eq("id", leadId)
    .single();
  if (!lead) return { ok: false, error: "Lead not found." };
  if (!(await canActOnLead(session, lead))) {
    return { ok: false, error: "You can only edit the journey of your own leads." };
  }

  // Assigned Campus lives on leads.campus today, so it saves immediately.
  const campus = campusRaw || null;
  const { error: campusError } = await supabase
    .from("leads")
    .update({ campus, updated_at: new Date().toISOString() })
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
  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/desk");
  return { ok: true };
}

/** Reassign the lead to another officer (Super Admin / Coordinator only). */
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
  const { data: officer } = await supabase
    .from("profiles_public")
    .select("full_name")
    .eq("id", toOfficerId)
    .single();
  if (!officer) return { ok: false, error: "Officer not found." };
  const { data: lead } = await supabase
    .from("leads")
    .select("id, owner_name")
    .eq("id", leadId)
    .single();
  if (!lead) return { ok: false, error: "Lead not found." };

  const { error } = await supabase
    .from("leads")
    .update({ owner_id: toOfficerId, owner_name: officer.full_name })
    .eq("id", leadId);
  if (error) return { ok: false, error: "Lead could not be reassigned: " + error.message };

  await supabase.from("lead_notes").insert({
    lead_id: leadId,
    author_id: session.authId,
    author_name: session.profile?.full_name ?? "",
    kind: "system",
    body: `Lead reassigned from ${lead.owner_name || "Unassigned"} to ${officer.full_name}.`,
    outcome: "",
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
    .select("id, name, stage, owner_id")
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
