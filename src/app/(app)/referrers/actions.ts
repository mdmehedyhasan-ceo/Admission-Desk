"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { isValidMobile, normaliseMobile } from "@/lib/format";

// Stored referrer types in the database: running_student, ex_student, staff.
// The spec also lists "Outsider", but the referrers.type check constraint
// has no outsider value, so Outsider is stored as ex_student.
const STORED_TYPES = ["running_student", "ex_student", "staff"] as const;

function mapType(input: string): string {
  if (input === "outsider") return "ex_student";
  return STORED_TYPES.includes(input as (typeof STORED_TYPES)[number]) ? input : "running_student";
}

export async function createReferrer(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const name = String(formData.get("name") ?? "").trim();
  const phone = normaliseMobile(String(formData.get("phone") ?? ""));
  const type = mapType(String(formData.get("type") ?? "running_student"));
  const suId = String(formData.get("su_id") ?? "").trim();
  if (!name) return;
  if (phone && !isValidMobile(phone)) return;

  const supabase = await createServerSupabase();
  await supabase.from("referrers").insert({
    name,
    phone,
    type,
    su_id: suId,
    added_by: session.profile?.full_name ?? "",
  });
  revalidatePath("/referrers");
}

export async function updateReferrer(formData: FormData) {
  const session = await requireUser();
  // RLS: only Super Admin / Coordinator may update referrers.
  if (session.profile?.role !== "super_admin" && session.profile?.role !== "coordinator") return;
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const phone = normaliseMobile(String(formData.get("phone") ?? ""));
  const type = mapType(String(formData.get("type") ?? "running_student"));
  const suId = String(formData.get("su_id") ?? "").trim();
  const status = String(formData.get("status") ?? "active");
  if (!id || !name) return;
  if (phone && !isValidMobile(phone)) return;
  if (!["active", "inactive"].includes(status)) return;

  const supabase = await createServerSupabase();
  await supabase
    .from("referrers")
    .update({ name, phone, type, su_id: suId, status })
    .eq("id", id);
  revalidatePath("/referrers");
}

/**
 * There is no delete policy on the referrers table, so a hard delete is
 * blocked by RLS. Deactivating (status = inactive) is the supported way
 * to remove a referrer from the active list.
 */
export async function deactivateReferrer(formData: FormData) {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin" && session.profile?.role !== "coordinator") return;
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("referrers").update({ status: "inactive" }).eq("id", id);
  revalidatePath("/referrers");
}
