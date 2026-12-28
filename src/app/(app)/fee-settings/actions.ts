"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { logActivity, PANELS } from "@/lib/activity-log";

const SEMESTERS = ["Spring", "Summer", "Fall"];
const LEVELS = ["Undergraduate", "Postgraduate"];

function parseMoney(raw: FormDataEntryValue | null): number {
  const n = Number(String(raw ?? "").trim());
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
}

function policyPath(tab = "fee-policies"): string {
  return `/fee-settings?tab=${tab}`;
}

/** Create a new fee policy. */
export async function createPolicy(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;

  const name = String(formData.get("name") ?? "").trim();
  const semester = String(formData.get("semester") ?? "");
  const year = Number(String(formData.get("year") ?? ""));
  const validFrom = String(formData.get("valid_from") ?? "");
  const validTo = String(formData.get("valid_to") ?? "").trim();
  if (!name || !SEMESTERS.includes(semester)) return;
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(validFrom)) return;
  if (validTo !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(validTo)) return;

  const supabase = await createServerSupabase();
  await supabase.from("fee_policies").insert({
    name,
    semester,
    year,
    valid_from: validFrom,
    valid_to: validTo === "" ? null : validTo,
    status: "Active",
    created_by: session.authId,
  });
  await logActivity(supabase, session, {
    panel: PANELS.fee_settings,
    action: "fee_policy_changed",
    detail: `Fee policy created: ${name} (${semester} ${year}).`,
  });
  revalidatePath("/fee-settings");
}

/** Update a fee policy's details. */
export async function updatePolicy(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;

  const id = String(formData.get("policy_id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const semester = String(formData.get("semester") ?? "");
  const year = Number(String(formData.get("year") ?? ""));
  const validFrom = String(formData.get("valid_from") ?? "");
  const validTo = String(formData.get("valid_to") ?? "").trim();
  const status = String(formData.get("status") ?? "Active");
  if (!id || !name || !SEMESTERS.includes(semester)) return;
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(validFrom)) return;
  if (validTo !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(validTo)) return;
  if (status !== "Active" && status !== "Inactive") return;

  const supabase = await createServerSupabase();
  await supabase
    .from("fee_policies")
    .update({
      name,
      semester,
      year,
      valid_from: validFrom,
      valid_to: validTo === "" ? null : validTo,
      status,
    })
    .eq("id", id);
  await logActivity(supabase, session, {
    panel: PANELS.fee_settings,
    action: "fee_policy_changed",
    detail: `Fee policy updated: ${name} (${semester} ${year}, ${status}).`,
  });
  revalidatePath("/fee-settings");
}

/** Activate or deactivate a fee policy. */
export async function setPolicyStatus(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const id = String(formData.get("policy_id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!id || (status !== "Active" && status !== "Inactive")) return;

  const supabase = await createServerSupabase();
  const { data: policy } = await supabase
    .from("fee_policies")
    .select("id, name")
    .eq("id", id)
    .maybeSingle();
  await supabase.from("fee_policies").update({ status }).eq("id", id);
  await logActivity(supabase, session, {
    panel: PANELS.fee_settings,
    action: "fee_policy_changed",
    detail: `Fee policy ${policy?.name || id} set to ${status}.`,
  });
  revalidatePath("/fee-settings");
}

/** Clone a policy (with all its rates) under a new name. */
export async function clonePolicy(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const id = String(formData.get("policy_id") ?? "");
  if (!id) return;

  const supabase = await createServerSupabase();
  const { data: policy } = await supabase
    .from("fee_policies")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!policy) return;

  const { data: created } = await supabase
    .from("fee_policies")
    .insert({
      name: `${policy.name} (Copy)`,
      semester: policy.semester,
      year: policy.year,
      valid_from: policy.valid_from,
      valid_to: policy.valid_to,
      status: "Inactive",
      created_by: session.authId,
    })
    .select("id")
    .single();
  if (!created) return;

  const { data: rates } = await supabase
    .from("fee_rates")
    .select("program, level, admission_fee, waiver, registration_fee, per_credit_fee")
    .eq("policy_id", id);
  if (rates && rates.length > 0) {
    await supabase
      .from("fee_rates")
      .insert(rates.map((r) => ({ ...r, policy_id: created.id })));
  }
  await logActivity(supabase, session, {
    panel: PANELS.fee_settings,
    action: "fee_policy_changed",
    detail: `Fee policy cloned: ${policy.name} → ${policy.name} (Copy)${rates ? ` (${rates.length} rates copied)` : ""}.`,
  });
  revalidatePath("/fee-settings");
}

/** Delete a policy (its rates are removed by cascade). */
export async function deletePolicy(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const id = String(formData.get("policy_id") ?? "");
  if (!id) return;

  const supabase = await createServerSupabase();
  const { data: policy } = await supabase
    .from("fee_policies")
    .select("id, name")
    .eq("id", id)
    .maybeSingle();
  await supabase.from("fee_policies").delete().eq("id", id);
  await logActivity(supabase, session, {
    panel: PANELS.fee_settings,
    action: "fee_policy_changed",
    detail: `Fee policy deleted: ${policy?.name || id}.`,
  });
  revalidatePath("/fee-settings");
}

/** Add a program rate under a policy. */
export async function createRate(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;

  const policyId = String(formData.get("policy_id") ?? "");
  const program = String(formData.get("program") ?? "").trim();
  const level = String(formData.get("level") ?? "");
  if (!policyId || !program || !LEVELS.includes(level)) return;

  const supabase = await createServerSupabase();
  await supabase.from("fee_rates").insert({
    policy_id: policyId,
    program,
    level,
    admission_fee: parseMoney(formData.get("admission_fee")),
    waiver: parseMoney(formData.get("waiver")),
    registration_fee: parseMoney(formData.get("registration_fee")),
    per_credit_fee: parseMoney(formData.get("per_credit_fee")),
  });
  await logActivity(supabase, session, {
    panel: PANELS.fee_settings,
    action: "fee_rate_changed",
    detail: `Fee rate added: ${program} (${level}).`,
  });
  revalidatePath(policyPath("program-rates"));
}

/** Delete a program rate. */
export async function deleteRate(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const id = String(formData.get("rate_id") ?? "");
  if (!id) return;

  const supabase = await createServerSupabase();
  const { data: rate } = await supabase
    .from("fee_rates")
    .select("id, program, level")
    .eq("id", id)
    .maybeSingle();
  await supabase.from("fee_rates").delete().eq("id", id);
  await logActivity(supabase, session, {
    panel: PANELS.fee_settings,
    action: "fee_rate_changed",
    detail: `Fee rate deleted: ${rate?.program || id} (${rate?.level || "—"}).`,
  });
  revalidatePath(policyPath("program-rates"));
}
