"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canSeeAllLeads } from "@/lib/auth";
import { logActivity, PANELS } from "@/lib/activity-log";

/** Assign an unassigned lead to an officer from the distribution queue.
    Only Super Admin / Coordinator can assign; officers see the queue
    read-only. Sets owner_id and owner_name on the lead. */
export async function assignLead(formData: FormData) {
  const session = await requireUser();
  if (!canSeeAllLeads(session)) return;
  const leadId = String(formData.get("lead_id") ?? "");
  const officerId = String(formData.get("officer_id") ?? "");
  if (!leadId || !officerId) return;

  const supabase = await createServerSupabase();
  const { data: officer } = await supabase
    .from("profiles_public")
    .select("id, full_name, role, approved")
    .eq("id", officerId)
    .single();
  if (!officer || !officer.approved) return;
  if (!["officer", "coordinator", "super_admin"].includes(officer.role)) return;

  const { data: lead } = await supabase
    .from("leads")
    .select("id, name, mobile, owner_id")
    .eq("id", leadId)
    .single();
  if (!lead || lead.owner_id) return; // Only unassigned leads can be assigned here.

  await supabase
    .from("leads")
    .update({ owner_id: officerId, owner_name: officer.full_name })
    .eq("id", leadId);
  await supabase.from("lead_notes").insert({
    lead_id: leadId,
    author_id: session.authId,
    author_name: session.profile?.full_name ?? "",
    kind: "system",
    body: `Assigned to ${officer.full_name} from the Lead Distribution queue.`,
  });
  await logActivity(supabase, session, {
    panel: PANELS.distribution,
    action: "lead_transferred",
    leadId,
    leadMobile: lead.mobile ?? "",
    detail: `Lead ${lead.name || ""} assigned to ${officer.full_name} from the Lead Distribution queue.`,
  });
  revalidatePath("/distribution");
}
