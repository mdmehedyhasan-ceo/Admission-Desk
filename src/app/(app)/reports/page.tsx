import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canSeeAllLeads } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState } from "@/components/ui";
import { fmtDate, fmtBDT, monthRange, todayDhaka, btnBlue } from "../support-desk/en-format";
import { SOURCE_LABELS } from "@/lib/constants";
import { programLabel } from "@/lib/programs";
import type { Admission, Lead } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const tab = params.tab === "deal" ? "deal" : "agent";
  const month = todayDhaka().slice(0, 7);
  const { start, end } = monthRange(month);
  const from = params.from ?? start;
  const to = params.to ?? end;
  const agent = params.agent ?? "";
  const supabase = await createServerSupabase();
  const isAdmin = canSeeAllLeads(session);
  const myName = session.profile?.full_name ?? "";

  // Deal close date = admitted_on; the date filter is based on it.
  const { data: admissionsRaw } = await supabase
    .from("admissions")
    .select("*")
    .gte("admitted_on", from)
    .lte("admitted_on", to)
    .order("admitted_on", { ascending: false })
    .limit(500);
  let admissions = (admissionsRaw ?? []) as Admission[];
  // Role scoping: officers see only their own deals.
  if (!isAdmin) admissions = admissions.filter((a) => a.followup_by === myName);
  const effectiveAgent = !isAdmin ? myName : agent;
  if (effectiveAgent) admissions = admissions.filter((a) => a.followup_by === effectiveAgent);

  const leadIds = [...new Set(admissions.map((a) => a.lead_id).filter((x): x is string => !!x))];
  const leadById = new Map<string, Lead>();
  if (leadIds.length > 0) {
    const { data: leadsRaw } = await supabase.from("leads").select("*").in("id", leadIds).limit(500);
    (leadsRaw ?? []).forEach((l) => leadById.set(l.id, l as Lead));
  }

  // Agent list for the filter (admins see all; officers only themselves).
  const { data: profilesRaw } = await supabase
    .from("profiles")
    .select("id, full_name, role")
    .in("role", ["officer", "coordinator", "super_admin"])
    .order("full_name")
    .limit(100);
  const agents = (profilesRaw ?? []) as { id: string; full_name: string; role: string }[];

  const tabHref = (t: string) => {
    const sp = new URLSearchParams();
    sp.set("tab", t);
    sp.set("from", from);
    sp.set("to", to);
    if (agent) sp.set("agent", agent);
    return `/reports?${sp.toString()}`;
  };

  return (
    <div className="space-y-4">
      <PageTitle title="Reports" subtitle="Deals closed by agents in the selected period." />

      <Card>
        <div className="flex flex-wrap gap-2">
          <Link
            href={tabHref("agent")}
            className={`text-sm font-semibold rounded-full px-3 py-1.5 ${tab === "agent" ? "bg-blue-600 text-white" : "bg-slate-100"}`}
          >
            Agent report
          </Link>
          <Link
            href={tabHref("deal")}
            className={`text-sm font-semibold rounded-full px-3 py-1.5 ${tab === "deal" ? "bg-blue-600 text-white" : "bg-slate-100"}`}
          >
            Deal Report
          </Link>
        </div>
        <form method="get" className="mt-3 flex flex-wrap gap-2 items-end">
          <input type="hidden" name="tab" value={tab} />
          <div>
            <label className="block text-sm font-semibold mb-1" htmlFor="from">Duration — From</label>
            <input id="from" name="from" type="date" defaultValue={from} className="rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm" />
          </div>
          <div>
            <label className="block text-sm font-semibold mb-1" htmlFor="to">To</label>
            <input id="to" name="to" type="date" defaultValue={to} className="rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm" />
          </div>
          <div>
            <label className="block text-sm font-semibold mb-1" htmlFor="agent">Agent</label>
            <select id="agent" name="agent" defaultValue={effectiveAgent} className="rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm">
              {isAdmin && <option value="">All</option>}
              {agents
                .filter((a) => isAdmin || a.full_name === myName)
                .map((a) => (
                  <option key={a.id} value={a.full_name}>{a.full_name}</option>
                ))}
            </select>
          </div>
          <button type="submit" className={btnBlue}>Show</button>
        </form>
        <p className="text-xs text-slate-500 mt-3">
          This report shows the total deals closed by the agent in the selected period. Note: The date filter is based on the
          deal close date.
        </p>
      </Card>

      <Card>
        <h2 className="font-bold mb-1">
          {tab === "agent" ? "Agent report" : "Deal Report"} — {fmtDate(from)} to {fmtDate(to)}
          {effectiveAgent ? ` • ${effectiveAgent}` : ""}
        </h2>
        <p className="text-xs text-slate-500 mb-3">{admissions.length} {admissions.length === 1 ? "deal" : "deals"} closed</p>
        {admissions.length === 0 ? (
          <EmptyState text="No deals found for the selected period." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-500 border-b">
                  <th className="py-2 pr-2 font-semibold">Lead Name</th>
                  <th className="py-2 pr-2 font-semibold">Email</th>
                  <th className="py-2 pr-2 font-semibold">Mobile</th>
                  <th className="py-2 pr-2 font-semibold">Source</th>
                  <th className="py-2 pr-2 font-semibold">Created</th>
                  {tab === "deal" && <th className="py-2 pr-2 font-semibold">Fee</th>}
                  <th className="py-2 font-semibold">Agent</th>
                </tr>
              </thead>
              <tbody>
                {admissions.map((a) => {
                  const lead = a.lead_id ? leadById.get(a.lead_id) : undefined;
                  return (
                    <tr key={a.id} className="border-b last:border-0">
                      <td className="py-2.5 pr-2 font-semibold">
                        {a.lead_id ? <Link href={`/leads/${a.lead_id}`} className="hover:text-blue-600">{a.student_name}</Link> : a.student_name}
                        <span className="block text-xs text-slate-500 font-normal">
                          {/* Individual report: full program name, not the short code. */}
                          {a.program ? programLabel(a.program, "full") : "—"}
                          {a.su_id ? ` • ${a.su_id}` : ""}
                        </span>
                      </td>
                      <td className="py-2.5 pr-2">{lead?.email || "—"}</td>
                      <td className="py-2.5 pr-2 whitespace-nowrap">{lead?.mobile || "—"}</td>
                      <td className="py-2.5 pr-2">
                        {lead ? <Badge tone="slate">{SOURCE_LABELS[lead.source] ?? lead.source}</Badge> : "—"}
                      </td>
                      <td className="py-2.5 pr-2 whitespace-nowrap">{fmtDate(a.admitted_on)}</td>
                      {tab === "deal" && <td className="py-2.5 pr-2 whitespace-nowrap">{fmtBDT(a.fee)}</td>}
                      <td className="py-2.5">{a.followup_by || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {!isAdmin && (
        <p className="text-xs text-slate-500">Showing only deals you closed.</p>
      )}
    </div>
  );
}
