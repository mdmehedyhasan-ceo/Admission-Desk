import { createServerSupabase } from "./supabase/server";
import { requireUser } from "./auth";
import {
  BUILTIN_ROLES,
  BUILTIN_ROLE_KEYS,
  MODULES,
  getBuiltInRole,
  getEffectiveAccess,
  isSuperAdminAccess,
  matrixFromRows,
  type CustomRole,
  type PermissionMatrix,
  type RoleDefinition,
  type RolePermissionRow,
} from "./roles";

export type RoleListItem = CustomRole & {
  member_count: number;
  builtin: boolean;
  matrix: PermissionMatrix;
};

export interface RoleMember {
  id: string;
  full_name: string;
  email: string;
}

export interface RoleDetail {
  role: CustomRole | RoleDefinition;
  matrix: PermissionMatrix;
  member_count: number;
  members: RoleMember[];
}

/** Slug for a custom role key, derived from its name. */
export function slugifyRoleKey(name: string): string {
  const slug = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "custom-role";
}

function blankMatrix(): PermissionMatrix {
  return Object.fromEntries(
    MODULES.map((m) => [m.id, { view: false, create: false, edit: false, delete: false }])
  ) as PermissionMatrix;
}

/** Count profiles on a built-in role (role_id NULL). Falls back to a plain
 *  role count when the role_id column does not exist yet (migration not run). */
async function countBuiltinMembers(
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  key: string
): Promise<number> {
  const { count, error } = await supabase
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("role", key)
    .is("role_id", null);
  if (!error) return count ?? 0;
  const fallback = await supabase
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("role", key);
  return fallback.count ?? 0;
}

/** Members on a built-in role (role_id NULL); falls back to role-only
 *  when the role_id column does not exist yet. */
async function listBuiltinMembers(
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  key: string
): Promise<RoleMember[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, email")
    .eq("role", key)
    .is("role_id", null)
    .order("full_name");
  if (!error) return (data ?? []) as RoleMember[];
  const fallback = await supabase
    .from("profiles")
    .select("id, full_name, email")
    .eq("role", key)
    .order("full_name");
  return (fallback.data ?? []) as RoleMember[];
}

/** Are the `roles` / `role_permissions` tables live yet? */
export async function rolesTablesAvailable(): Promise<boolean> {
  try {
    const supabase = await createServerSupabase();
    const { error } = await supabase.from("roles").select("id", { head: true }).limit(1);
    return !error;
  } catch {
    return false;
  }
}

/**
 * All roles for the list page: the 4 built-ins (from src/lib/roles.ts,
 * with live member counts) plus custom roles from the table when it is
 * live. On any error, built-ins only — the caller shows the migration note.
 */
export async function listRolesWithCounts(): Promise<RoleListItem[]> {
  const supabase = await createServerSupabase();

  // Name/description overrides for built-ins, stored on the seeded table
  // rows once the migration is live (editable from the role page).
  let builtinMeta: Record<string, { name: string; description: string }> = {};
  let customs: CustomRole[] = [];
  try {
    const { data, error } = await supabase
      .from("roles")
      .select("id, key, name, description, is_builtin, created_at, updated_at")
      .order("created_at");
    if (!error && data) {
      for (const row of data as CustomRole[]) {
        if (row.is_builtin && BUILTIN_ROLE_KEYS.includes(row.key as never)) {
          builtinMeta[row.key] = { name: row.name, description: row.description };
        } else if (!row.is_builtin) {
          customs.push(row);
        }
      }
    }
  } catch {
    // Tables not live yet — built-ins only.
  }

  const items: RoleListItem[] = [];
  for (const key of BUILTIN_ROLE_KEYS) {
    const def = BUILTIN_ROLES[key];
    const meta = builtinMeta[key];
    items.push({
      id: key,
      key,
      name: meta?.name ?? def.name,
      description: meta?.description ?? def.description,
      is_builtin: true,
      created_at: "",
      member_count: await countBuiltinMembers(supabase, key),
      builtin: true,
      matrix: def.matrix,
    });
  }

  for (const custom of customs) {
    const { count } = await supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role_id", custom.id);
    const { data: permRows } = await supabase
      .from("role_permissions")
      .select("role_id, module, can_view, can_create, can_edit, can_delete")
      .eq("role_id", custom.id);
    items.push({
      ...custom,
      member_count: count ?? 0,
      builtin: false,
      matrix: matrixFromRows((permRows ?? []) as RolePermissionRow[]),
    });
  }
  return items;
}

/**
 * One role with its matrix and members. Built-ins resolve by key,
 * customs by table id. Returns null when the role does not exist.
 */
export async function getRoleWithPermissions(idOrKey: string): Promise<RoleDetail | null> {
  const supabase = await createServerSupabase();

  const builtin = getBuiltInRole(idOrKey);
  if (builtin) {
    // Name/description override from the seeded table row, when live.
    let name = builtin.name;
    let description = builtin.description;
    try {
      const { data } = await supabase
        .from("roles")
        .select("name, description")
        .eq("key", builtin.key)
        .eq("is_builtin", true)
        .maybeSingle();
      if (data) {
        name = (data as { name: string }).name;
        description = (data as { description: string }).description;
      }
    } catch {
      // Tables not live — code defaults stand.
    }
    const members = await listBuiltinMembers(supabase, builtin.key);
    return {
      role: { ...builtin, name, description },
      matrix: builtin.matrix,
      member_count: members.length,
      members,
    };
  }

  try {
    const { data: row, error } = await supabase
      .from("roles")
      .select("id, key, name, description, is_builtin, created_at, updated_at")
      .eq("id", idOrKey)
      .single();
    if (error || !row) return null;
    const custom = row as CustomRole;
    const { data: permRows } = await supabase
      .from("role_permissions")
      .select("role_id, module, can_view, can_create, can_edit, can_delete")
      .eq("role_id", custom.id);
    const { data: members } = await supabase
      .from("profiles")
      .select("id, full_name, email")
      .eq("role_id", custom.id)
      .order("full_name");
    return {
      role: custom,
      matrix: matrixFromRows((permRows ?? []) as RolePermissionRow[]),
      member_count: (members ?? []).length,
      members: (members ?? []) as RoleMember[],
    };
  } catch {
    return null;
  }
}

/** Super Admin guard shared by the write functions. */
async function requireSuperAdmin(): Promise<{ ok: boolean; error?: string }> {
  const session = await requireUser();
  const access = await getEffectiveAccess(session);
  if (!isSuperAdminAccess(access)) {
    return { ok: false, error: "Only Super Admin can manage roles." };
  }
  return { ok: true };
}

async function insertPermissionRows(
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  roleId: string,
  matrix: PermissionMatrix
): Promise<string | null> {
  const rows = MODULES.map((m) => ({
    role_id: roleId,
    module: m.id,
    can_view: matrix[m.id].view,
    can_create: matrix[m.id].create,
    can_edit: matrix[m.id].edit,
    can_delete: matrix[m.id].delete,
  }));
  const { error } = await supabase.from("role_permissions").insert(rows);
  return error ? error.message : null;
}

/**
 * Create a custom role (Super Admin only). Returns an error when the
 * roles tables are not live yet.
 */
export async function createCustomRole(input: {
  name: string;
  description: string;
  matrix: PermissionMatrix;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  const guard = await requireSuperAdmin();
  if (!guard.ok) return guard;
  if (!(await rolesTablesAvailable())) {
    return {
      ok: false,
      error:
        "Custom roles need the database migration (supabase/migrations/20261226-roles-access.sql) — it has not been run yet.",
    };
  }
  const name = input.name.trim();
  if (!name) return { ok: false, error: "Role name is required." };

  const supabase = await createServerSupabase();
  let key = slugifyRoleKey(name);
  if (BUILTIN_ROLE_KEYS.includes(key as never)) key = `custom-${key}`;
  // Keep the key unique.
  let suffix = 2;
  for (;;) {
    const { data } = await supabase.from("roles").select("id").eq("key", key).maybeSingle();
    if (!data) break;
    key = `${slugifyRoleKey(name)}-${suffix++}`;
  }

  const { data: role, error } = await supabase
    .from("roles")
    .insert({ key, name, description: input.description.trim(), is_builtin: false })
    .select("id")
    .single();
  if (error || !role) {
    return { ok: false, error: error?.message ?? "Could not create the role." };
  }
  const permError = await insertPermissionRows(supabase, (role as { id: string }).id, input.matrix);
  if (permError) {
    await supabase.from("roles").delete().eq("id", (role as { id: string }).id);
    return { ok: false, error: permError };
  }
  return { ok: true, id: (role as { id: string }).id };
}

/**
 * Update a custom role's name, description and matrix (Super Admin only).
 * Built-in roles are refused — their matrices are system defaults.
 */
export async function updateCustomRole(
  id: string,
  input: { name: string; description: string; matrix: PermissionMatrix }
): Promise<{ ok: boolean; error?: string }> {
  const guard = await requireSuperAdmin();
  if (!guard.ok) return guard;
  const supabase = await createServerSupabase();
  const { data: row, error } = await supabase
    .from("roles")
    .select("id, is_builtin")
    .eq("id", id)
    .single();
  if (error || !row) return { ok: false, error: "Role not found." };
  if ((row as { is_builtin: boolean }).is_builtin) {
    return { ok: false, error: "Built-in roles cannot be edited." };
  }
  const name = input.name.trim();
  if (!name) return { ok: false, error: "Role name is required." };
  const { error: updateError } = await supabase
    .from("roles")
    .update({ name, description: input.description.trim() })
    .eq("id", id);
  if (updateError) return { ok: false, error: updateError.message };
  const { error: deleteError } = await supabase.from("role_permissions").delete().eq("role_id", id);
  if (deleteError) return { ok: false, error: deleteError.message };
  const permError = await insertPermissionRows(supabase, id, input.matrix);
  if (permError) return { ok: false, error: permError };
  return { ok: true };
}

/**
 * Update a built-in role's name and description only (Super Admin only).
 * The matrix stays the system default from src/lib/roles.ts. The override
 * is stored on the seeded `roles` row, so it needs the migration live.
 */
export async function updateBuiltInRoleMeta(
  key: string,
  input: { name: string; description: string }
): Promise<{ ok: boolean; error?: string }> {
  const guard = await requireSuperAdmin();
  if (!guard.ok) return guard;
  if (!getBuiltInRole(key)) return { ok: false, error: "Not a built-in role." };
  if (!(await rolesTablesAvailable())) {
    return {
      ok: false,
      error:
        "Custom roles need the database migration (supabase/migrations/20261226-roles-access.sql) — it has not been run yet.",
    };
  }
  const name = input.name.trim();
  if (!name) return { ok: false, error: "Role name is required." };
  const supabase = await createServerSupabase();
  const { error } = await supabase
    .from("roles")
    .update({ name, description: input.description.trim() })
    .eq("key", key)
    .eq("is_builtin", true);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

/**
 * Delete a custom role (Super Admin only). Built-ins are refused.
 * With members and no reassignment target, returns a 'has members' error.
 * With a target, members move to it first: their role_id points at the
 * target when it is custom (and their built-in `role` falls back to
 * 'officer'), or is cleared and their built-in `role` becomes the
 * target's key when the target is built-in.
 */
export async function deleteCustomRole(
  id: string,
  reassignToId: string | null
): Promise<{ ok: boolean; error?: string }> {
  const guard = await requireSuperAdmin();
  if (!guard.ok) return guard;
  const supabase = await createServerSupabase();
  const { data: row, error } = await supabase
    .from("roles")
    .select("id, is_builtin")
    .eq("id", id)
    .single();
  if (error || !row) return { ok: false, error: "Role not found." };
  if ((row as { is_builtin: boolean }).is_builtin) {
    return { ok: false, error: "Built-in roles cannot be deleted." };
  }

  const { data: members } = await supabase.from("profiles").select("id").eq("role_id", id);
  const memberIds = (members ?? []).map((m) => (m as { id: string }).id);
  if (memberIds.length > 0 && !reassignToId) {
    return {
      ok: false,
      error: `This role has ${memberIds.length} member${memberIds.length === 1 ? "" : "s"}. Choose a role to reassign them to before deleting.`,
    };
  }

  if (memberIds.length > 0 && reassignToId) {
    const targetBuiltin = getBuiltInRole(reassignToId);
    let targetRoleId: string | null = null;
    let targetBaseRole = "officer";
    if (targetBuiltin) {
      targetBaseRole = targetBuiltin.key;
    } else {
      const { data: target } = await supabase
        .from("roles")
        .select("id, is_builtin")
        .eq("id", reassignToId)
        .single();
      if (!target) return { ok: false, error: "Reassignment role not found." };
      if ((target as { is_builtin: boolean }).is_builtin) {
        return { ok: false, error: "Reassignment role not found." };
      }
      targetRoleId = (target as { id: string }).id;
    }
    const { error: moveError } = await supabase
      .from("profiles")
      .update({ role_id: targetRoleId, role: targetBaseRole })
      .in("id", memberIds);
    if (moveError) return { ok: false, error: moveError.message };
  }

  await supabase.from("role_permissions").delete().eq("role_id", id);
  const { error: deleteError } = await supabase.from("roles").delete().eq("id", id);
  if (deleteError) return { ok: false, error: deleteError.message };
  return { ok: true };
}

/** Blank matrix helper for the create form's defaults. */
export { blankMatrix };
