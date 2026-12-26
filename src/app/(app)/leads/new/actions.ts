"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { isValidMobile, normaliseMobile, phoneDedupeKey } from "@/lib/format";
import type { LeadStage } from "@/lib/types";

/**
 * English Add Lead action for /leads/new.
 *
 * NOTE: src/app/(app)/leads/actions.ts already has a createLead action, but
 * its messages are Bengali and that file is owned by another agent, so this
 * English version lives here, colocated with the Add Lead page. The insert
 * and mobile-dedupe logic mirror the existing action.
 */
export interface AddLeadResult {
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

const VALID_SOURCES = ["web", "facebook", "referral", "walk_in", "phone"];
const VALID_CAMPUSES = ["mohakhali", "panthapath", "uttara"];

export async function createLeadEnglish(
  _prevState: AddLeadResult,
  formData: FormData
): Promise<AddLeadResult> {
  const session = await requireUser();
  if (!canWrite(session)) {
    return { ok: false, error: "Viewers are read-only — you cannot add a lead." };
  }

  const name = String(formData.get("name") ?? "").trim();
  const mobile = normaliseMobile(String(formData.get("mobile") ?? ""));
  const email = String(formData.get("email") ?? "").trim();
  const program = String(formData.get("program") ?? "").trim();
  const programLevel = String(formData.get("program_level") ?? "Undergrad");
  const stage = String(formData.get("stage") ?? "new_lead") as LeadStage;
  const source = String(formData.get("source") ?? "web");
  const campusRaw = String(formData.get("campus") ?? "");
  const campus = VALID_CAMPUSES.includes(campusRaw) ? campusRaw : null;
  const notes = String(formData.get("notes") ?? "").trim();

  if (!name) return { ok: false, error: "Please enter the lead's name." };
  if (!isValidMobile(mobile)) {
    return { ok: false, error: "Please enter a valid mobile number (01XXXXXXXXX)." };
  }
  if (!VALID_STAGES.includes(stage)) return { ok: false, error: "Invalid stage." };
  if (!VALID_SOURCES.includes(source)) return { ok: false, error: "Invalid source." };
  if (programLevel !== "Undergrad" && programLevel !== "Postgrad") {
    return { ok: false, error: "Invalid program level." };
  }

  const supabase = await createServerSupabase();
  const digits = phoneDedupeKey(mobile);

  // Mobile dedupe: same number = same lead.
  const { data: existing } = await supabase
    .from("leads")
    .select("id, name")
    .eq("mobile_digits", digits)
    .maybeSingle();
  if (existing) {
    return { ok: false, error: "A lead with this mobile number already exists" };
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
      owner_id: session.authId,
      owner_name: session.profile?.full_name ?? "",
    })
    .select("id")
    .single();
  if (error) return { ok: false, error: "Lead could not be created: " + error.message };

  // Notes become the first lead_notes row; otherwise record the creation.
  await supabase.from("lead_notes").insert({
    lead_id: data.id,
    author_id: session.authId,
    author_name: session.profile?.full_name ?? "",
    kind: notes ? "note" : "system",
    body: notes || "Lead created.",
  });

  revalidatePath("/leads");
  return { ok: true, leadId: data.id };
}
