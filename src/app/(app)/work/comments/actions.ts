"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";

/** Add a comment on a task. Writes are Super Admin only (see RLS). */
export async function addTaskComment(formData: FormData) {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin") return;
  const taskId = String(formData.get("task_id") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  if (!taskId || !body) return;
  const supabase = await createServerSupabase();
  await supabase.from("task_comments").insert({
    task_id: taskId,
    author_id: session.authId,
    author_name: session.profile?.full_name ?? "",
    body,
  });
  revalidatePath("/work/comments");
}
