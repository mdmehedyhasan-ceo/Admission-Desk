"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";

/** Record a key-result score for an objective. Super Admin only (see RLS). */
export async function addOkrScore(formData: FormData) {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin") return;
  const objectiveId = String(formData.get("objective_id") ?? "");
  const keyResult = String(formData.get("key_result") ?? "").trim();
  const period = String(formData.get("period") ?? "").trim();
  const score = Math.min(1, Math.max(0, Number(formData.get("score") ?? 0) || 0));
  if (!objectiveId || !keyResult || !period) return;
  const supabase = await createServerSupabase();
  await supabase.from("okr_scores").insert({ objective_id: objectiveId, key_result: keyResult, score, period });
  revalidatePath("/performance/okr");
  revalidatePath("/performance/dashboard");
}
