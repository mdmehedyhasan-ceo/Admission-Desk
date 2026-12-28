"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite, canSeeAllLeads } from "@/lib/auth";
import { canAdmit } from "@/lib/can-admit";
import { logActivity, PANELS } from "@/lib/activity-log";
import { applyHandBack, type HandBackRow } from "@/app/(app)/handovers/actions";

/** DB visits.status values that the quick actions may set. */
const QUICK_STATUSES = ["visited", "no_show", "rescheduled", "admitted"];

export async function createVisit(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const leadId = String(formData.get("lead_id") ?? "");
  const leadName = String(formData.get("lead_name") ?? "").trim();
  const campus = String(formData.get("campus") ?? "mohakhali");
  const scheduledFor = String(formData.get("scheduled_for") ?? "");
  const notes = String(formData.get("notes") ?? "");
  if (!scheduledFor || !leadName) return;

  const supabase = await createServerSupabase();
  await supabase.from("visits").insert({
    lead_id: leadId || null,
    lead_name: leadName,
    campus,
    scheduled_for: scheduledFor,
    status: "upcoming",
    assigned_officer_id: session.authId,
    assigned_officer_name: session.profile?.full_name ?? "",
    followup_responsible: session.profile?.full_name ?? "",
    notes,
  });
  if (leadId) {
    await supabase.from("leads").update({ stage: "visit_scheduled" }).eq("id", leadId);
    await supabase.from("lead_notes").insert({
      lead_id: leadId,
      author_id: session.authId,
      author_name: session.profile?.full_name ?? "",
      kind: "visit",
      body: `Visit scheduled: ${scheduledFor} (${campus})`,
    });
  }
  await logActivity(supabase, session, {
    panel: PANELS.visits,
    action: "visit_scheduled",
    leadId: leadId || null,
    detail: `Visit scheduled for ${leadName} at ${campus} on ${scheduledFor}.`,
  });
  revalidatePath("/visits");
}

/**
 * Schedule a visit from /visits?lead=<id>. The form sends separate date and
 * time fields; the visit is stored with status "upcoming" (the DB has no
 * "scheduled" value) and the lead stage moves to visit_scheduled.
 */
export async function scheduleVisitForLead(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const leadId = String(formData.get("lead_id") ?? "");
  const campus = String(formData.get("campus") ?? "mohakhali");
  const date = String(formData.get("date") ?? "");
  const time = String(formData.get("time") ?? "");
  const notes = String(formData.get("notes") ?? "");
  if (!leadId || !date || !time) return;

  const supabase = await createServerSupabase();
  const { data: lead } = await supabase
    .from("leads")
    .select("id, name, owner_id")
    .eq("id", leadId)
    .single();
  if (!lead) return;
  // Officers may only schedule visits for leads they own or unassigned leads.
  if (
    !canSeeAllLeads(session) &&
    lead.owner_id !== null &&
    lead.owner_id !== session.authId
  ) {
    return;
  }

  const scheduledFor = new Date(`${date}T${time}:00+06:00`).toISOString();
  await supabase.from("visits").insert({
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
  await supabase.from("leads").update({ stage: "visit_scheduled" }).eq("id", leadId);
  await supabase.from("lead_notes").insert({
    lead_id: leadId,
    author_id: session.authId,
    author_name: session.profile?.full_name ?? "",
    kind: "visit",
    body: `Visit scheduled: ${date} ${time} (${campus})`,
  });
  await logActivity(supabase, session, {
    panel: PANELS.visits,
    action: "visit_scheduled",
    leadId,
    detail: `Visit scheduled for ${lead.name} at ${campus} on ${date} ${time}.`,
  });
  revalidatePath("/visits");
}

export async function updateVisitStatus(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!id || !QUICK_STATUSES.includes(status)) return;
  /* Counselors cannot admit (DataBrandix counselor deep dive §3.5) —
     a counselor reaching an admit action sees the access-denied page. */
  if (status === "admitted" && !canAdmit(session)) redirect("/access-denied");
  const supabase = await createServerSupabase();
  // Only the assigned officer or an admin may change a visit's status.
  const { data: existing } = await supabase
    .from("visits")
    .select("id, lead_id, lead_name, scheduled_for, status, assigned_officer_id")
    .eq("id", id)
    .single();
  if (!existing) return;
  if (
    !canSeeAllLeads(session) &&
    existing.assigned_officer_id !== session.authId
  ) {
    return;
  }
  const { data: visit } = await supabase
    .from("visits")
    .update({ status })
    .eq("id", id)
    .select("lead_id")
    .single();
  if (visit?.lead_id && (status === "visited" || status === "admitted")) {
    await supabase
      .from("leads")
      .update({ stage: status === "admitted" ? "admitted" : "visited" })
      .eq("id", visit.lead_id);
  }
  if (visit?.lead_id && status === "no_show") {
    /* No Show — the lead goes back to the counselor who handed it over
       (deep dive §3.4). Only when a handover exists for this lead; a
       walk-in with no handover simply stays with its owner. */
    const { data: handover } = await supabase
      .from("handovers")
      .select("id, lead_id, lead_name, from_officer, from_officer_id, to_officer_id, to_officer_name, status, reason, note")
      .eq("lead_id", visit.lead_id)
      .eq("status", "to_call")
      .order("handed_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (handover) {
      const when = existing.scheduled_for
        ? new Date(existing.scheduled_for).toISOString().slice(0, 10)
        : "";
      await applyHandBack(
        supabase,
        handover as HandBackRow,
        "No Show — student did not come",
        when ? `Visit scheduled for ${when} marked No Show.` : "Visit marked No Show.",
        session.profile?.full_name ?? "",
        session.authId
      );
    }
  }
  await logActivity(supabase, session, {
    panel: PANELS.visits,
    action: "visit_status_changed",
    leadId: visit?.lead_id ?? existing.lead_id ?? null,
    detail: `Visit status changed for ${existing.lead_name || "lead"}: ${existing.status || "—"} → ${status}.`,
  });
  revalidatePath("/visits");
  revalidatePath("/walk-in-worklist");
  revalidatePath("/walk-in-admin");
  revalidatePath("/walk-in");
  revalidatePath("/handovers");
  revalidatePath("/home");
}
