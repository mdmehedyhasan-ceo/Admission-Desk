"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite, type SessionUser } from "@/lib/auth";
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
 *     supabase/migrations/20261226-admission-journey-parity.sql, NOT applied).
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
 * Outcomes — exactly the seven in DataBrandix screenshot 3, in that order.
 * "Sudden Walk-in Visit" is only valid with Channel = Physical Visit (the
 * modal disables it otherwise and the server rejects it otherwise).
 *
 * Legacy outcomes REMOVED 2026-12-26 ("Call back later", "Not Interested"):
 * the deep-dive spec lists no per-channel outcome values at all, and
 * neither appears as a DataBrandix contact outcome anywhere in it —
 * "Not interested" exists only as a Lost Reason (spec §7 / LOST_REASONS),
 * and "Call back later" only in this CRM's own My Calls filter for legacy
 * rows. Disinterest is covered by Prospects = Declined. Rows already
 * stored with those outcomes keep matching in My Calls / the timeline /
 * Bad Contacts (all match case-insensitively on the stored string).
 * "Wrong number" uses the screenshot's lowercase-n casing; Bad Contacts
 * matching is case-insensitive so old "Wrong Number" rows still match.
 */
const OUTCOMES = [
  "Connected (talked)",
  "Sudden Walk-in Visit",
  "No answer",
  "Wrong number",
  "Switched off",
  "Unreachable",
  "Busy",
];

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

  if (!leadId) return { ok: false, error: "Lead is missing." };
  if (!CHANNELS.includes(channel)) return { ok: false, error: "Please select a channel." };
  if (!OUTCOMES.includes(outcome)) return { ok: false, error: "Please select an outcome." };
  if (outcome === "Sudden Walk-in Visit" && channel !== "physical_visit") {
    return { ok: false, error: "Sudden Walk-in Visit is only available for a Physical Visit." };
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
    .select("id, name, stage, owner_id, owner_name, lost_reason")
    .eq("id", leadId)
    .single();
  if (!lead) return { ok: false, error: "Lead not found." };
  if (!(await canActOnLead(session, lead))) {
    return { ok: false, error: "You can only log contacts on your own leads." };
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

  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/leads");
  revalidatePath("/desk");
  revalidatePath("/visits");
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

  return {
    ok: true,
    context: {
      stage: lead.stage,
      createdAt: lead.created_at,
      lastContactAt: lead.last_contact_at,
      contactCount: contacts.length,
      contacts,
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

/** Change stage from the Action dropdown (no contact log). */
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
