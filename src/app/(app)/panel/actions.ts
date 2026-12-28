"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import type { Role } from "@/lib/types";
import { logActivity, PANELS } from "@/lib/activity-log";

export async function approveUser(formData: FormData) {
  const session = await requireRole(["super_admin", "coordinator"]);
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createServerSupabase();
  const { data: user } = await supabase
    .from("profiles")
    .select("id, full_name, email")
    .eq("id", id)
    .single();
  await supabase.from("profiles").update({ approved: true }).eq("id", id);
  await logActivity(supabase, session, {
    panel: PANELS.panel,
    action: "user_approved",
    detail: `User approved: ${user?.full_name || user?.email || id}.`,
  });
  revalidatePath("/panel");
}

export async function changeUserRole(formData: FormData) {
  const session = await requireRole(["super_admin"]);
  const id = String(formData.get("id") ?? "");
  const role = String(formData.get("role") ?? "") as Role;
  if (!id || !["coordinator", "officer", "counselor", "viewer"].includes(role)) return;
  const supabase = await createServerSupabase();
  const { data: user } = await supabase
    .from("profiles")
    .select("id, full_name, email, role")
    .eq("id", id)
    .single();
  await supabase.from("profiles").update({ role }).eq("id", id);
  await logActivity(supabase, session, {
    panel: PANELS.panel,
    action: "role_changed",
    detail: `Role changed for ${user?.full_name || user?.email || id}: ${user?.role || "—"} → ${role}.`,
  });
  revalidatePath("/panel");
}
