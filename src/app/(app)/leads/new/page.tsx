import { requireUser } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase/server";
import { fetchTeamMembers } from "@/lib/team-members";
import AddLeadForm, {
  type CurrentUserOption,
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
 *
 * Owner / Added By list (2026-12-28): ALL Active employees from the
 * directory via fetchTeamMembers() — name + designation + employee code
 * — including employees with no CRM login yet, labelled "(no CRM login
 * yet)". They are SELECTABLE here (unlike the TL Desk, which disables
 * them because its selection drives an authId-scoped query): a lead
 * owner must be assignable in the roster sense once migration
 * 20261228-lead-owner-employee.sql runs. Until it runs, picking a
 * no-login employee is refused by the save action with an honest
 * message naming the migration; picking an employee with a login works
 * exactly as before. The old profiles-only list is gone — with one
 * live login it showed only the owner's name.
 */
export default async function NewLeadPage() {
  const session = await requireUser();
  const supabase = await createServerSupabase();

  const currentUser: CurrentUserOption = {
    id: session.authId,
    fullName: session.profile?.full_name ?? "",
  };

  const teamMembers = await fetchTeamMembers();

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
    <AddLeadForm currentUser={currentUser} teamMembers={teamMembers} referrers={referrers} />
  );
}
