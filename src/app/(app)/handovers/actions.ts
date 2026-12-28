"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite, type SessionUser } from "@/lib/auth";
import { HAND_BACK_REASONS } from "@/lib/constants";
import { logActivity, PANELS } from "@/lib/activity-log";
import {
  isContactLogRow,
  parseContactBody,
} from "@/components/leads/log-contact-format";

export interface HandoverActionResult {
  ok: boolean;
  error?: string;
  /** Set when the handover saved but reason/note could not be stored on
   *  the handover row itself (proposal migration not applied yet) — they
   *  are on the lead's timeline note instead. */
  warning?: string;
}

/*
 * Handover flow — Education Counselor (the lead's owner, role 'officer')
 * hands a Positive lead to an Admission Officer (front desk).
 *
 * Who can initiate: any lead owner, plus Super Admin / Coordinator.
 * Viewers are read-only. Who can receive: profiles with role 'officer'
 * only (Admission Officers). There is no separate 'counselor' role in
 * the roles system — a counselor IS an officer who owns the lead.
 *
 * What changes: one public.handovers row is created (status 'to_call'),
 * the lead's owner_id / owner_name move to the receiving officer, and a
 * 'system' lead note records the handover on the timeline. The lead then
 * shows in the receiver's own-leads views (owner_id) and in /handovers
 * (filtered by to_officer_id for non-admins).
 *
 * Positive gate (enforced server-side): the lead's latest contact log
 * must have Prospects = Positive. Prospects live only on the latest
 * contact log's "Prospects: …" line (no leads.prospects column yet).
 *
 * Reason / note / from_officer_id have NO columns on public.handovers
 * today — see supabase/migrations/20261226-handovers-parity.sql (NOT
 * applied). The insert first tries with those columns so it starts
 * working the moment the migration is applied; until then it retries
 * without them and keeps the reason + note in the timeline note.
 */

const HANDOVER_REASONS = [
  "Ready for admission",
  "Wants to visit campus",
  "Asked about fees",
  "Needs follow-up by front desk",
  "Other",
] as const;

function isAdmin(session: SessionUser): boolean {
  const role = session.profile?.role;
  return role === "super_admin" || role === "coordinator";
}

/** Officers may hand over only their own leads (or unassigned ones); admins any. */
function canHandOver(session: SessionUser, lead: { owner_id: string | null }): boolean {
  if (!canWrite(session)) return false;
  if (isAdmin(session)) return true;
  return lead.owner_id === null || lead.owner_id === session.authId;
}

export async function createHandover(
  _prevState: HandoverActionResult,
  formData: FormData
): Promise<HandoverActionResult> {
  const session = await requireUser();
  if (!canWrite(session)) {
    return { ok: false, error: "Viewers are read-only and cannot hand over leads." };
  }

  const leadId = String(formData.get("lead_id") ?? "");
  const toOfficerId = String(formData.get("to_officer_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();
  if (!leadId) return { ok: false, error: "Lead is missing." };
  if (!toOfficerId) return { ok: false, error: "Please select an Admission Officer." };
  if (!reason || !(HANDOVER_REASONS as readonly string[]).includes(reason)) {
    return { ok: false, error: "Please select a handover reason." };
  }

  const supabase = await createServerSupabase();
  const { data: lead } = await supabase
    .from("leads")
    .select("id, name, program, stage, owner_id, owner_name")
    .eq("id", leadId)
    .single();
  if (!lead) return { ok: false, error: "Lead not found." };
  if (!canHandOver(session, lead)) {
    return { ok: false, error: "You can only hand over your own leads." };
  }
  if (lead.stage === "admitted" || lead.stage === "rejected_lost") {
    return { ok: false, error: "Admitted or lost leads cannot be handed over." };
  }
  if (lead.owner_id === toOfficerId) {
    return { ok: false, error: "That officer already owns this lead." };
  }

  // Positive gate: the latest contact log must rate the lead Positive.
  const { data: notes } = await supabase
    .from("lead_notes")
    .select("kind, body")
    .eq("lead_id", leadId)
    .order("created_at", { ascending: false })
    .limit(50);
  const latestContact = (notes ?? []).find((n) => isContactLogRow(n.kind, n.body));
  const latestProspects = latestContact ? parseContactBody(latestContact.body).prospects : "";
  if (latestProspects !== "positive") {
    return {
      ok: false,
      error: "Only Positive leads can be handed over — log a Positive contact first.",
    };
  }

  // Receiver must be an Admission Officer (role 'officer').
  const { data: officer } = await supabase
    .from("profiles_public")
    .select("id, full_name, role")
    .eq("id", toOfficerId)
    .single();
  if (!officer || officer.role !== "officer") {
    return { ok: false, error: "Please select an Admission Officer." };
  }

  const fromName = session.profile?.full_name ?? "";
  const timelineBody =
    `Lead handed over from ${lead.owner_name || fromName || "Unassigned"} to ${officer.full_name} (reason: ${reason}).` +
    (note ? ` Note: ${note}` : "");

  // Try with the proposal-migration columns first; fall back to the
  // columns that exist today when they are missing.
  let warning: string | undefined;
  const { error: handoverError } = await supabase.from("handovers").insert({
    lead_id: leadId,
    lead_name: lead.name ?? "",
    program: lead.program ?? "",
    from_officer: fromName,
    from_officer_id: session.authId,
    to_officer_id: toOfficerId,
    to_officer_name: officer.full_name,
    status: "to_call",
    reason,
    note,
  });
  if (handoverError) {
    const missingColumn =
      handoverError.code === "PGRST204" ||
      handoverError.code === "42703" ||
      /reason|note|from_officer_id/.test(handoverError.message ?? "");
    if (!missingColumn) {
      return { ok: false, error: "Handover could not be saved: " + handoverError.message };
    }
    const { error: retryError } = await supabase.from("handovers").insert({
      lead_id: leadId,
      lead_name: lead.name ?? "",
      program: lead.program ?? "",
      from_officer: fromName,
      to_officer_id: toOfficerId,
      to_officer_name: officer.full_name,
      status: "to_call",
    });
    if (retryError) {
      return { ok: false, error: "Handover could not be saved: " + retryError.message };
    }
    warning =
      "Handed over, but the reason and note are only on the lead's timeline for now — they need the pending handovers migration (see 20261226-handovers-parity.sql) to be stored on the handover itself.";
  }

  const { error: leadError } = await supabase
    .from("leads")
    .update({
      owner_id: toOfficerId,
      owner_name: officer.full_name,
      updated_at: new Date().toISOString(),
    })
    .eq("id", leadId);
  if (leadError) {
    return { ok: false, error: "Handover saved but the lead owner could not be changed: " + leadError.message };
  }

  await supabase.from("lead_notes").insert({
    lead_id: leadId,
    author_id: session.authId,
    author_name: fromName,
    kind: "system",
    body: timelineBody,
    outcome: "",
  });

  await logActivity(supabase, session, {
    panel: PANELS.handovers,
    action: "handover_created",
    leadId,
    detail: `Lead handed over from ${lead.owner_name || fromName || "Unassigned"} to ${officer.full_name} (reason: ${reason}).`,
  });

  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/leads");
  revalidatePath("/desk");
  revalidatePath("/handovers");
  return { ok: true, warning };
}

export async function markHandoverDone(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createServerSupabase();
  const { data: handover } = await supabase
    .from("handovers")
    .select("id, lead_id, lead_name, to_officer_name")
    .eq("id", id)
    .single();
  await supabase.from("handovers").update({ status: "done" }).eq("id", id);
  await logActivity(supabase, session, {
    panel: PANELS.handovers,
    action: "handover_done",
    leadId: handover?.lead_id ?? null,
    detail: `Handover marked done for ${handover?.lead_name || "lead"} (to ${handover?.to_officer_name || "—"}).`,
  });
  revalidatePath("/handovers");
  revalidatePath("/desk");
}

/*
 * Handed-back flow — DataBrandix counselor deep dive (2026-12-26, §3.4).
 * When a scheduled visit is a No Show, or the student came but was not
 * admitted, the lead RETURNS to the counselor who handed it over:
 *   - the lead's owner reverts to the handover's from_officer,
 *   - the handover status becomes Returned / Handed Back with a "Why it
 *     came back" reason (required input),
 *   - the lead appears in the counselor's Handovers "back to you" list
 *     with a follow-up due + the original handover note.
 *
 * Storage: handovers.status 'handed_back' + returned_reason / returned_at
 * live in the proposal migration supabase/migrations/
 * 20261226-handed-back-parity.sql (NOT applied). Until then the action
 * tries the full update, then status-only, then reason-only, and ALWAYS
 * records the return (reason + follow-up due) in a 'system' lead note,
 * so the return is never lost and the Handovers page can derive
 * "Returned" from the note. The lead-owner revert, follow-up and stage
 * move use columns that exist today and always apply.
 */

/** Follow-up due for a returned lead: tomorrow 11:00 Asia/Dhaka. */
function tomorrowElevenDhaka(): string {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  d.setUTCHours(5, 0, 0, 0); // 11:00 at UTC+6
  return d.toISOString();
}

function fmtDayMonth(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}-${mm}-${d.getFullYear()}`;
}

export interface HandBackRow {
  id: string;
  lead_id: string;
  lead_name: string;
  from_officer: string;
  from_officer_id?: string | null;
  to_officer_id: string | null;
  to_officer_name: string;
  status: string;
  reason?: string | null;
  note?: string | null;
}

/**
 * Apply a hand-back for one handover row. Shared by the manual
 * handBackHandover form action and the automatic No Show hand-back in
 * visits/actions.ts. Returns ok:false only when the handover row itself
 * cannot be read; column-level failures degrade to a warning instead.
 */
export async function applyHandBack(
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  handover: HandBackRow,
  reason: string,
  detail: string,
  actorName: string,
  actorId: string | null = null
): Promise<{ ok: boolean; warning?: string }> {
  const returnedAt = new Date().toISOString();
  const followupAt = tomorrowElevenDhaka();

  // Resolve who the lead goes back to: the handover's from_officer_id
  // (proposal column), else a profile lookup by the stored from_officer
  // name. If neither resolves, the owner stays put and the note says so.
  let returnToId: string | null = handover.from_officer_id ?? null;
  if (!returnToId && handover.from_officer) {
    const { data: profile } = await supabase
      .from("profiles_public")
      .select("id")
      .eq("full_name", handover.from_officer)
      .limit(1)
      .maybeSingle();
    returnToId = profile?.id ?? null;
  }
  const returnToName = handover.from_officer || "the counselor";

  // Handover row: try full update, then status-only, then reason-only.
  // A failed status update means the 'handed_back' check value is not
  // live yet (proposal migration not applied); a failed reason update
  // means the returned_* columns are not live yet.
  let warning: string | undefined;
  const full = await supabase
    .from("handovers")
    .update({ status: "handed_back", returned_reason: reason, returned_at: returnedAt })
    .eq("id", handover.id);
  if (full.error) {
    const statusOnly = await supabase
      .from("handovers")
      .update({ status: "handed_back" })
      .eq("id", handover.id);
    if (statusOnly.error) {
      const reasonOnly = await supabase
        .from("handovers")
        .update({ returned_reason: reason, returned_at: returnedAt })
        .eq("id", handover.id);
      if (reasonOnly.error) {
        warning =
          "Lead returned, but the handover row could not record it yet — it needs the pending handed-back migration (see 20261226-handed-back-parity.sql); the reason is on the lead's timeline.";
      } else {
        warning =
          "Lead returned, but the handover status could not be set to Handed Back yet — it needs the pending handed-back migration (see 20261226-handed-back-parity.sql); the reason is stored on the row and the timeline.";
      }
    } else if (!warning) {
      warning =
        "Lead returned, but the return reason could not be stored on the handover row yet — it needs the pending handed-back migration (see 20261226-handed-back-parity.sql); the reason is on the lead's timeline.";
    }
  }

  // Lead: owner reverts to the counselor, follow-up due tomorrow 11:00,
  // stage back to In Contact when it was sitting in a visit stage.
  const { data: lead } = await supabase
    .from("leads")
    .select("id, stage")
    .eq("id", handover.lead_id)
    .single();
  if (lead) {
    const updates: {
      owner_id?: string | null;
      owner_name: string;
      next_followup_at: string;
      stage?: string;
      updated_at: string;
    } = {
      owner_name: returnToName,
      next_followup_at: followupAt,
      updated_at: new Date().toISOString(),
    };
    if (returnToId) updates.owner_id = returnToId;
    if (lead.stage === "visit_scheduled" || lead.stage === "visited") {
      updates.stage = "in_contact";
    }
    await supabase.from("leads").update(updates).eq("id", handover.lead_id);
  }

  // Timeline note — the durable record of the return, with the reason.
  // The Handovers page parses "Handed back to …: <reason>" when the
  // handover row itself has no returned_reason stored.
  await supabase.from("lead_notes").insert({
    lead_id: handover.lead_id,
    author_id: actorId,
    author_name: actorName,
    kind: "system",
    body:
      `Handed back to ${returnToName}: ${reason}.` +
      (detail ? ` ${detail}` : "") +
      ` Follow-up due ${fmtDayMonth(followupAt)} 11:00 AM.` +
      (returnToId ? "" : " (Previous owner could not be resolved, so the lead owner was left unchanged.)"),
    outcome: "",
  });

  return { ok: true, warning };
}

/**
 * Manual hand-back from the Handovers page: the receiving officer (or a
 * Super Admin / Coordinator) sends the lead back to the counselor with a
 * required "Why it came back" reason. Plain form action (same pattern as
 * markHandoverDone): invalid submissions are ignored and the page
 * refreshes; the reason select is required in the form itself.
 */
export async function handBackHandover(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const handoverId = String(formData.get("handover_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  const detail = String(formData.get("detail") ?? "").trim();
  if (!handoverId) return;
  if (!reason || !(HAND_BACK_REASONS as readonly string[]).includes(reason)) return;

  const supabase = await createServerSupabase();
  const { data: handover } = await supabase
    .from("handovers")
    .select("id, lead_id, lead_name, from_officer, from_officer_id, to_officer_id, to_officer_name, status, reason, note")
    .eq("id", handoverId)
    .single();
  if (!handover) return;
  const isAdmin = session.profile?.role === "super_admin" || session.profile?.role === "coordinator";
  if (!isAdmin && handover.to_officer_id !== session.authId) return;
  if (handover.status !== "to_call") return;

  await applyHandBack(
    supabase,
    handover as HandBackRow,
    reason,
    detail,
    session.profile?.full_name ?? "",
    session.authId
  );
  await logActivity(supabase, session, {
    panel: PANELS.handovers,
    action: "handover_handed_back",
    leadId: handover.lead_id,
    detail: `Handover handed back for ${handover.lead_name || "lead"} to ${handover.from_officer || "the counselor"} (reason: ${reason}).`,
  });
  revalidatePath("/handovers");
  revalidatePath("/desk");
  revalidatePath("/home");
  revalidatePath(`/leads/${handover.lead_id}`);
  revalidatePath("/visits");
}
