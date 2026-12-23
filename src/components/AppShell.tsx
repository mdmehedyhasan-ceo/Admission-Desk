import { redirect } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/constants";
import ShellNav from "@/components/ShellNav";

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

  return (
    <ShellNav
      name={session.profile.full_name}
      initials={initials}
      roleLabel={ROLE_LABELS[session.profile.role] ?? session.profile.role}
      unread={unread ?? 0}
      isSuperAdmin={session.profile.role === "super_admin"}
    >
      {children}
    </ShellNav>
  );
}
