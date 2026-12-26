"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";

/** Log time against a task (writes the existing timelogs table). */
export async function logTimeWorkLogs(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const taskId = String(formData.get("task_id") ?? "") || null;
  const taskTitle = String(formData.get("task_title") ?? "").trim();
  const projectName = String(formData.get("project_name") ?? "").trim();
  const startAt = String(formData.get("start_at") ?? "");
  const endAt = String(formData.get("end_at") ?? "") || null;
  if (!startAt) return;
  const hours = endAt
    ? Math.max(0, (new Date(endAt).getTime() - new Date(startAt).getTime()) / 3600000)
    : null;
  const supabase = await createServerSupabase();
  await supabase.from("timelogs").insert({
    user_id: session.authId,
    user_name: session.profile?.full_name ?? "",
    task_id: taskId,
    task_title: taskTitle,
    project_name: projectName,
    start_at: startAt,
    end_at: endAt,
    hours: hours !== null ? Math.round(hours * 100) / 100 : null,
  });
  if (taskId && hours !== null) {
    const { data: task } = await supabase.from("tasks").select("hours_logged").eq("id", taskId).single();
    await supabase
      .from("tasks")
      .update({ hours_logged: (task?.hours_logged ?? 0) + Math.round(hours * 100) / 100 })
      .eq("id", taskId);
  }
  revalidatePath("/work/logs");
}
