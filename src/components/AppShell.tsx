import { redirect } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { getEffectiveAccess, canAccess } from "@/lib/roles";
import { ROLE_LABELS } from "@/lib/constants";
import ShellNav from "@/components/ShellNav";
import ActivityViewLogger from "@/components/ActivityViewLogger";

export const dynamic = "force-dynamic";

export default async function AppShell({ children }: { children: React.ReactNode }) {
  const session = await getSessionUser();
  if (!session) redirect("/login");
  if (!session.profile) redirect("/login?error=profile");
  if (!session.profile.approved) redirect("/login?error=not-approved");

  const supabase = await createServerSupabase();
  const { count: unread } = await supabase
    .from("notifications")
    .select("*", { count: "exact", head: true })
    .eq("user_id", session.authId)
    .eq("is_read", false);

  const initials = session.profile.full_name
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("");

  // Effective permissions (custom role matrix when one is assigned, else the
  // built-in matrix). Only used here to gate the Roles & Access nav entry.
  const access = await getEffectiveAccess(session);
  const canViewRolesAccess = canAccess(access, "roles_access", "view");

  return (
    <ShellNav
      name={session.profile.full_name}
      initials={initials}
      roleLabel={ROLE_LABELS[session.profile.role] ?? session.profile.role}
      role={session.profile.role}
      canViewRolesAccess={canViewRolesAccess}
      unread={unread ?? 0}
    >
      <ActivityViewLogger session={session} />
      {children}
    </ShellNav>
  );
}
