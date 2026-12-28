import type { SupabaseClient } from "@supabase/supabase-js";
import {
  fetchTeamMembers,
  findTeamMember,
  type TeamMember,
} from "./team-members";

/**
 * Lead-ownership transfer helpers (2026-12-28).
 *
 * RULE (migration 20261228-lead-owner-employee.sql, proposal only, NOT
 * run): `leads.owner_id` stays the login-linked owner. When the target
 * employee HAS a CRM login, set BOTH `owner_id` and
 * `owner_employee_id` (+ `owner_name`). When the target has NO login,
 * set `owner_employee_id` + `owner_name` and leave `owner_id` NULL —
 * the assignment is recorded in the roster sense only. The same rule
 * applies to Added By via `added_by_employee_id` (+ `added_by_id` /
 * `added_by_name`, whose auth-side columns are proposed separately in
 * 20261226-add-lead-parity.sql).
 *
 * DEGRADATION: until the migration runs, transfers to employees WITH a
 * login keep working exactly as today (the `owner_id` path — the new
 * column is attempted first and dropped on a missing-column error).
 * Transfers to employees WITHOUT a login are REFUSED with an honest
 * message naming the missing migration — never silently stored as a
 * name-only owner. Nothing here changes RLS: an employee with no
 * profiles/auth row still cannot see "their" leads until they register
 * and are approved.
 */

export const OWNER_EMPLOYEE_MIGRATION = "20261228-lead-owner-employee.sql";

/** Shown when a no-login transfer is attempted before the migration runs. */
export const NO_LOGIN_OWNER_MESSAGE =
  "Owner transfer to employees without a login needs a database update that has not run yet — " +
  "migration 20261228-lead-owner-employee.sql adds leads.owner_employee_id. " +
  "This employee has no CRM login yet — they cannot see this lead until they register and are approved. " +
  "The assignment is recorded in the roster only after that update runs.";

export const NO_LOGIN_ADDED_BY_MESSAGE =
  "Added By for employees without a login needs a database update that has not run yet — " +
  "migration 20261228-lead-owner-employee.sql adds leads.added_by_employee_id. " +
  "This employee has no CRM login yet — they cannot see this lead until they register and are approved.";

/** True when a Supabase error means "column/table does not exist yet" —
 *  i.e. a proposal-only migration has not been applied. Same test as
 *  updateStudentContact's local helper in [id]/actions.ts. */
export function isMissingColumnError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === "PGRST204" ||
    error.code === "42703" ||
    error.code === "42P01" ||
    /column .* does not exist/i.test(error.message ?? "") ||
    /Could not find the .* column/i.test(error.message ?? "") ||
    /relation .* does not exist/i.test(error.message ?? "")
  );
}

/** Best-effort probe: does `column` exist on public.leads yet? */
export async function leadsHasColumn(
  supabase: SupabaseClient,
  column: string
): Promise<boolean> {
  const { error } = await supabase.from("leads").select(column).limit(1);
  return !error;
}

/** Resolve a picker value ("emp:<id>" / "auth:<id>" / bare UUID) to a
 *  roster member, loading the directory when `members` is not given. */
export async function resolveOwnerTarget(
  raw: string,
  members?: TeamMember[]
): Promise<TeamMember | undefined> {
  const list = members ?? (await fetchTeamMembers());
  return findTeamMember(list, raw);
}

/**
 * Update a lead's owner. Returns ok, or an honest error when the target
 * has no login and the migration has not run yet.
 *
 * With a login: tries {owner_id, owner_name, owner_employee_id} first,
 * then retries without owner_employee_id when the column is missing —
 * so the pre-migration behaviour is byte-for-byte today's.
 * Without a login: refuses unless owner_employee_id exists, then sets
 * owner_id NULL + owner_name + owner_employee_id.
 */
export async function updateLeadOwner(
  supabase: SupabaseClient,
  leadId: string,
  target: TeamMember
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (target.hasProfile && target.authId) {
    const withEmployee = {
      owner_id: target.authId,
      owner_name: target.name,
      owner_employee_id: target.employeeId,
    };
    const { error } = await supabase.from("leads").update(withEmployee).eq("id", leadId);
    if (!error) return { ok: true };
    if (isMissingColumnError(error)) {
      const { error: retryError } = await supabase
        .from("leads")
        .update({ owner_id: target.authId, owner_name: target.name })
        .eq("id", leadId);
      if (!retryError) return { ok: true };
      return { ok: false, error: "Lead could not be reassigned: " + retryError.message };
    }
    return { ok: false, error: "Lead could not be reassigned: " + error.message };
  }

  // No CRM login: the roster link is the only thing that can record it.
  if (!(await leadsHasColumn(supabase, "owner_employee_id"))) {
    return { ok: false, error: NO_LOGIN_OWNER_MESSAGE };
  }
  const { error } = await supabase
    .from("leads")
    .update({ owner_id: null, owner_name: target.name, owner_employee_id: target.employeeId })
    .eq("id", leadId);
  if (error) return { ok: false, error: "Lead could not be reassigned: " + error.message };
  return { ok: true };
}

/**
 * Update a lead's Added By (Super Admin only — callers enforce it).
 * Same rule as the owner: with a login, store added_by_id +
 * added_by_name + added_by_employee_id, dropping missing columns on
 * retry so the pre-migration path still records the name; without a
 * login, refuse unless added_by_employee_id exists.
 */
export async function updateLeadAddedBy(
  supabase: SupabaseClient,
  leadId: string,
  target: TeamMember
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (target.hasProfile && target.authId) {
    const full = {
      added_by_id: target.authId,
      added_by_name: target.name,
      added_by_employee_id: target.employeeId,
    };
    const { error } = await supabase.from("leads").update(full).eq("id", leadId);
    if (!error) return { ok: true };
    if (isMissingColumnError(error)) {
      const { error: retryError } = await supabase
        .from("leads")
        .update({ added_by_id: target.authId, added_by_name: target.name })
        .eq("id", leadId);
      if (!retryError) return { ok: true };
      if (isMissingColumnError(retryError)) {
        const { error: nameOnlyError } = await supabase
          .from("leads")
          .update({ added_by_name: target.name })
          .eq("id", leadId);
        if (!nameOnlyError) return { ok: true };
        return { ok: false, error: "Added By could not be saved: " + nameOnlyError.message };
      }
      return { ok: false, error: "Added By could not be saved: " + retryError.message };
    }
    return { ok: false, error: "Added By could not be saved: " + error.message };
  }

  if (!(await leadsHasColumn(supabase, "added_by_employee_id"))) {
    return { ok: false, error: NO_LOGIN_ADDED_BY_MESSAGE };
  }
  const { error } = await supabase
    .from("leads")
    .update({ added_by_id: null, added_by_name: target.name, added_by_employee_id: target.employeeId })
    .eq("id", leadId);
  if (error) return { ok: false, error: "Added By could not be saved: " + error.message };
  return { ok: true };
}

/** Insert a lead_notes kind:"system" reassignment row (reassignOfficer format). */
export async function insertReassignNote(
  supabase: SupabaseClient,
  leadId: string,
  authorId: string,
  authorName: string,
  oldOwnerName: string | null | undefined,
  newOwnerName: string
): Promise<void> {
  await supabase.from("lead_notes").insert({
    lead_id: leadId,
    author_id: authorId,
    author_name: authorName,
    kind: "system",
    body: `Lead reassigned from ${oldOwnerName || "Unassigned"} to ${newOwnerName}.`,
    outcome: "",
  });
}
