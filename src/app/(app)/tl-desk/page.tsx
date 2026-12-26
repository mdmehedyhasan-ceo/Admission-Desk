import Link from "next/link";
import { requireUser, canSeeAllLeads } from "@/lib/auth";
import { PageTitle, Card } from "@/components/ui";
import { dayBounds, formatDateDMY } from "@/components/desk/desk-data";
import { fetchTeamMembers, countTeamMembers } from "@/lib/team-members";
import TlHero from "@/components/desk/TlHero";
import DeskToday from "@/components/desk/DeskToday";
import DeskDutyTomorrow from "@/components/desk/DeskDutyTomorrow";
import DeskFunnel from "@/components/desk/DeskFunnel";
import DeskSources from "@/components/desk/DeskSources";
import DeskTrend from "@/components/desk/DeskTrend";
import DeskWalkIn from "@/components/desk/DeskWalkIn";
import DeskProgress from "@/components/desk/DeskProgress";
import DeskMonth from "@/components/desk/DeskMonth";
import DeskOverview from "@/components/desk/DeskOverview";
import DeskDetails from "@/components/desk/DeskDetails";

export const dynamic = "force-dynamic";

/* ------------------------------------------------------------------ */
/* TL Admission Desk — rebuilt to the DataBrandix "TL Admission Desk"  */
/* screenshot (2026-12-26). Replaces the old period-pills layout       */
/* entirely. Removed with it: the summary StatCards (Total Leads /     */
/* Follow-ups Due / New Leads / Calls / Admissions / Conversion),      */
/* Top Performers Today, Admissions Today and the Follow-up Queue —    */
/* that content lives on the Performance and Home pages.               */
/*                                                                     */
/* Scope: Super Admin and Coordinator only (canSeeAllLeads — verified */
/* in src/lib/auth.ts it means exactly those two roles).               */
/*                                                                     */
/* Member selection: ?show=<authId> scopes every desk section to      */
/* that member; ?show=team or absent = whole team. The member list     */
/* comes from fetchTeamMembers() (src/lib/team-members.ts).            */
/*                                                                     */
/* No figure is hardcoded: the database has 0 leads, so every desk     */
/* section honestly shows 0 / empty until leads exist.                 */
/* ------------------------------------------------------------------ */

type SearchParams = Record<string, string | string[] | undefined>;

function firstParam(sp: SearchParams, key: string): string {
  const v = sp[key];
  if (Array.isArray(v)) return v[0] ?? "";
  return v ?? "";
}

export default async function TlDeskPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const session = await requireUser();
  const params = await searchParams;

  // GATE: Super Admin and Coordinator only.
  if (!canSeeAllLeads(session)) {
    return (
      <div className="space-y-4">
        <PageTitle title="TL Admission Desk" subtitle="Team leader overview" />
        <Card>
          <h2 className="font-bold mb-2">Not authorised</h2>
          <p className="text-sm text-slate-600">
            The TL Admission Desk is available to Super Admin and Coordinator
            roles only. Your own numbers are on{" "}
            <Link href="/performance" className="text-blue-600 font-semibold">
              My Performance
            </Link>
            .
          </p>
        </Card>
      </div>
    );
  }

  // Team roster (Worker C contract: src/lib/team-members.ts).
  const members = await fetchTeamMembers();
  // Member count EXCLUDES the logged-in team lead himself.
  const memberCount = countTeamMembers(members, session.authId);

  // Member selection: ?show=<authId>; "team" / absent / unknown = whole team.
  const showRaw = firstParam(params, "show");
  const selected =
    showRaw && showRaw !== "team"
      ? members.find((m) => m.hasProfile && m.authId === showRaw)
      : undefined;
  const member = selected
    ? {
        id: selected.authId as string,
        name: selected.name,
        role: selected.role ?? undefined,
      }
    : undefined;
  const teamScope = !member;

  const leadName = session.profile?.full_name ?? "";
  // Dhaka date, via the shared helper (Worker B owns the Asia/Dhaka fix).
  const todayStr = formatDateDMY(dayBounds().todayStr);

  const deskProps = {
    session,
    teamScope,
    sp: params,
    member,
    basePath: "/tl-desk",
  };

  return (
    <div className="space-y-4">
      <TlHero
        leadName={leadName || "Your"}
        memberCount={memberCount}
        todayStr={todayStr}
        members={members}
        selectedShow={selected ? (selected.authId as string) : "team"}
        sp={params}
      />
      <DeskToday {...deskProps} />
      <DeskDutyTomorrow {...deskProps} />
      <DeskFunnel {...deskProps} />
      <div className="grid lg:grid-cols-2 gap-4">
        <DeskSources {...deskProps} />
        <DeskTrend {...deskProps} />
      </div>
      <DeskWalkIn {...deskProps} />
      <DeskProgress {...deskProps} />
      <DeskMonth {...deskProps} />
      <DeskOverview {...deskProps} />
      <DeskDetails {...deskProps} />
    </div>
  );
}
