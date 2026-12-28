import { createServerSupabase } from "./supabase/server";
import type { TeamMember } from "./team-member-options";

/** Re-exported so server code can keep importing the type from here. */
export type { TeamMember } from "./team-member-options";
export {
  findTeamMember,
  parseTeamMemberValue,
  teamMemberLabel,
  teamMemberOptionValue,
  type ParsedTeamMemberValue,
} from "./team-member-options";

/**
 * Team-member data for the TL Admission Desk.
 *
 * Reads the employee directory (`public.employees`, migration
 * `supabase/migrations/20261226-employees-directory.sql`) and links each
 * row to its CRM login (`public.profiles`) via `employees.profile_id`.
 *
 * MEMBER-COUNT RULE (hero count on the TL Desk):
 * the hero counts ACTIVE employees EXCLUDING the team lead himself (the
 * logged-in Super Admin / Coordinator). `countTeamMembers()` below
 * implements it: a member is excluded only when their linked profile id
 * equals the lead's auth id. Members with no profile yet (no CRM login)
 * still count — they are team members, just without a login.
 * For the seeded 14-person directory (codes 00001–00014, all Active,
 * profile linked only for 00001) the lead's own row is 00001, so the
 * hero count is 13.
 *
 * Query shape: two queries, the same pattern as
 * `src/app/(app)/hr/employees/page.tsx` — employees first, then the
 * linked profiles by id. This deliberately does NOT rely on PostgREST
 * foreign-key embedding, so it works whether or not the FK is exposed.
 * If the directory table does not exist yet (migration not run), the
 * helper returns [] instead of crashing.
 *
 * NOTE: the TeamMember type and the pure option helpers live in
 * ./team-member-options.ts (no server imports) because the lead-owner
 * pickers in client components need them — importing this file from a
 * client component would pull next/headers into the browser bundle.
 */

type EmployeeRow = {
  id: string | null;
  employee_code: string | null;
  full_name: string | null;
  designation: string | null;
  profile_id: string | null;
};

/** All active employees, ordered by employee_code ascending. */
export async function fetchTeamMembers(): Promise<TeamMember[]> {
  const supabase = await createServerSupabase();

  const { data: employees, error } = await supabase
    .from("employees")
    .select("id, employee_code, full_name, designation, profile_id")
    .eq("status", "Active")
    .order("employee_code", { ascending: true });

  if (error || !employees) {
    // Table missing (directory migration not run) or unreadable — the TL
    // Desk shows its honest empty state instead of crashing.
    console.warn("[team-members] employees directory unreadable:", error?.message ?? "no data");
    return [];
  }

  const rows = employees as EmployeeRow[];
  const profileIds = [...new Set(rows.map((e) => e.profile_id).filter((id): id is string => !!id))];

  let roleByProfileId = new Map<string, string>();
  if (profileIds.length > 0) {
    const { data: linkedProfiles } = await supabase
      .from("profiles")
      .select("id, role")
      .in("id", profileIds);
    roleByProfileId = new Map(
      ((linkedProfiles ?? []) as { id: string; role: string }[]).map((p) => [p.id, p.role])
    );
  }

  return rows.map((e) => ({
    employeeId: e.id ?? null,
    authId: e.profile_id ?? null,
    name: e.full_name ?? "",
    employeeCode: e.employee_code ?? null,
    designation: e.designation ?? "",
    role: e.profile_id ? (roleByProfileId.get(e.profile_id) ?? null) : null,
    hasProfile: e.profile_id !== null,
  }));
}

/**
 * Hero count: active team members EXCLUDING the team lead himself.
 * `leadAuthId` is the logged-in lead's auth id (session.authId). Only a
 * member whose linked profile id equals it is excluded; members with no
 * profile (authId null) always count. A null leadAuthId excludes nobody.
 */
export function countTeamMembers(members: TeamMember[], leadAuthId: string | null): number {
  return members.filter((m) => m.authId === null || m.authId !== leadAuthId).length;
}
