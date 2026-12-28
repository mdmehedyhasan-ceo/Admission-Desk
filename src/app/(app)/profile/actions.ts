"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { logActivity } from "@/lib/activity-log";

/** No PANELS key exists for Profile yet — stored verbatim. */
const PROFILE_PANEL = "Profile";

export async function updateProfile(formData: FormData) {
  const session = await requireUser();
  const fullName = String(formData.get("full_name") ?? "").trim();
  const designation = String(formData.get("designation") ?? "").trim();
  const department = String(formData.get("department") ?? "").trim();
  const dob = String(formData.get("dob") ?? "") || null;
  if (!fullName) return;
  const supabase = await createServerSupabase();
  await supabase
    .from("profiles")
    .update({ full_name: fullName, designation, department, dob })
    .eq("id", session.authId);
  await logActivity(supabase, session, {
    panel: PROFILE_PANEL,
    action: "profile_updated",
    detail: `Profile updated: ${fullName}${designation ? ` (${designation})` : ""}.`,
  });
  revalidatePath("/profile");
}

export async function markNotificationRead(formData: FormData) {
  const session = await requireUser();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase
    .from("notifications")
    .update({ is_read: true })
    .eq("id", id)
    .eq("user_id", session.authId);
  revalidatePath("/profile");
}
