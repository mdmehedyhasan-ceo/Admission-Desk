"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite, canSeeAllLeads } from "@/lib/auth";
import { normaliseMobile } from "@/lib/format";
import { logActivity, PANELS } from "@/lib/activity-log";

/**
 * Save a walk-in visit. There is no walk-in table: a walk-in is stored as
 * a leads row (source "walk_in", stage "visit_scheduled") PLUS a visits row
 * (status "upcoming" — the visits table has no "waiting" value, so an open
 * walk-in waiting to be seen is stored as "upcoming" and shown as Waiting
 * in the walk-in screens).
 */
export async function createWalkIn(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;

  const name = String(formData.get("student_name") ?? "").trim();
  const mobile = String(formData.get("mobile") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const campus = String(formData.get("campus") ?? "");
  const programLevel = String(formData.get("program_level") ?? "");
  const program = String(formData.get("program") ?? "");
  const officerId = String(formData.get("officer_id") ?? "") || session.authId;
  const date = String(formData.get("date") ?? "");
  const time = String(formData.get("time") ?? "");
  const notes = String(formData.get("notes") ?? "").trim();
  if (!name || !mobile || !campus || !programLevel || !program || !date || !time) return;
  if (!["mohakhali", "panthapath", "uttara"].includes(campus)) return;

  const supabase = await createServerSupabase();

  // The selected officer must be a real, writable profile. Officers may only
  // register walk-ins for themselves; admins may pick any officer.
  const { data: officer } = await supabase
    .from("profiles")
    .select("id, full_name, role")
    .eq("id", officerId)
    .single();
  if (!officer || officer.role === "viewer") return;
  if (!canSeeAllLeads(session) && officer.id !== session.authId) return;

  const mobileDigits = normaliseMobile(mobile);
  const scheduledFor = new Date(`${date}T${time}:00+06:00`).toISOString();

  const { data: lead, error: leadError } = await supabase
    .from("leads")
    .insert({
      name,
      mobile,
      mobile_digits: mobileDigits,
      email,
      program,
      program_level: programLevel,
      stage: "visit_scheduled",
      source: "walk_in",
      campus,
      owner_id: officer.id,
      owner_name: officer.full_name,
    })
    .select("id")
    .single();
  if (leadError || !lead) return;

  await supabase.from("visits").insert({
    lead_id: lead.id,
    lead_name: name,
    campus,
    scheduled_for: scheduledFor,
    status: "upcoming",
    assigned_officer_id: officer.id,
    assigned_officer_name: officer.full_name,
    followup_responsible: officer.full_name,
    notes,
  });
  await supabase.from("lead_notes").insert({
    lead_id: lead.id,
    author_id: session.authId,
    author_name: session.profile?.full_name ?? "",
    kind: "visit",
    body: `Walk-in visit registered at ${campus} on ${date} ${time}.`,
  });

  await logActivity(supabase, session, {
    panel: PANELS.visits,
    action: "walkin_created",
    leadId: lead.id,
    leadMobile: mobile,
    detail: `Walk-in visit registered for ${name} at ${campus} on ${date} ${time}.`,
  });
  await logActivity(supabase, session, {
    panel: PANELS.leads,
    action: "lead_created",
    leadId: lead.id,
    leadMobile: mobile,
    detail: `Lead created: ${name} (${program}).`,
  });

  revalidatePath("/walk-in");
  revalidatePath("/walk-in-worklist");
  revalidatePath("/walk-in-admin");
  redirect("/walk-in?saved=1");
}
