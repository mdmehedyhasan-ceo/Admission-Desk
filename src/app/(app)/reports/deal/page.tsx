import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import {
  PageHeader,
  Card,
  DataTableShell,
  EmptyState,
  Pill,
  StatCard,
  inputCls,
  btnPrimary,
  btnGhost,
} from "@/components/ui";
import { formatDate, formatMoney } from "@/lib/format";
import {
  DEAL_STAGE_TONES,
  type DealRow,
} from "../../deals/deal-lib";

export const dynamic = "force-dynamic";

const DEAL_COLUMNS =
  "id, name, lead_id, lead_name, contact_name, email, mobile, value, close_date, next_followup_at, agent_id, agent_name, watcher_id, watcher_name, stage, pipeline, category, product, created_at";

interface AgentTotal {
  agent: string;
  deals: number;
  totalValue: number;
  won: number;
  wonValue: number;
  lost: number;
}

/**
 * Deal Report (DataBrandix /account/admission-deal-report).
 * Tabs: "Agent report" (totals by agent) / "Deal Report" (deal rows).
 * Note from DataBrandix: "This report shows the total deals closed by
 * the agent in the selected period. Note: The date filter is based on
 * the deal close date." Lead Source comes from the linked lead.
 * Reads the `deals` table (migration 20261226-fullaccess-deals.sql,
 * proposal-only) — honest empty state until it runs.
 */
export default async function DealReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const tab = params.tab === "deal" ? "deal" : "agent";
  const from = params.from ?? "";
  const to = params.to ?? "";
  const agent = params.agent ?? "";
  const supabase = await createServerSupabase();

  let query = supabase
    .from("deals")
    .select(DEAL_COLUMNS)
    .order("close_date", { ascending: false, nullsFirst: false })
    .limit(500);
  if (from) query = query.gte("close_date", from);
  if (to) query = query.lte("close_date", to);
  if (agent) query = query.eq("agent_id", agent);

  const { data, error } = await query;
  const tableMissing = Boolean(error);
  const deals = (data ?? []) as DealRow[];

  // Lead sources for the detail rows.
  const leadIds = [...new Set(deals.map((d) => d.lead_id).filter(Boolean))] as string[];
  const sourceByLead = new Map<string, string>();
  if (leadIds.length > 0) {
    const { data: leadsData } = await supabase
      .from("leads")
      .select("id, source")
      .in("id", leadIds);
    for (const l of (leadsData ?? []) as { id: string; source: string }[]) {
      sourceByLead.set(l.id, l.source);
    }
  }

  const { data: officersData } = await supabase
    .from("profiles_public")
    .select("id, full_name")
    .eq("approved", true)
    .order("full_name", { ascending: true })
    .limit(200);
  const officers = (officersData ?? []) as { id: string; full_name: string }[];

  const totalValue = deals.reduce((sum, d) => sum + Number(d.value || 0), 0);
  const wonDeals = deals.filter((d) => d.stage === "Win");
  const wonValue = wonDeals.reduce((sum, d) => sum + Number(d.value || 0), 0);
  const lostDeals = deals.filter((d) => d.stage === "Lost");

  const agentTotals = new Map<string, AgentTotal>();
  for (const d of deals) {
    const key = d.agent_name || "Unassigned";
    const row = agentTotals.get(key) ?? {
      agent: key,
      deals: 0,
      totalValue: 0,
      won: 0,
      wonValue: 0,
      lost: 0,
    };
    row.deals += 1;
    row.totalValue += Number(d.value || 0);
    if (d.stage === "Win") {
      row.won += 1;
      row.wonValue += Number(d.value || 0);
    }
    if (d.stage === "Lost") row.lost += 1;
    agentTotals.set(key, row);
  }
  const agentRows = [...agentTotals.values()].sort(
    (a, b) => b.totalValue - a.totalValue,
  );

  const filterHref = (nextTab: string) => {
    const qs = new URLSearchParams();
    qs.set("tab", nextTab);
    if (from) qs.set("from", from);
    if (to) qs.set("to", to);
    if (agent) qs.set("agent", agent);
    return `/reports/deal?${qs.toString()}`;
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Deal Report"
        breadcrumb="Reports • Deal Report"
        actions={
          <div className="flex gap-2">
            <Link
              href={filterHref("agent")}
              className={tab === "agent" ? btnPrimary : btnGhost}
            >
              Agent Report
            </Link>
            <Link
              href={filterHref("deal")}
              className={tab === "deal" ? btnPrimary : btnGhost}
            >
              Deal Report
            </Link>
          </div>
        }
      />

      {tableMissing && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          The deals table has not been set up yet. Ask the coordinator to run
          supabase/migrations/20261226-fullaccess-deals.sql — until then this
          report has no data.
        </div>
      )}

      <Card>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="tab" value={tab} />
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Duration (Close Date)
            <span className="flex items-center gap-1">
              <input type="date" name="from" defaultValue={from} className={inputCls} />
              <span className="text-slate-400">to</span>
              <input type="date" name="to" defaultValue={to} className={inputCls} />
            </span>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Agent
            <select name="agent" className={inputCls} defaultValue={agent}>
              <option value="">All Agents</option>
              {officers.map((o) => (
                <option key={o.id} value={o.id}>{o.full_name}</option>
              ))}
            </select>
          </label>
          <button type="submit" className={btnPrimary}>
            Filter
          </button>
          <Link href="/reports/deal" className={btnGhost}>
            Clear
          </Link>
        </form>
        <p className="mt-2 text-xs text-slate-400">
          This report shows the total deals closed by the agent in the selected
          period. Note: The date filter is based on the deal close date.
        </p>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Deals in Period" value={String(deals.length)} />
        <StatCard label="Total Deal Value" value={formatMoney(totalValue)} />
        <StatCard
          label="Won Deals"
          value={`${wonDeals.length} • ${formatMoney(wonValue)}`}
        />
        <StatCard label="Lost Deals" value={String(lostDeals.length)} />
      </div>

      {tab === "agent" && (
        <DataTableShell>
          <table className="w-full min-w-[700px] text-left text-[13px]">
            <thead>
              <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-3 font-semibold">Agent</th>
                <th className="px-3 py-3 font-semibold">Deals Closed</th>
                <th className="px-3 py-3 font-semibold">Total Value</th>
                <th className="px-3 py-3 font-semibold">Won</th>
                <th className="px-3 py-3 font-semibold">Won Value</th>
                <th className="px-3 py-3 font-semibold">Lost</th>
              </tr>
            </thead>
            <tbody>
              {agentRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-3">
                    <EmptyState text="No deals found for the selected period" />
                  </td>
                </tr>
              ) : (
                agentRows.map((r) => (
                  <tr key={r.agent} className="border-t border-slate-100">
                    <td className="px-3 py-3 font-semibold text-slate-900">{r.agent}</td>
                    <td className="px-3 py-3">{r.deals}</td>
                    <td className="px-3 py-3 font-semibold">{formatMoney(r.totalValue)}</td>
                    <td className="px-3 py-3">{r.won}</td>
                    <td className="px-3 py-3">{formatMoney(r.wonValue)}</td>
                    <td className="px-3 py-3">{r.lost}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </DataTableShell>
      )}

      <DataTableShell>
        <table className="w-full min-w-[900px] text-left text-[13px]">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">Lead Name</th>
              <th className="px-3 py-3 font-semibold">Email</th>
              <th className="px-3 py-3 font-semibold">Mobile</th>
              <th className="px-3 py-3 font-semibold">Source</th>
              <th className="px-3 py-3 font-semibold">Deal</th>
              <th className="px-3 py-3 font-semibold">Value</th>
              <th className="px-3 py-3 font-semibold">Stage</th>
              <th className="px-3 py-3 font-semibold">Close Date</th>
              <th className="px-3 py-3 font-semibold">Created</th>
            </tr>
          </thead>
          <tbody>
            {deals.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-3 py-3">
                  <EmptyState text="No deals found for the selected period" />
                </td>
              </tr>
            ) : (
              deals.map((d) => (
                <tr key={d.id} className="border-t border-slate-100">
                  <td className="px-3 py-3 font-semibold text-slate-900">
                    {d.lead_name || "—"}
                  </td>
                  <td className="px-3 py-3">{d.email || "—"}</td>
                  <td className="px-3 py-3">{d.mobile || "—"}</td>
                  <td className="px-3 py-3">
                    {d.lead_id ? (sourceByLead.get(d.lead_id) ?? "—") : "—"}
                  </td>
                  <td className="px-3 py-3">{d.name}</td>
                  <td className="px-3 py-3 font-semibold">
                    {formatMoney(Number(d.value || 0))}
                  </td>
                  <td className="px-3 py-3">
                    <Pill tone={DEAL_STAGE_TONES[d.stage] ?? "slate"}>{d.stage}</Pill>
                  </td>
                  <td className="px-3 py-3">
                    {d.close_date ? formatDate(d.close_date) : "—"}
                  </td>
                  <td className="px-3 py-3">{formatDate(d.created_at)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </DataTableShell>

      <p className="text-sm text-slate-500">
        Showing {deals.length} {deals.length === 1 ? "deal" : "deals"} in the
        selected period.
      </p>
    </div>
  );
}
