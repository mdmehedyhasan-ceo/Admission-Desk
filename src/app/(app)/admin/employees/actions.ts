"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { getBuiltInRole } from "@/lib/roles";
import { logActivity, PANELS } from "@/lib/activity-log";

export interface SetRoleResult {
  ok: boolean;
  error?: string;
}

/**
 * Change an employee's role. Super Admin only (matches the existing RLS
 * rule 'Only Super Admin can change roles').
 *
 * - Built-in role key (super_admin / coordinator / officer / counselor / viewer):
 *   sets profiles.role to the key and clears profiles.role_id.
 * - Custom role id (a row in the `roles` table, once the Roles & Access
 *   migration is live): sets profiles.role_id to the id and keeps
 *   profiles.role = 'officer' as the built-in fallback base.
 *
 * A Super Admin can never remove their own Super Admin access — that
 * would lock the office out of user management.
 */
export async function setEmployeeRole(
  employeeId: string,
  roleKeyOrCustomId: string
): Promise<SetRoleResult> {
  const session = await requireRole(["super_admin"]);

  const target = (roleKeyOrCustomId ?? "").trim();
  if (!employeeId || !target) {
    return { ok: false, error: "Missing employee or role." };
  }

  const builtin = getBuiltInRole(target);

  // Self-lockout guard: never let the Super Admin demote themselves.
  if (employeeId === session.authId && (!builtin || builtin.key !== "super_admin")) {
    return { ok: false, error: "You cannot remove your own Super Admin access" };
  }

  const supabase = await createServerSupabase();

  // Old role + name for the activity log (best effort — the log helper
  // never throws, so a failed lookup only costs the detail text).
  const { data: employee } = await supabase
    .from("profiles")
    .select("id, full_name, role")
    .eq("id", employeeId)
    .single();
  const employeeName = employee?.full_name ?? employeeId;
  const oldRole = employee?.role ?? "—";

  if (builtin) {
    const { error } = await supabase
      .from("profiles")
      .update({ role: builtin.key, role_id: null })
      .eq("id", employeeId);
    if (error) {
      if (isMissingColumnError(error)) {
        return {
          ok: false,
          error:
            "Could not save the role: the profiles table does not have a role_id column yet. Run the Roles & Access migration first.",
        };
      }
      return { ok: false, error: "Could not change the role. Please try again." };
    }
    await logActivity(supabase, session, {
      panel: PANELS.admin_employees,
      action: "role_changed",
      detail: `Role changed for ${employeeName}: ${oldRole} → ${builtin.key}.`,
    });
    revalidatePath("/admin/employees");
    return { ok: true };
  }

  // Custom role id: it must exist in the `roles` table.
  let customRole: { id: string; name: string } | null = null;
  try {
    const { data, error } = await supabase
      .from("roles")
      .select("id, name")
      .eq("id", target)
      .single();
    if (!error && data) customRole = data as { id: string; name: string };
  } catch {
    customRole = null;
  }
  if (!customRole) {
    return {
      ok: false,
      error:
        "That custom role could not be found. Custom roles are only available after the Roles & Access migration is run.",
    };
  }

  const { error } = await supabase
    .from("profiles")
    .update({ role_id: customRole.id, role: "officer" })
    .eq("id", employeeId);
  if (error) {
    if (isMissingColumnError(error)) {
      return {
        ok: false,
        error:
          "Could not save the custom role: the profiles table does not have a role_id column yet. Run the Roles & Access migration first.",
      };
    }
    return { ok: false, error: "Could not change the role. Please try again." };
  }
  await logActivity(supabase, session, {
    panel: PANELS.admin_employees,
    action: "role_changed",
    detail: `Role changed for ${employeeName}: ${oldRole} → ${customRole.name} (custom role).`,
  });
  revalidatePath("/admin/employees");
  return { ok: true };
}

/** FormData wrapper for the Employees page dropdown (submits immediately). */
export async function setEmployeeRoleFromForm(
  _prevState: SetRoleResult | null,
  formData: FormData
): Promise<SetRoleResult> {
  const employeeId = String(formData.get("employeeId") ?? "");
  const target = String(formData.get("role") ?? "");
  return setEmployeeRole(employeeId, target);
}

function isMissingColumnError(error: { message?: string; code?: string }): boolean {
  const message = (error.message ?? "").toLowerCase();
  return (
    message.includes("role_id") ||
    message.includes("column") ||
    message.includes("does not exist") ||
    error.code === "42703"
  );
}
