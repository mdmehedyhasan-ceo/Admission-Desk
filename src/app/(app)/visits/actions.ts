"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite, canSeeAllLeads } from "@/lib/auth";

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
  revalidatePath("/visits");
}

export async function updateVisitStatus(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!id || !QUICK_STATUSES.includes(status)) return;
  const supabase = await createServerSupabase();
  // Only the assigned officer or an admin may change a visit's status.
  const { data: existing } = await supabase
    .from("visits")
    .select("id, assigned_officer_id")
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
  revalidatePath("/visits");
  revalidatePath("/walk-in-worklist");
  revalidatePath("/walk-in-admin");
  revalidatePath("/walk-in");
}
