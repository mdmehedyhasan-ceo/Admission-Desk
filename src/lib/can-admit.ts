import type { SessionUser } from "./auth";

/**
 * canAdmit — who may admit a student.
 *
 * DataBrandix counselor deep dive (2026-12-26, §3.5): a counselor clicking
 * "Remote / Online Admission" gets 403 Permission Denied — counselors
 * cannot admit at all; admission is an Admission Officer permission.
 *
 *   may admit: super_admin, coordinator, officer
 *   may NOT admit: counselor, viewer (viewers are read-only anyway)
 *
 * This helper is the single place the rule lives. It is imported and
 * enforced server-side in leads/[id]/actions.ts, and in the UI (Log
 * Contact modal Admit option, visits quick-admit) and the visits
 * server action.
 */
export function canAdmit(session: SessionUser): boolean {
  const role = session.profile?.role;
  return role === "super_admin" || role === "coordinator" || role === "officer";
}
