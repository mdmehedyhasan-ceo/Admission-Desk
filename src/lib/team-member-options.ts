/**
 * Pure team-member option helpers (2026-12-28) — NO server imports.
 *
 * The Lead Owner / Added By pickers in the client components
 * (AddLeadForm, StudentContactEditCard, LeadDetailActionRow) need the
 * option value / label / lookup helpers, but `src/lib/team-members.ts`
 * imports the server Supabase client (`next/headers`), which cannot be
 * bundled into a client component. So the type and the pure helpers
 * live here; team-members.ts (server-only) re-exports them and adds
 * fetchTeamMembers() / countTeamMembers().
 */

export interface TeamMember {
  /** employees.id — the roster row. Null only when the row has no id (never live). */
  employeeId: string | null;
  /** profiles.id (= auth user id) when the employee has a CRM login; null otherwise. */
  authId: string | null;
  /** employees.full_name */
  name: string;
  employeeCode: string | null;
  designation: string;
  /** profiles.role when linked, else null. */
  role: string | null;
  hasProfile: boolean;
}

/**
 * Option value carried by the lead-owner / Added By pickers.
 * `emp:<employees.id>` is the roster identity; `auth:<profiles.id>` is
 * the legacy login identity (kept so a bare profile id submitted by an
 * older form still resolves). The pickers always emit the `emp:` form
 * when the member has a roster row — which is every live employee.
 */
export function teamMemberOptionValue(m: TeamMember): string {
  if (m.employeeId) return `emp:${m.employeeId}`;
  if (m.authId) return `auth:${m.authId}`;
  return "";
}

/** "Name — Designation (00002)" plus " (no CRM login yet)" when unlinked. */
export function teamMemberLabel(m: TeamMember): string {
  const role = m.designation ? ` — ${m.designation}` : "";
  const code = m.employeeCode ? ` (${m.employeeCode})` : "";
  const noLogin = m.hasProfile ? "" : " (no CRM login yet)";
  return `${m.name}${role}${code}${noLogin}`;
}

export type ParsedTeamMemberValue =
  | { kind: "employee"; id: string }
  | { kind: "auth"; id: string }
  | null;

/** Parse a picker value; a bare UUID is treated as a legacy auth id. */
export function parseTeamMemberValue(raw: string): ParsedTeamMemberValue {
  const v = (raw ?? "").trim();
  if (!v) return null;
  if (v.startsWith("emp:")) return { kind: "employee", id: v.slice(4) };
  if (v.startsWith("auth:")) return { kind: "auth", id: v.slice(5) };
  return { kind: "auth", id: v };
}

/** Find the roster member a picker value refers to, or undefined. */
export function findTeamMember(members: TeamMember[], raw: string): TeamMember | undefined {
  const parsed = parseTeamMemberValue(raw);
  if (!parsed) return undefined;
  return parsed.kind === "employee"
    ? members.find((m) => m.employeeId === parsed.id)
    : members.find((m) => m.authId === parsed.id);
}
