"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";

const STAGES = ["applied", "screening", "interview", "offer", "hired", "rejected"];

/** Add a candidate against a job posting. Super Admin only (see RLS). */
export async function addCandidate(formData: FormData) {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin") return;
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;
  const jobId = String(formData.get("job_id") ?? "") || null;
  const stage = String(formData.get("stage") ?? "applied");
  const supabase = await createServerSupabase();

  let jobTitle = "";
  if (jobId) {
    const { data: job } = await supabase.from("jobs").select("title").eq("id", jobId).single();
    jobTitle = job?.title ?? "";
  }
  await supabase.from("recruit_candidates").insert({
    job_id: jobId,
    job_title: jobTitle,
    name,
    email: String(formData.get("email") ?? "").trim(),
    phone: String(formData.get("phone") ?? "").trim(),
    stage: STAGES.includes(stage) ? stage : "applied",
    source: String(formData.get("source") ?? "").trim(),
    notes: String(formData.get("notes") ?? "").trim(),
  });
  revalidatePath("/recruit/candidates");
  revalidatePath("/recruit/dashboard");
}

/** Move a candidate to another stage. Super Admin only. */
export async function updateCandidateStage(formData: FormData) {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin") return;
  const id = String(formData.get("id") ?? "");
  const stage = String(formData.get("stage") ?? "");
  if (!id || !STAGES.includes(stage)) return;
  const supabase = await createServerSupabase();
  await supabase.from("recruit_candidates").update({ stage }).eq("id", id);
  revalidatePath("/recruit/candidates");
  revalidatePath("/recruit/dashboard");
}
