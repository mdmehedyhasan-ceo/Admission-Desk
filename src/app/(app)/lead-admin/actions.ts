"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";

/** Lead-admin writes are Super Admin only (RLS enforces the same rule). */
async function requireSuperAdmin() {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin") return null;
  return session;
}

function clean(value: FormDataEntryValue | null): string {
  return String(value ?? "").trim();
}

/* ------------------------------- Lead sources ------------------------------ */

export async function createLeadSource(formData: FormData) {
  if (!(await requireSuperAdmin())) return;
  const name = clean(formData.get("name"));
  const category = clean(formData.get("category")) || name;
  if (!name) return;
  const supabase = await createServerSupabase();
  await supabase.from("lead_sources").insert({ name, category });
  revalidatePath("/lead-admin/sources");
  revalidatePath("/settings");
}

export async function updateLeadSource(formData: FormData) {
  if (!(await requireSuperAdmin())) return;
  const id = clean(formData.get("id"));
  const name = clean(formData.get("name"));
  const category = clean(formData.get("category")) || name;
  const isActive = clean(formData.get("is_active")) === "true";
  if (!id || !name) return;
  const supabase = await createServerSupabase();
  await supabase
    .from("lead_sources")
    .update({ name, category, is_active: isActive, updated_at: new Date().toISOString() })
    .eq("id", id);
  revalidatePath("/lead-admin/sources");
  revalidatePath("/settings");
}

export async function deleteLeadSource(formData: FormData) {
  if (!(await requireSuperAdmin())) return;
  const id = clean(formData.get("id"));
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("lead_sources").delete().eq("id", id);
  revalidatePath("/lead-admin/sources");
  revalidatePath("/settings");
}

/* ------------------------------ Custom fields ------------------------------ */

const FIELD_TYPES = ["text", "textarea", "number", "date", "dropdown", "checkbox"] as const;
const ENTITIES = ["lead", "admission", "contact"] as const;

export async function createCustomField(formData: FormData) {
  if (!(await requireSuperAdmin())) return;
  const name = clean(formData.get("name"));
  const entity = clean(formData.get("entity"));
  const fieldType = clean(formData.get("field_type"));
  const optionsText = clean(formData.get("options"));
  const isRequired = clean(formData.get("is_required")) === "true";
  if (!name) return;
  const options = optionsText
    ? optionsText.split(",").map((o) => o.trim()).filter(Boolean)
    : [];
  const supabase = await createServerSupabase();
  await supabase.from("custom_fields").insert({
    name,
    entity: (ENTITIES as readonly string[]).includes(entity) ? entity : "lead",
    field_type: (FIELD_TYPES as readonly string[]).includes(fieldType) ? fieldType : "text",
    options,
    is_required: isRequired,
  });
  revalidatePath("/lead-admin/custom-fields");
}

export async function updateCustomField(formData: FormData) {
  if (!(await requireSuperAdmin())) return;
  const id = clean(formData.get("id"));
  const name = clean(formData.get("name"));
  const entity = clean(formData.get("entity"));
  const fieldType = clean(formData.get("field_type"));
  const optionsText = clean(formData.get("options"));
  const isRequired = clean(formData.get("is_required")) === "true";
  const isActive = clean(formData.get("is_active")) === "true";
  if (!id || !name) return;
  const options = optionsText
    ? optionsText.split(",").map((o) => o.trim()).filter(Boolean)
    : [];
  const supabase = await createServerSupabase();
  await supabase
    .from("custom_fields")
    .update({
      name,
      entity: (ENTITIES as readonly string[]).includes(entity) ? entity : "lead",
      field_type: (FIELD_TYPES as readonly string[]).includes(fieldType) ? fieldType : "text",
      options,
      is_required: isRequired,
      is_active: isActive,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  revalidatePath("/lead-admin/custom-fields");
}

export async function deleteCustomField(formData: FormData) {
  if (!(await requireSuperAdmin())) return;
  const id = clean(formData.get("id"));
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("custom_fields").delete().eq("id", id);
  revalidatePath("/lead-admin/custom-fields");
}

/* ------------------------------- Lead labels ------------------------------- */

export async function createLeadLabel(formData: FormData) {
  if (!(await requireSuperAdmin())) return;
  const name = clean(formData.get("name"));
  const colour = clean(formData.get("colour")) || "#2563EB";
  if (!name) return;
  const supabase = await createServerSupabase();
  await supabase.from("lead_labels").insert({ name, colour });
  revalidatePath("/lead-admin/labels");
}

export async function updateLeadLabel(formData: FormData) {
  if (!(await requireSuperAdmin())) return;
  const id = clean(formData.get("id"));
  const name = clean(formData.get("name"));
  const colour = clean(formData.get("colour")) || "#2563EB";
  const isActive = clean(formData.get("is_active")) === "true";
  if (!id || !name) return;
  const supabase = await createServerSupabase();
  await supabase
    .from("lead_labels")
    .update({ name, colour, is_active: isActive, updated_at: new Date().toISOString() })
    .eq("id", id);
  revalidatePath("/lead-admin/labels");
}

export async function deleteLeadLabel(formData: FormData) {
  if (!(await requireSuperAdmin())) return;
  const id = clean(formData.get("id"));
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("lead_labels").delete().eq("id", id);
  revalidatePath("/lead-admin/labels");
}
