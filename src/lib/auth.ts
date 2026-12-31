import { redirect } from "next/navigation";
import { createServerSupabase } from "./supabase/server";
import type { Profile, Role } from "./types";

export interface SessionUser {
  authId: string;
  email: string;
  profile: Profile | null;
}

/** Current signed-in user + profile (null when not logged in). */
export async function getSessionUser(): Promise<SessionUser | null> {
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  return { authId: user.id, email: user.email ?? "", profile: profile as Profile | null };
}

/** Require a logged-in, approved user; otherwise redirect to /login. */
export async function requireUser(): Promise<SessionUser> {
  const session = await getSessionUser();
  if (!session) redirect("/login");
  if (!session.profile) redirect("/login?error=profile");
  if (!session.profile.approved) redirect("/login?error=not-approved");
  return session;
}

/** Require one of the given roles (Super Admin / Coordinator etc.). */
export async function requireRole(roles: Role[]): Promise<SessionUser> {
  const session = await requireUser();
  if (!roles.includes(session.profile!.role)) redirect("/home");
  return session;
}

/** Can the current user see the whole office (all leads), or only their own? */
export function canSeeAllLeads(viewer: SessionUser): boolean {
  const role = viewer.profile?.role;
  return role === "super_admin" || role === "coordinator";
}

/** Can the current user write (add/edit leads, visits, bookings)? Viewers are read-only. */
export function canWrite(viewer: SessionUser): boolean {
  return viewer.profile?.role !== "viewer";
}

/**
 * Is the current user a Social Media Assistant? They may ONLY add leads
 * (and submit social links) — they may not view or act on existing
 * leads at all. canWrite() is true for them (they are not viewers), so
 * every lead-path guard must check this role explicitly instead of
 * relying on canWrite() alone. See canActOnLead in
 * leads/[id]/actions.ts.
 */
export function isSocialMediaAssistant(viewer: SessionUser): boolean {
  return viewer.profile?.role === "social_media_assistant";
}
