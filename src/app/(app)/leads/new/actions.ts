"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite, canSeeAllLeads } from "@/lib/auth";
import { isValidMobile, normaliseMobile, phoneDedupeKey } from "@/lib/format";
import type { LeadStage } from "@/lib/types";

/**
 * English Add Lead action for /leads/new.
 *
 * NOTE: src/app/(app)/leads/actions.ts already has a createLead action, but
 * its messages are Bengali and that file is owned by another agent, so this
 * English version lives here, colocated with the Add Lead page. The insert
 * and mobile-dedupe logic mirror the existing action.
 *
 * FIELD WIRING (2026-12-26 rebuild, DataBrandix "Add Lead Contact Info"):
 * Wired to real `leads` columns: name, mobile, email, source, owner_id /
 * owner_name, program, program_level, campus, and special_note (saved as
 * the lead's first lead_notes row, as before). New leads always start at
 * stage "new_lead" — the form has no Stage field, matching DataBrandix.
 *
 * Visible but NOT wired — the form shows them (DataBrandix parity) but the
 * `leads` table has no column for them yet, so their values are read and
 * then dropped. See supabase/migrations/20261226-add-lead-parity.sql
 * (proposal only, NOT run) and the report for the full list:
 * whatsapp_on_mobile, qualification_type, previous_institution,
 * guardian_name, guardian_phone, dob, district, referrer_id, address,
 * added_by. (guardian_name / guardian_phone map to the parent_name /
 * parent_phone columns already proposed in
 * 20261225-databrandix-parity.sql §1.)
 */
export interface AddLeadResult {
  ok: boolean;
  error?: string;
  leadId?: string;
  intent?: "save" | "add_more";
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

  const intent =
    String(formData.get("intent") ?? "save") === "add_more" ? "add_more" : "save";

  // --- Wired fields -------------------------------------------------------
  const name = String(formData.get("name") ?? "").trim();
  const mobile = normaliseMobile(String(formData.get("mobile") ?? ""));
  const email = String(formData.get("email") ?? "").trim();
  const program = String(formData.get("program") ?? "").trim();
  const programLevelRaw = String(formData.get("program_level") ?? "").trim();
  const programLevel = programLevelRaw === "" ? "Undergrad" : programLevelRaw;
  const stage: LeadStage = "new_lead";
  const source = String(formData.get("source") ?? "").trim();
  const campusRaw = String(formData.get("campus") ?? "");
  const campus = VALID_CAMPUSES.includes(campusRaw) ? campusRaw : null;
  const specialNote = String(formData.get("special_note") ?? "").trim();

  // --- Visible but unwired fields (no column yet — read, then dropped) ----
  // Kept here deliberately so the field names stay in one place with the
  // migration proposal; do NOT insert them until the columns exist.
  const _unwired = {
    whatsappOnMobile: formData.get("whatsapp_on_mobile") === "on",
    qualificationType: String(formData.get("qualification_type") ?? "").trim(),
    previousInstitution: String(formData.get("previous_institution") ?? "").trim(),
    guardianName: String(formData.get("guardian_name") ?? "").trim(),
    guardianPhone: String(formData.get("guardian_phone") ?? "").trim(),
    dob: String(formData.get("dob") ?? "").trim(),
    district: String(formData.get("district") ?? "").trim(),
    referrerId: String(formData.get("referrer_id") ?? "").trim(),
    address: String(formData.get("address") ?? "").trim(),
    addedById: String(formData.get("added_by") ?? "").trim(),
  };
  void _unwired;

  // --- Validation ---------------------------------------------------------
  if (!name) return { ok: false, error: "Please enter the lead's name." };
  if (!isValidMobile(mobile)) {
    return { ok: false, error: "Please enter a valid mobile number (01XXXXXXXXX)." };
  }
  if (!source) return { ok: false, error: "Please choose a Lead Source." };
  if (!VALID_SOURCES.includes(source)) return { ok: false, error: "Invalid source." };
  if (!VALID_STAGES.includes(stage)) return { ok: false, error: "Invalid stage." };
  if (programLevel !== "Undergrad" && programLevel !== "Postgrad") {
    return { ok: false, error: "Invalid program level." };
  }

  // --- Lead Owner -----------------------------------------------------------
  // Officers can only own their own leads (the leads insert RLS policy
  // requires owner_id = auth.uid() for non-coordinators), so a submitted
  // owner other than self is forced back to self. Coordinators / Super
  // Admins may assign any officer; the id must belong to a real profile.
  const supabase = await createServerSupabase();
  let ownerId = String(formData.get("owner_id") ?? "").trim();
  if (!ownerId) return { ok: false, error: "Please choose a Lead Owner." };
  if (!canSeeAllLeads(session)) {
    ownerId = session.authId;
  }
  const { data: ownerProfile } = await supabase
    .from("profiles")
    .select("id, full_name")
    .eq("id", ownerId)
    .single();
  if (!ownerProfile) return { ok: false, error: "The chosen Lead Owner was not found." };
  const ownerName =
    (ownerProfile as { full_name: string }).full_name ?? "";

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
      owner_id: ownerId,
      owner_name: ownerName,
    })
    .select("id")
    .single();
  if (error) return { ok: false, error: "Lead could not be created: " + error.message };

  // The Special Note becomes the first lead_notes row; otherwise record
  // the creation. (A dedicated special_note column is proposed in
  // 20261226-add-lead-parity.sql for the "pinned at the top" behaviour.)
  await supabase.from("lead_notes").insert({
    lead_id: data.id,
    author_id: session.authId,
    author_name: session.profile?.full_name ?? "",
    kind: specialNote ? "note" : "system",
    body: specialNote || "Lead created.",
  });

  revalidatePath("/leads");
  return { ok: true, leadId: data.id, intent };
}
