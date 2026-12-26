"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import type { Role } from "@/lib/types";

export async function approveUser(formData: FormData) {
  const session = await requireRole(["super_admin", "coordinator"]);
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("profiles").update({ approved: true }).eq("id", id);
  revalidatePath("/panel");
}

export async function changeUserRole(formData: FormData) {
  const session = await requireRole(["super_admin"]);
  const id = String(formData.get("id") ?? "");
  const role = String(formData.get("role") ?? "") as Role;
  if (!id || !["coordinator", "officer", "counselor", "viewer"].includes(role)) return;
  const supabase = await createServerSupabase();
  await supabase.from("profiles").update({ role }).eq("id", id);
  revalidatePath("/panel");
}
