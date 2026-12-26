"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";

const STATUSES = ["upcoming", "pending", "recurring", "past", "cancelled"];

/** Schedule a 1:1 meeting. Super Admin only (see RLS). */
export async function scheduleMeeting(formData: FormData) {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin") return;
  const title = String(formData.get("title") ?? "").trim();
  const scheduledAt = String(formData.get("scheduled_at") ?? "");
  if (!title || !scheduledAt) return;
  const status = String(formData.get("status") ?? "upcoming");
  const supabase = await createServerSupabase();
  await supabase.from("meetings_1to1").insert({
    title,
    participants: String(formData.get("participants") ?? "").trim(),
    scheduled_at: scheduledAt,
    status: STATUSES.includes(status) ? status : "upcoming",
    notes: String(formData.get("notes") ?? "").trim(),
    created_by: session.authId,
    created_by_name: session.profile?.full_name ?? "",
  });
  revalidatePath("/performance/meetings");
}

/** Change a meeting's status. Super Admin only. */
export async function updateMeetingStatus(formData: FormData) {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin") return;
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!id || !STATUSES.includes(status)) return;
  const supabase = await createServerSupabase();
  await supabase.from("meetings_1to1").update({ status }).eq("id", id);
  revalidatePath("/performance/meetings");
}
