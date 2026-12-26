import { redirect } from "next/navigation";
import { createServerSupabase } from "./supabase/server";
import type { Role } from "./types";
import type { SessionUser } from "./auth";

/**
 * Roles & Access — permission matrix core.
 *
 * The 5 built-in roles are the system defaults (their matrices live here).
 * Custom roles live in the `roles` / `role_permissions` tables (proposal-only
 * migration `supabase/migrations/20261226-roles-access.sql`, NOT run yet).
 * Until that migration is run, every user resolves to a built-in matrix and
 * the roles pages show an honest note that custom roles need the migration.
 *
 * Row-level scoping (officers see only their own leads, coordinators see
 * all) is NOT part of the matrix — it stays in the existing query logic
 * (`canSeeAllLeads` / owner filters). The matrix only answers "may this
 * user open/use this module".
 */

/** One row of the permission matrix. */
export const MODULES = [
  { id: "dashboard", label: "Dashboard" },
  { id: "calendar", label: "My Calendar" },
  { id: "leads", label: "Leads" },
  { id: "lead_contacts", label: "Lead Contacts" },
  { id: "calls_today", label: "My Calls Today" },
  { id: "bad_contacts", label: "Bad Contacts" },
  { id: "tl_desk", label: "TL Admission Desk" },
  { id: "support_desk", label: "Lead Support Desk" },
  { id: "officer_duty", label: "Officer Duty" },
  { id: "hr", label: "HR" },
  { id: "finance", label: "Finance" },
  { id: "work", label: "Work" },
  { id: "tickets", label: "Tickets" },
  { id: "events", label: "Events" },
  { id: "notice_board", label: "Notice Board" },
  { id: "knowledge_base", label: "Knowledge Base" },
  { id: "recruit", label: "Recruit" },
  { id: "biometric", label: "Biometric" },
  { id: "performance", label: "Performance" },
  { id: "monitor_center", label: "Monitor Center" },
  { id: "reports", label: "Reports" },
  { id: "settings", label: "Settings" },
  { id: "csv_import", label: "CSV Import" },
  { id: "lead_admin", label: "Lead Admin" },
  { id: "deals", label: "Deals" },
  { id: "messaging", label: "SMS & Email" },
  { id: "kpi_fees", label: "KPI & Fees" },
  { id: "qr_links", label: "QR & Links" },
  { id: "roles_access", label: "Roles & Access" },
] as const;

export type ModuleId = (typeof MODULES)[number]["id"];

export type PermissionAction = "view" | "create" | "edit" | "delete";

export interface PermissionSet {
  view: boolean;
  create: boolean;
  edit: boolean;
  delete: boolean;
}

export type PermissionMatrix = Record<ModuleId, PermissionSet>;

export interface RoleDefinition {
  /** Built-in key ('super_admin' | 'coordinator' | 'officer' | 'counselor' | 'viewer') or a custom role's key. */
  key: string;
  name: string;
  description: string;
  builtin: boolean;
  matrix: PermissionMatrix;
}

/** A row of the `roles` table (custom roles only once the migration is live). */
export interface CustomRole {
  id: string;
  key: string;
  name: string;
  description: string;
  is_builtin: boolean;
  created_at: string;
  updated_at?: string;
}

/** A row of the `role_permissions` table. */
export interface RolePermissionRow {
  role_id: string;
  module: string;
  can_view: boolean;
  can_create: boolean;
  can_edit: boolean;
  can_delete: boolean;
}

export const BUILTIN_ROLE_KEYS: Role[] = ["super_admin", "coordinator", "officer", "counselor", "viewer"];

const none = (): PermissionSet => ({ view: false, create: false, edit: false, delete: false });
const all = (): PermissionSet => ({ view: true, create: true, edit: true, delete: true });
const viewOnly = (): PermissionSet => ({ view: true, create: false, edit: false, delete: false });
const readWrite = (): PermissionSet => ({ view: true, create: true, edit: true, delete: false });

function blankMatrix(): PermissionMatrix {
  return Object.fromEntries(MODULES.map((m) => [m.id, none()])) as PermissionMatrix;
}

function matrixWith(overrides: Partial<Record<ModuleId, PermissionSet>>): PermissionMatrix {
  return { ...blankMatrix(), ...overrides };
}

/** Admission-work modules a Coordinator / Officer may create and edit in. */
const ADMISSION_WORK: ModuleId[] = [
  "leads",
  "lead_contacts",
  "calls_today",
  "bad_contacts",
  "tl_desk",
  "support_desk",
  "officer_duty",
  "csv_import",
];

function workMatrix(viewModules: ModuleId[], workModules: ModuleId[]): PermissionMatrix {
  const m = blankMatrix();
  for (const id of viewModules) m[id] = viewOnly();
  for (const id of workModules) m[id] = readWrite();
  return m;
}

/** Built-in role definitions — the system defaults. */
export const BUILTIN_ROLES: Record<Role, RoleDefinition> = {
  super_admin: {
    key: "super_admin",
    name: "Super Admin",
    description: "Full access to everything, including Roles & Access and user management.",
    builtin: true,
    matrix: matrixWith(Object.fromEntries(MODULES.map((m) => [m.id, all()])) as Partial<Record<ModuleId, PermissionSet>>),
  },
  coordinator: {
    key: "coordinator",
    name: "Coordinator",
    description: "Sees the whole office, manages the admission panel, CSV import and approvals. Cannot manage roles.",
    builtin: true,
    matrix: workMatrix(
      [
        "dashboard",
        "calendar",
        "hr",
        "finance",
        "work",
        "tickets",
        "events",
        "notice_board",
        "knowledge_base",
        "recruit",
        "biometric",
        "performance",
        "monitor_center",
        "reports",
        "settings",
        "lead_admin",
        "deals",
        "messaging",
        "kpi_fees",
        "qr_links",
      ],
      ADMISSION_WORK
    ),
  },
  officer: {
    key: "officer",
    name: "Admission Officer",
    description: "Works only on their own leads and tasks. Read-only on office-wide reports.",
    builtin: true,
    matrix: workMatrix(
      ["dashboard", "calendar", "knowledge_base", "notice_board", "events", "tickets", "work", "reports", "deals", "messaging", "kpi_fees", "qr_links"],
      ["leads", "lead_contacts", "calls_today", "bad_contacts", "support_desk"]
    ),
  },
  counselor: {
    key: "counselor",
    name: "Education Counselor (Telecommunication Officer)",
    description:
      "Backend caller — calls students and hands positive leads over. Same access as an Admission Officer, plus read/write on Work so they can log work.",
    builtin: true,
    matrix: workMatrix(
      ["dashboard", "calendar", "knowledge_base", "notice_board", "events", "tickets", "reports", "deals", "messaging", "kpi_fees", "qr_links"],
      ["leads", "lead_contacts", "calls_today", "bad_contacts", "support_desk", "work"]
    ),
  },
  viewer: {
    key: "viewer",
    name: "Viewer",
    description: "Read-only access to dashboards, leads and reports. Cannot create, edit or delete anything.",
    builtin: true,
    matrix: workMatrix(
      ["dashboard", "leads", "lead_contacts", "calls_today", "knowledge_base", "notice_board", "reports", "qr_links"],
      []
    ),
  },
};

export function getBuiltInRole(key: string): RoleDefinition | null {
  if (key === "super_admin" || key === "coordinator" || key === "officer" || key === "counselor" || key === "viewer") {
    return BUILTIN_ROLES[key];
  }
  return null;
}

/** Build a matrix from `role_permissions` rows (missing modules stay denied). */
export function matrixFromRows(rows: RolePermissionRow[]): PermissionMatrix {
  const m = blankMatrix();
  for (const r of rows) {
    if (r.module in m) {
      m[r.module as ModuleId] = {
        view: !!r.can_view,
        create: !!r.can_create,
        edit: !!r.can_edit,
        delete: !!r.can_delete,
      };
    }
  }
  return m;
}

/** What the logged-in user may actually do, after resolving their role. */
export interface EffectiveAccess {
  /** Built-in key, or a custom role's key. */
  roleKey: string;
  roleName: string;
  isCustom: boolean;
  matrix: PermissionMatrix;
}

/**
 * Resolve the logged-in user's effective permissions. A profile with a
 * `role_id` (custom role, once the migration is live) uses that role's
 * stored matrix; otherwise the built-in matrix for `profiles.role` applies.
 * If the roles tables do not exist yet, the query fails and we fall back
 * silently to the built-in matrix — never crash.
 */
export async function getEffectiveAccess(session: SessionUser): Promise<EffectiveAccess> {
  const profile = session.profile;
  if (!profile) {
    return { roleKey: "viewer", roleName: "Viewer", isCustom: false, matrix: BUILTIN_ROLES.viewer.matrix };
  }
  const roleId = (profile as unknown as { role_id?: string | null }).role_id;
  if (roleId) {
    try {
      const supabase = await createServerSupabase();
      const { data: role } = await supabase
        .from("roles")
        .select("id, key, name, description, is_builtin")
        .eq("id", roleId)
        .single();
      if (role) {
        const { data: perms } = await supabase
          .from("role_permissions")
          .select("module, can_view, can_create, can_edit, can_delete")
          .eq("role_id", roleId);
        return {
          roleKey: (role as { key: string }).key,
          roleName: (role as { name: string }).name,
          isCustom: !(role as { is_builtin: boolean }).is_builtin,
          matrix: matrixFromRows((perms ?? []) as RolePermissionRow[]),
        };
      }
    } catch {
      // Roles tables not live yet — fall through to the built-in matrix.
    }
  }
  const builtin = BUILTIN_ROLES[profile.role] ?? BUILTIN_ROLES.officer;
  return { roleKey: builtin.key, roleName: builtin.name, isCustom: false, matrix: builtin.matrix };
}

/** May this access do `action` on `module`? Super Admin bypasses everything. */
export function canAccess(access: EffectiveAccess, module: ModuleId, action: PermissionAction): boolean {
  if (access.roleKey === "super_admin") return true;
  return access.matrix[module]?.[action] ?? false;
}

export function isSuperAdminAccess(access: EffectiveAccess): boolean {
  return access.roleKey === "super_admin";
}

/**
 * Require a permission for the logged-in user; otherwise show the honest
 * access-denied page instead of crashing.
 */
export async function requirePermission(
  session: SessionUser,
  module: ModuleId,
  action: PermissionAction = "view"
): Promise<EffectiveAccess> {
  const access = await getEffectiveAccess(session);
  if (!canAccess(access, module, action)) redirect("/access-denied");
  return access;
}
