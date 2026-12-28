"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { MODULES, requirePermission, type PermissionMatrix } from "@/lib/roles";
import { logActivity, PANELS } from "@/lib/activity-log";
import {
  createCustomRole,
  deleteCustomRole,
  updateBuiltInRoleMeta,
  updateCustomRole,
} from "@/lib/roles-data";

/** Build a PermissionMatrix from the matrix form's checkboxes. */
function matrixFromForm(formData: FormData): PermissionMatrix {
  const matrix = {} as PermissionMatrix;
  for (const m of MODULES) {
    matrix[m.id] = {
      view: formData.get(`perm:${m.id}:view`) === "on",
      create: formData.get(`perm:${m.id}:create`) === "on",
      edit: formData.get(`perm:${m.id}:edit`) === "on",
      delete: formData.get(`perm:${m.id}:delete`) === "on",
    };
  }
  return matrix;
}

function fail(message: string, backTo: string): never {
  redirect(`${backTo}?error=${encodeURIComponent(message)}`);
}

/**
 * Create a custom role, update a custom role, or update a built-in role's
 * name/description. Super Admin only.
 * formData: roleId ("" = create, built-in key = built-in meta edit,
 * custom id = custom edit), name, description, perm:<module>:<action>.
 */
export async function saveRole(formData: FormData) {
  const session = await requireUser();
  await requirePermission(session, "roles_access", "edit");

  const roleId = String(formData.get("roleId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  if (!name) fail("Role name is required.", roleId ? `/admin/roles/${roleId}` : "/admin/roles/new");

  let detail = `Role saved: ${name}.`;
  if (!roleId) {
    const result = await createCustomRole({ name, description, matrix: matrixFromForm(formData) });
    if (!result.ok) fail(result.error ?? "Could not create the role.", "/admin/roles/new");
    detail = `Role created: ${name}.`;
  } else if (
    roleId === "super_admin" ||
    roleId === "coordinator" ||
    roleId === "officer" ||
    roleId === "counselor" ||
    roleId === "viewer"
  ) {
    // Built-in: only name/description may change; the matrix is a system default.
    const result = await updateBuiltInRoleMeta(roleId, { name, description });
    if (!result.ok) fail(result.error ?? "Could not update the role.", `/admin/roles/${roleId}`);
    detail = `Built-in role updated: ${name} (${roleId}).`;
  } else {
    const result = await updateCustomRole(roleId, {
      name,
      description,
      matrix: matrixFromForm(formData),
    });
    if (!result.ok) fail(result.error ?? "Could not update the role.", `/admin/roles/${roleId}`);
    detail = `Role updated: ${name}.`;
  }

  const supabase = await createServerSupabase();
  await logActivity(supabase, session, {
    panel: PANELS.admin_roles,
    action: "role_saved",
    detail,
  });

  revalidatePath("/admin/roles");
  redirect("/admin/roles");
}

/**
 * Delete a custom role. Super Admin only. When the role still has
 * members, reassignTo (another role's id, or a built-in key) is required.
 */
export async function deleteRole(formData: FormData) {
  const session = await requireUser();
  await requirePermission(session, "roles_access", "delete");

  const roleId = String(formData.get("roleId") ?? "");
  const reassignTo = String(formData.get("reassignTo") ?? "") || null;
  if (!roleId) fail("No role selected.", "/admin/roles");

  const result = await deleteCustomRole(roleId, reassignTo);
  if (!result.ok) fail(result.error ?? "Could not delete the role.", `/admin/roles/${roleId}`);

  const supabase = await createServerSupabase();
  await logActivity(supabase, session, {
    panel: PANELS.admin_roles,
    action: "role_deleted",
    detail: `Role deleted: ${roleId}${reassignTo ? ` (members reassigned to ${reassignTo})` : ""}.`,
  });

  revalidatePath("/admin/roles");
  redirect("/admin/roles");
}
