"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite, canSeeAllLeads } from "@/lib/auth";
import { isValidMobile, normaliseMobile, phoneDedupeKey } from "@/lib/format";
import type { LeadStage } from "@/lib/types";
import { fetchTeamMembers } from "@/lib/team-members";
import { logActivity, PANELS } from "@/lib/activity-log";
import {
  insertReassignNote,
  isMissingColumnError,
  leadsHasColumn,
  NO_LOGIN_ADDED_BY_MESSAGE,
  NO_LOGIN_OWNER_MESSAGE,
  resolveOwnerTarget,
} from "@/lib/lead-owner";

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
 * Owner / Added By (2026-12-28): the pickers list ALL Active employees
 * from the directory (src/lib/team-members.ts). With a login the code
 * sets owner_id + owner_employee_id (+ added_by_id); without a login it
 * sets only the employee link + name and leaves the auth id NULL — but
 * only after proposal migration 20261228-lead-owner-employee.sql runs.
 * Until then a no-login choice is refused with an honest message, and
 * a with-login choice works exactly as before (see src/lib/lead-owner.ts).
 * When the chosen owner is someone other than the creator, the creation
 * also writes the standard "Lead reassigned from Unassigned to …"
 * timeline row, like reassignOfficer.
 *
 * Visible but NOT wired — the form shows them (DataBrandix parity) but the
 * `leads` table has no column for them yet, so their values are read and
 * then dropped. See supabase/migrations/20261226-add-lead-parity.sql
 * (proposal only, NOT run) and the report for the full list:
 * whatsapp_on_mobile, qualification_type, previous_institution,
 * guardian_name, guardian_phone, dob, district, referrer_id, address.
 * (guardian_name / guardian_phone map to the parent_name /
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
  // added_by is NOT in this list any more: it is wired below via
  // src/lib/lead-owner.ts (added_by_id / added_by_name from
  // 20261226-add-lead-parity.sql + added_by_employee_id from
  // 20261228-lead-owner-employee.sql, both proposal-only).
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
  // The picker lists ALL Active employees from the directory
  // (src/lib/team-members.ts), not just login accounts. Officers can
  // only own their own leads (the leads insert RLS policy requires
  // owner_id = auth.uid() for non-coordinators), so a submitted owner
  // other than self is forced back to self. Coordinators / Super Admins
  // may assign any employee; the value must resolve to a roster member.
  // RULE (20261228-lead-owner-employee.sql, proposal only): with a
  // login, set owner_id + owner_employee_id + owner_name; without a
  // login, set owner_employee_id + owner_name and leave owner_id NULL.
  // Until that migration runs, a no-login owner is refused with an
  // honest message — never silently stored as a name-only owner.
  const supabase = await createServerSupabase();
  const teamMembers = await fetchTeamMembers();
  const ownerRaw = String(formData.get("owner_id") ?? "").trim();
  if (!ownerRaw) return { ok: false, error: "Please choose a Lead Owner." };
  let ownerTarget = await resolveOwnerTarget(ownerRaw, teamMembers);
  if (!canSeeAllLeads(session)) {
    ownerTarget =
      teamMembers.find((m) => m.authId === session.authId) ?? ownerTarget;
    if (!ownerTarget || ownerTarget.authId !== session.authId) {
      // Current user has no roster row — fall back to the legacy
      // login-only path (owner = self by auth id).
      ownerTarget = undefined;
    }
  }
  let ownerId: string | null = null;
  let ownerEmployeeId: string | null = null;
  let ownerName = "";
  if (ownerTarget) {
    ownerEmployeeId = ownerTarget.employeeId;
    ownerName = ownerTarget.name;
    ownerId = ownerTarget.hasProfile ? ownerTarget.authId : null;
    if (!ownerTarget.hasProfile && !(await leadsHasColumn(supabase, "owner_employee_id"))) {
      return { ok: false, error: NO_LOGIN_OWNER_MESSAGE };
    }
  } else {
    // Legacy path: no roster row for the owner (officer without an
    // employees row) — resolve against profiles exactly as before.
    const legacyId = canSeeAllLeads(session) ? ownerRaw : session.authId;
    const { data: ownerProfile } = await supabase
      .from("profiles")
      .select("id, full_name")
      .eq("id", legacyId)
      .single();
    if (!ownerProfile) return { ok: false, error: "The chosen Lead Owner was not found." };
    ownerId = (ownerProfile as { id: string }).id;
    ownerName = (ownerProfile as { full_name: string }).full_name ?? "";
  }

  // --- Added By -----------------------------------------------------------
  // Same roster list; defaults to the current user. Historical fact:
  // the creator is still the author of the first lead_notes row, and
  // Added By is stored alongside it once its columns exist.
  const addedByRaw = String(formData.get("added_by") ?? "").trim();
  const addedByTarget = addedByRaw
    ? await resolveOwnerTarget(addedByRaw, teamMembers)
    : teamMembers.find((m) => m.authId === session.authId);
  let addedById: string | null = null;
  let addedByEmployeeId: string | null = null;
  let addedByName = "";
  if (addedByTarget) {
    addedByEmployeeId = addedByTarget.employeeId;
    addedByName = addedByTarget.name;
    addedById = addedByTarget.hasProfile ? addedByTarget.authId : null;
    if (!addedByTarget.hasProfile && !(await leadsHasColumn(supabase, "added_by_employee_id"))) {
      return { ok: false, error: NO_LOGIN_ADDED_BY_MESSAGE };
    }
  } else if (addedByRaw) {
    // Legacy bare profile id — keep the name from profiles.
    const { data: addedByProfile } = await supabase
      .from("profiles")
      .select("id, full_name")
      .eq("id", addedByRaw)
      .single();
    if (addedByProfile) {
      addedById = (addedByProfile as { id: string }).id;
      addedByName = (addedByProfile as { full_name: string }).full_name ?? "";
    }
  }
  if (!addedByName) addedByName = session.profile?.full_name ?? "";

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

  // Insert with the roster columns first; when the proposal migrations
  // have not run, retry without them (Added By then stays unwired, as
  // before, and the owner falls back to the login-only path).
  const insertRow: Record<string, unknown> = {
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
  };
  if (ownerEmployeeId) insertRow.owner_employee_id = ownerEmployeeId;
  if (addedById) insertRow.added_by_id = addedById;
  if (addedByName) insertRow.added_by_name = addedByName;
  if (addedByEmployeeId) insertRow.added_by_employee_id = addedByEmployeeId;

  let data: { id: string } | null = null;
  let insertError: { message?: string } | null = null;
  {
    const res = await supabase.from("leads").insert(insertRow).select("id").single();
    data = res.data;
    insertError = res.error;
  }
  if (insertError && isMissingColumnError(insertError)) {
    const fallbackRow = { ...insertRow };
    delete fallbackRow.owner_employee_id;
    delete fallbackRow.added_by_id;
    delete fallbackRow.added_by_name;
    delete fallbackRow.added_by_employee_id;
    const res = await supabase.from("leads").insert(fallbackRow).select("id").single();
    data = res.data;
    insertError = res.error;
  }
  if (insertError || !data) {
    return { ok: false, error: "Lead could not be created: " + (insertError?.message ?? "unknown error") };
  }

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

  // The lead was created for someone else — record the transfer in the
  // same format reassignOfficer uses, so the timeline shows who it went to.
  const ownerIsCreator = ownerTarget
    ? ownerTarget.authId === session.authId
    : ownerId === session.authId;
  if (!ownerIsCreator) {
    await insertReassignNote(
      supabase,
      data.id,
      session.authId,
      session.profile?.full_name ?? "",
      "Unassigned",
      ownerName
    );
    await logActivity(supabase, session, {
      panel: PANELS.leads,
      action: "lead_transferred",
      leadId: data.id,
      leadMobile: mobile,
      detail: `Lead reassigned from Unassigned to ${ownerName}.`,
    });
  }

  await logActivity(supabase, session, {
    panel: PANELS.leads,
    action: "lead_created",
    leadId: data.id,
    leadMobile: mobile,
    detail: `Lead created: ${name} (${program}).`,
  });

  revalidatePath("/leads");
  return { ok: true, leadId: data.id, intent };
}
