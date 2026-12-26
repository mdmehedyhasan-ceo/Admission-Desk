import { requireUser } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase/server";
import AddLeadForm, {
  type CurrentUserOption,
  type OfficerOption,
  type ReferrerOption,
} from "./AddLeadForm";

export const dynamic = "force-dynamic";

/**
 * /leads/new — the "Add Lead Contact Info" modal (DataBrandix parity).
 *
 * Server component: loads the signed-in user plus the officer list (Lead
 * Owner / Added By options) and the active referrers (Reference dropdown),
 * then hands them to the client form. The form itself renders as a modal
 * overlay; closing it returns to /leads.
 */
export default async function NewLeadPage() {
  const session = await requireUser();
  const supabase = await createServerSupabase();

  const currentUser: CurrentUserOption = {
    id: session.authId,
    fullName: session.profile?.full_name ?? "",
  };

  const { data: officersRaw } = await supabase
    .from("profiles")
    .select("id, full_name, role")
    .in("role", ["officer", "coordinator", "super_admin"])
    .order("full_name")
    .limit(100);
  const officers: OfficerOption[] = (
    (officersRaw ?? []) as { id: string; full_name: string; role: string }[]
  ).map((o) => ({ id: o.id, full_name: o.full_name ?? "", role: o.role ?? "" }));
  // Guarantee the current user is always an option, even if the list
  // query comes back empty.
  if (!officers.some((o) => o.id === currentUser.id)) {
    officers.unshift({
      id: currentUser.id,
      full_name: currentUser.fullName,
      role: session.profile?.role ?? "",
    });
  }

  const { data: referrersRaw } = await supabase
    .from("referrers")
    .select("id, name, type")
    .eq("status", "active")
    .order("name")
    .limit(200);
  const referrers: ReferrerOption[] = (
    (referrersRaw ?? []) as { id: string; name: string; type: string }[]
  ).map((r) => ({ id: r.id, name: r.name ?? "", type: r.type ?? "" }));

  return (
    <AddLeadForm currentUser={currentUser} officers={officers} referrers={referrers} />
  );
}
