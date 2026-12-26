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

const CHANNELS = [
  "phone_call",
  "whatsapp_call",
  "whatsapp",
  "sms",
  "email",
  "in_person",
  "note",
] as const;
type Channel = (typeof CHANNELS)[number];

const CHANNEL_LABELS: Record<Channel, string> = {
  phone_call: "Phone Call",
  whatsapp_call: "WhatsApp Call",
  whatsapp: "WhatsApp",
  sms: "SMS",
  email: "Email",
  in_person: "In-person",
  note: "Note",
};

/** lead_notes.kind for a channel: only Phone Call has a 'call' kind. */
const CHANNEL_KIND: Record<Channel, "call" | "note"> = {
  phone_call: "call",
  whatsapp_call: "note",
  whatsapp: "note",
  sms: "note",
  email: "note",
  in_person: "note",
  note: "note",
};

/** Must match the OUTCOMES list in components/leads/LogContactModal.tsx. */
const OUTCOMES = [
  "Connected (talked)",
  "No answer",
  "Switched off",
  "Unreachable",
  "Call back later",
  "Busy",
  "Wrong Number",
  "Not Interested",
];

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

  if (!leadId) return { ok: false, error: "Lead is missing." };
  if (!CHANNELS.includes(channel)) return { ok: false, error: "Please select a channel." };
  if (!OUTCOMES.includes(outcome)) return { ok: false, error: "Please select an outcome." };
  if (!note) return { ok: false, error: "Please write a note." };
  if (!PROSPECTS.includes(prospects as (typeof PROSPECTS)[number])) {
    return { ok: false, error: "Please select a prospect rating." };
  }
  const allowedMoves = MOVE_BY_PROSPECTS[prospects] ?? [];
  if (!allowedMoves.includes(move)) {
    return { ok: false, error: "That stage move is not available for this prospect rating." };
  }
  if (move === "rejected_lost" && !LOST_REASONS.includes(lostReason)) {
    return { ok: false, error: "Please select a lost reason." };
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
    .select("id, stage, owner_id, lost_reason")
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
  const body = buildContactBody({
    channelLabel,
    prospectsLabel: PROSPECT_LABELS[prospects],
    note,
    summary,
    nextFollowupLabel: formatDateTimeNoComma(nextFollowupAt),
    durationMinutes: duration,
    reminderOn,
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

  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/leads");
  revalidatePath("/desk");
  return { ok: true };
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
