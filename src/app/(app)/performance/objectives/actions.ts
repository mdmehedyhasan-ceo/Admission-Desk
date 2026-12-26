"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";

const STATUSES = ["on_track", "at_risk", "off_track", "completed"];

/** Create an objective. Writes are Super Admin only (see RLS). */
export async function createObjective(formData: FormData) {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin") return;
  const title = String(formData.get("title") ?? "").trim();
  if (!title) return;
  const status = String(formData.get("status") ?? "on_track");
  const progress = Math.min(100, Math.max(0, Number(formData.get("progress") ?? 0) || 0));
  const supabase = await createServerSupabase();
  await supabase.from("objectives").insert({
    title,
    owner_name: String(formData.get("owner_name") ?? "").trim(),
    department: String(formData.get("department") ?? "").trim(),
    project: String(formData.get("project") ?? "").trim(),
    start_date: String(formData.get("start_date") ?? "") || null,
    end_date: String(formData.get("end_date") ?? "") || null,
    progress,
    status: STATUSES.includes(status) ? status : "on_track",
  });
  revalidatePath("/performance/objectives");
  revalidatePath("/performance/dashboard");
}

/** Update an objective's progress and status. Super Admin only. */
export async function updateObjective(formData: FormData) {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin") return;
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  const progress = Math.min(100, Math.max(0, Number(formData.get("progress") ?? 0) || 0));
  if (!id || !STATUSES.includes(status)) return;
  const supabase = await createServerSupabase();
  await supabase.from("objectives").update({ progress, status }).eq("id", id);
  revalidatePath("/performance/objectives");
  revalidatePath("/performance/dashboard");
}
