"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { isValidMobile, normaliseMobile, phoneDedupeKey } from "@/lib/format";
import type { LeadStage } from "@/lib/types";

export interface LeadActionResult {
  ok: boolean;
  error?: string;
  leadId?: string;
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

export async function createLead(
  _prevState: LeadActionResult,
  formData: FormData
): Promise<LeadActionResult> {
  const session = await requireUser();
  if (!canWrite(session)) return { ok: false, error: "Viewer শুধু দেখতে পারেন — লিড যোগ করা যাবে না।" };

  const name = String(formData.get("name") ?? "").trim();
  const mobile = normaliseMobile(String(formData.get("mobile") ?? ""));
  const email = String(formData.get("email") ?? "").trim();
  const program = String(formData.get("program") ?? "").trim();
  const programLevel = String(formData.get("program_level") ?? "Undergrad");
  const stage = String(formData.get("stage") ?? "new_lead") as LeadStage;
  const source = String(formData.get("source") ?? "web");
  const campus = String(formData.get("campus") ?? "") || null;
  const temperature = String(formData.get("temperature") ?? "warm");
  const nextFollowup = String(formData.get("next_followup_at") ?? "") || null;

  if (!name) return { ok: false, error: "লিডের নাম দিন।" };
  if (!isValidMobile(mobile)) return { ok: false, error: "সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)।" };
  if (!VALID_STAGES.includes(stage)) return { ok: false, error: "ভুল স্টেজ।" };

  const supabase = await createServerSupabase();
  const digits = phoneDedupeKey(mobile);

  // Dedupe by phone digits (like the extension: same number = same lead).
  const { data: existing } = await supabase
    .from("leads")
    .select("id, name")
    .eq("mobile_digits", digits)
    .maybeSingle();
  if (existing) {
    return { ok: false, error: `এই নম্বরে already একটি লিড আছে (${existing.name})।` };
  }

  const { data, error } = await supabase
    .from("leads")
    .insert({
      name,
      mobile,
      mobile_digits: digits,
      email,
      program,
      program_level: programLevel,
      stage,
      source,
      campus,
      temperature,
      owner_id: session.authId,
      owner_name: session.profile?.full_name ?? "",
      next_followup_at: nextFollowup,
    })
    .select("id")
    .single();
  if (error) return { ok: false, error: "লিড তৈরি হয়নি: " + error.message };

  await supabase.from("lead_notes").insert({
    lead_id: data.id,
    author_id: session.authId,
    author_name: session.profile?.full_name ?? "",
    kind: "system",
    body: "লিড তৈরি করা হয়েছে।",
  });

  revalidatePath("/leads");
  return { ok: true, leadId: data.id };
}

export async function addLeadNote(formData: FormData): Promise<void> {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const leadId = String(formData.get("lead_id") ?? "");
  const kind = String(formData.get("kind") ?? "note");
  const body = String(formData.get("body") ?? "").trim();
  const outcome = String(formData.get("outcome") ?? "");
  const nextFollowup = String(formData.get("next_followup_at") ?? "") || null;

  if (!leadId) return;
  if (!body) return;

  const supabase = await createServerSupabase();
  const { error } = await supabase.from("lead_notes").insert({
    lead_id: leadId,
    author_id: session.authId,
    author_name: session.profile?.full_name ?? "",
    kind,
    body,
    outcome,
  });
  if (error) return;

  // Call log updates last contact; follow-up date moves the lead forward.
  const patch: Record<string, string | null> = {};
  if (kind === "call") patch.last_contact_at = new Date().toISOString();
  if (nextFollowup) patch.next_followup_at = nextFollowup;
  if (Object.keys(patch).length > 0) {
    await supabase.from("leads").update(patch).eq("id", leadId);
  }

  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/desk");
}

export async function changeLeadStage(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const leadId = String(formData.get("lead_id") ?? "");
  const stage = String(formData.get("stage") ?? "") as LeadStage;
  const lostReason = String(formData.get("lost_reason") ?? "") || null;
  if (!leadId || !VALID_STAGES.includes(stage)) return;

  const supabase = await createServerSupabase();
  await supabase
    .from("leads")
    .update({ stage, lost_reason: stage === "rejected_lost" ? lostReason : null })
    .eq("id", leadId);
  await supabase.from("lead_notes").insert({
    lead_id: leadId,
    author_id: session.authId,
    author_name: session.profile?.full_name ?? "",
    kind: "system",
    body: `স্টেজ পরিবর্তন করা হয়েছে: ${stage}${lostReason ? ` (কারণ: ${lostReason})` : ""}`,
  });
  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/leads");
  revalidatePath("/desk");
}

export async function scheduleFollowup(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const leadId = String(formData.get("lead_id") ?? "");
  const at = String(formData.get("next_followup_at") ?? "");
  if (!leadId || !at) return;
  const supabase = await createServerSupabase();
  await supabase.from("leads").update({ next_followup_at: at }).eq("id", leadId);
  await supabase.from("lead_notes").insert({
    lead_id: leadId,
    author_id: session.authId,
    author_name: session.profile?.full_name ?? "",
    kind: "followup",
    body: `পরবর্তী ফলো-আপ নির্ধারণ: ${at}`,
  });
  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/desk");
}

export async function markLeadAdmitted(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const leadId = String(formData.get("lead_id") ?? "");
  const fee = Number(formData.get("fee") ?? 12500) || 12500;
  const type = String(formData.get("type") ?? "fresh");
  const referredBy = String(formData.get("referred_by") ?? "");
  const suId = String(formData.get("su_id") ?? "");
  if (!leadId) return;

  const supabase = await createServerSupabase();
  const { data: lead } = await supabase
    .from("leads")
    .select("name, program, owner_name")
    .eq("id", leadId)
    .single();
  if (!lead) return;

  await supabase.from("admissions").insert({
    lead_id: leadId,
    student_name: lead.name,
    su_id: suId,
    program: lead.program,
    fee,
    type,
    referred_by: referredBy,
    admitted_on: new Date().toISOString().slice(0, 10),
    followup_by: session.profile?.full_name ?? lead.owner_name,
  });
  await supabase.from("leads").update({ stage: "admitted" }).eq("id", leadId);
  await supabase.from("lead_notes").insert({
    lead_id: leadId,
    author_id: session.authId,
    author_name: session.profile?.full_name ?? "",
    kind: "system",
    body: `ভর্তি সম্পন্ন হয়েছে (ফি ৳${fee}, ${type === "fresh" ? "Fresh" : "Referral"})।`,
  });
  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/admissions");
  revalidatePath("/desk");
  redirect(`/leads/${leadId}`);
}

export async function handoverLead(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const leadId = String(formData.get("lead_id") ?? "");
  const toOfficerId = String(formData.get("to_officer_id") ?? "") || null;
  if (!leadId || !toOfficerId) return;

  const supabase = await createServerSupabase();
  const { data: officer } = await supabase
    .from("profiles_public")
    .select("full_name")
    .eq("id", toOfficerId)
    .single();
  const toOfficerName = officer?.full_name ?? "";
  if (!toOfficerName) return;
  const { data: lead } = await supabase
    .from("leads")
    .select("name, program")
    .eq("id", leadId)
    .single();
  if (!lead) return;

  await supabase.from("handovers").insert({
    lead_id: leadId,
    lead_name: lead.name,
    program: lead.program,
    from_officer: session.profile?.full_name ?? "",
    to_officer_id: toOfficerId,
    to_officer_name: toOfficerName,
  });
  await supabase
    .from("leads")
    .update({ owner_id: toOfficerId, owner_name: toOfficerName })
    .eq("id", leadId);
  await supabase.from("lead_notes").insert({
    lead_id: leadId,
    author_id: session.authId,
    author_name: session.profile?.full_name ?? "",
    kind: "system",
    body: `হ্যান্ডওভার করা হয়েছে: ${toOfficerName}-এর কাছে।`,
  });
  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/handovers");
  redirect("/handovers");
}
