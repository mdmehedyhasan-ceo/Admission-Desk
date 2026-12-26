"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";

/** Department writes are Super Admin only (RLS enforces the same rule). */
async function requireSuperAdmin() {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin") return null;
  return session;
}

function clean(value: FormDataEntryValue | null): string {
  return String(value ?? "").trim();
}

export async function createDepartment(formData: FormData) {
  if (!(await requireSuperAdmin())) return;
  const name = clean(formData.get("name"));
  const parentId = clean(formData.get("parent_department_id")) || null;
  if (!name) return;
  const supabase = await createServerSupabase();
  await supabase.from("departments").insert({ name, parent_department_id: parentId });
  revalidatePath("/hr/departments");
}

export async function updateDepartment(formData: FormData) {
  if (!(await requireSuperAdmin())) return;
  const id = clean(formData.get("id"));
  const name = clean(formData.get("name"));
  const parentId = clean(formData.get("parent_department_id")) || null;
  const isActive = clean(formData.get("is_active")) === "true";
  if (!id || !name) return;
  if (parentId === id) return; // a department cannot be its own parent
  const supabase = await createServerSupabase();
  await supabase
    .from("departments")
    .update({ name, parent_department_id: parentId, is_active: isActive, updated_at: new Date().toISOString() })
    .eq("id", id);
  revalidatePath("/hr/departments");
}

export async function deleteDepartment(formData: FormData) {
  if (!(await requireSuperAdmin())) return;
  const id = clean(formData.get("id"));
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("departments").delete().eq("id", id);
  revalidatePath("/hr/departments");
}
