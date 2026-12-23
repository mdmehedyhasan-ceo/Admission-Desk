"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";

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
      body: `ভিজিট নির্ধারণ করা হয়েছে: ${scheduledFor} (${campus})`,
    });
  }
  revalidatePath("/visits");
}

export async function updateVisitStatus(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!id || !status) return;
  const supabase = await createServerSupabase();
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
}
