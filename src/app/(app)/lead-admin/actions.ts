"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { logActivity } from "@/lib/activity-log";

/** No PANELS key exists for Lead Admin yet — stored verbatim. */
const LEAD_ADMIN_PANEL = "Lead Admin";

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
  const session = await requireSuperAdmin();
  if (!session) return;
  const name = clean(formData.get("name"));
  const category = clean(formData.get("category")) || name;
  if (!name) return;
  const supabase = await createServerSupabase();
  await supabase.from("lead_sources").insert({ name, category });
  await logActivity(supabase, session, {
    panel: LEAD_ADMIN_PANEL,
    action: "lead_admin_changed",
    detail: `Lead source created: ${name} (${category}).`,
  });
  revalidatePath("/lead-admin/sources");
  revalidatePath("/settings");
}

export async function updateLeadSource(formData: FormData) {
  const session = await requireSuperAdmin();
  if (!session) return;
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
  await logActivity(supabase, session, {
    panel: LEAD_ADMIN_PANEL,
    action: "lead_admin_changed",
    detail: `Lead source updated: ${name} (${category}, ${isActive ? "active" : "inactive"}).`,
  });
  revalidatePath("/lead-admin/sources");
  revalidatePath("/settings");
}

export async function deleteLeadSource(formData: FormData) {
  const session = await requireSuperAdmin();
  if (!session) return;
  const id = clean(formData.get("id"));
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("lead_sources").delete().eq("id", id);
  await logActivity(supabase, session, {
    panel: LEAD_ADMIN_PANEL,
    action: "lead_admin_changed",
    detail: `Lead source deleted.`,
  });
  revalidatePath("/lead-admin/sources");
  revalidatePath("/settings");
}

/* ------------------------------ Custom fields ------------------------------ */

const FIELD_TYPES = ["text", "textarea", "number", "date", "dropdown", "checkbox"] as const;
const ENTITIES = ["lead", "admission", "contact"] as const;

export async function createCustomField(formData: FormData) {
  const session = await requireSuperAdmin();
  if (!session) return;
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
  await logActivity(supabase, session, {
    panel: LEAD_ADMIN_PANEL,
    action: "lead_admin_changed",
    detail: `Custom field created: ${name} (${entity || "lead"}, ${fieldType || "text"}).`,
  });
  revalidatePath("/lead-admin/custom-fields");
}

export async function updateCustomField(formData: FormData) {
  const session = await requireSuperAdmin();
  if (!session) return;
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
  await logActivity(supabase, session, {
    panel: LEAD_ADMIN_PANEL,
    action: "lead_admin_changed",
    detail: `Custom field updated: ${name} (${entity || "lead"}, ${isActive ? "active" : "inactive"}).`,
  });
  revalidatePath("/lead-admin/custom-fields");
}

export async function deleteCustomField(formData: FormData) {
  const session = await requireSuperAdmin();
  if (!session) return;
  const id = clean(formData.get("id"));
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("custom_fields").delete().eq("id", id);
  await logActivity(supabase, session, {
    panel: LEAD_ADMIN_PANEL,
    action: "lead_admin_changed",
    detail: `Custom field deleted.`,
  });
  revalidatePath("/lead-admin/custom-fields");
}

/* ------------------------------- Lead labels ------------------------------- */

export async function createLeadLabel(formData: FormData) {
  const session = await requireSuperAdmin();
  if (!session) return;
  const name = clean(formData.get("name"));
  const colour = clean(formData.get("colour")) || "#2563EB";
  if (!name) return;
  const supabase = await createServerSupabase();
  await supabase.from("lead_labels").insert({ name, colour });
  await logActivity(supabase, session, {
    panel: LEAD_ADMIN_PANEL,
    action: "lead_admin_changed",
    detail: `Lead label created: ${name}.`,
  });
  revalidatePath("/lead-admin/labels");
}

export async function updateLeadLabel(formData: FormData) {
  const session = await requireSuperAdmin();
  if (!session) return;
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
  await logActivity(supabase, session, {
    panel: LEAD_ADMIN_PANEL,
    action: "lead_admin_changed",
    detail: `Lead label updated: ${name} (${isActive ? "active" : "inactive"}).`,
  });
  revalidatePath("/lead-admin/labels");
}

export async function deleteLeadLabel(formData: FormData) {
  const session = await requireSuperAdmin();
  if (!session) return;
  const id = clean(formData.get("id"));
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("lead_labels").delete().eq("id", id);
  await logActivity(supabase, session, {
    panel: LEAD_ADMIN_PANEL,
    action: "lead_admin_changed",
    detail: `Lead label deleted.`,
  });
  revalidatePath("/lead-admin/labels");
}
