import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { Card, Badge, EmptyState } from "@/components/ui";
import {
  parseDeskRange,
  parseDeskFilters,
  firstParam,
  deskHref,
  capitalize,
  fmtRate,
  type DeskProps,
} from "./deskShared";
import { programShortCode } from "@/lib/programs";

/**
 * §6 — Where admissions come from.
 *
 * Same range and same filters as the funnel (drange / dfrom / dto /
 * dsource / dprogram / dlevel / dstage / dcampus), same cohort: leads
 * created in the range, viewer-scoped, walk-in leads excluded.
 *
 * ROWS: one per group value. LEADS = cohort leads in the group.
 * ADMITTED = of those leads, the ones admitted by now (an admissions
 * row exists, or current stage is admitted). RATE = admitted / leads.
 * The bar width is the rate (0–100%). Tabs: Source (lead source),
 * Program (interested program), Campus (lead campus); blank program or
 * campus shows as "Not set".
 *
 * BADGES — awarded only where the data earns them:
 *   "Best rate"            the highest rate among rows with ≥1
 *                          admission (ties: most admissions, then most
 *                          leads). No badge when nobody was admitted.
 *   "Many leads, low rate" the row with the most leads, but only when
 *                          its rate is below the overall rate.
 */

type TabKey = "source" | "program" | "campus";

interface SourceLead {
  id: string;
  stage: string;
  source: string;
  program: string;
  program_level: string;
  campus: string | null;
  created_at: string;
  owner_id: string | null;
}

const TABS: { key: TabKey; label: string }[] = [
  { key: "source", label: "Source" },
  { key: "program", label: "Program" },
  { key: "campus", label: "Campus" },
];

export default async function DeskSources({ session, teamScope, sp, member }: DeskProps) {
  const range = parseDeskRange(sp);
  const filters = parseDeskFilters(sp);
  const tabRaw = firstParam(sp, "dsrctab");
  const tab: TabKey =
    tabRaw === "program" || tabRaw === "campus" ? tabRaw : "source";
  const supabase = await createServerSupabase();
  const officerName = member?.name ?? session.profile?.full_name ?? "";
  const memberScoped = !!member;

  const { data: leadsRaw } = await supabase
    .from("leads")
    .select("id, stage, source, program, program_level, campus, created_at, owner_id")
    .neq("source", "walk_in")
    .gte("created_at", range.startTs)
    .lte("created_at", range.endTs)
    .order("created_at")
    .limit(10000);
  let leads = (leadsRaw ?? []) as SourceLead[];
  if (memberScoped) leads = leads.filter((l) => l.owner_id === member.id);
  else if (!teamScope) leads = leads.filter((l) => l.owner_id === session.authId);
  leads = leads.filter(
    (l) =>
      (!filters.dsource || l.source === filters.dsource) &&
      (!filters.dprogram || l.program === filters.dprogram) &&
      (!filters.dlevel || l.program_level === filters.dlevel) &&
      (!filters.dstage || l.stage === filters.dstage) &&
      (!filters.dcampus || (l.campus ?? "") === filters.dcampus)
  );

  const leadIds = new Set(leads.map((l) => l.id));
  const { data: admissionsRaw } = await supabase
    .from("admissions")
    .select("id, lead_id, admitted_on, followup_by")
    .limit(5000);
  const admittedIds = new Set<string>();
  for (const a of admissionsRaw ?? []) {
    if (a.lead_id && leadIds.has(a.lead_id)) admittedIds.add(a.lead_id);
    else if (!a.lead_id && (memberScoped || !teamScope) && a.followup_by === officerName) {
      // Lead-less admission: cannot be attributed to a group, so it is
      // counted in the total only via the stage-admitted leads below.
    }
  }

  const groupKey = (l: SourceLead): string => {
    if (tab === "program") return programShortCode(l.program ?? "") || "Not set";
    if (tab === "campus") return l.campus ? capitalize(l.campus) : "Not set";
    return capitalize((l.source ?? "").replace("_", " ")) || "Not set";
  };

  const groups = new Map<string, { leads: number; admitted: number }>();
  for (const l of leads) {
    const key = groupKey(l);
    const g = groups.get(key) ?? { leads: 0, admitted: 0 };
    g.leads += 1;
    if (admittedIds.has(l.id) || l.stage === "admitted") g.admitted += 1;
    groups.set(key, g);
  }
  const rows = [...groups.entries()]
    .map(([key, g]) => ({ key, leads: g.leads, admitted: g.admitted, rate: fmtRate(g.admitted, g.leads) }))
    .sort((a, b) => b.leads - a.leads || b.admitted - a.admitted);

  const totalLeads = leads.length;
  const totalAdmitted = rows.reduce((s, r) => s + r.admitted, 0);
  const overallRate = fmtRate(totalAdmitted, totalLeads);

  // Best rate: highest rate with ≥1 admission (ties: most admitted, then most leads).
  let bestKey: string | null = null;
  for (const r of rows) {
    if (r.admitted < 1) continue;
    if (!bestKey) {
      bestKey = r.key;
      continue;
    }
    const cur = rows.find((x) => x.key === bestKey)!;
    if (
      r.rate > cur.rate ||
      (r.rate === cur.rate &&
        (r.admitted > cur.admitted ||
          (r.admitted === cur.admitted && r.leads > cur.leads)))
    ) {
      bestKey = r.key;
    }
  }
  // Many leads, low rate: the most-leads row, only if below overall rate.
  const mostLeads = rows.length > 0 ? Math.max(...rows.map((r) => r.leads)) : 0;
  const lowRateKey =
    rows.find((r) => r.leads === mostLeads && r.rate < overallRate)?.key ?? null;

  const groupLabel = tab === "source" ? "Source" : tab === "program" ? "Program" : "Campus";

  return (
    <Card>
      <h2 className="text-lg font-bold text-slate-900">Where admissions come from</h2>
      <p className="text-sm text-slate-500 mt-0.5">
        {range.label} · {range.dayLabel} · same leads as the funnel above
        (walk-ins excluded).
      </p>

      <div className="flex gap-1 mt-3">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={deskHref(sp, { dsrctab: t.key })}
            className={
              tab === t.key
                ? "px-3 py-1.5 rounded-full text-sm font-semibold bg-blue-600 text-white"
                : "px-3 py-1.5 rounded-full text-sm font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200"
            }
          >
            {t.label}
          </Link>
        ))}
      </div>

      {rows.length === 0 ? (
        <EmptyState text="No leads in this range to group." />
      ) : (
        <table className="w-full text-sm mt-3">
          <thead>
            <tr className="text-left text-slate-500 border-b">
              <th className="py-2 font-semibold">{groupLabel}</th>
              <th className="py-2 font-semibold text-right">Leads</th>
              <th className="py-2 font-semibold text-right">Admitted</th>
              <th className="py-2 font-semibold text-right">Rate</th>
              <th className="py-2 font-semibold" aria-label="Rate bar" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-b last:border-0 align-middle">
                <td className="py-2 font-semibold text-slate-900">
                  {r.key}{" "}
                  {r.key === bestKey && <Badge tone="green">Best rate</Badge>}{" "}
                  {r.key === lowRateKey && (
                    <Badge tone="amber">Many leads, low rate</Badge>
                  )}
                </td>
                <td className="py-2 text-right">{r.leads}</td>
                <td className="py-2 text-right">{r.admitted}</td>
                <td className="py-2 text-right">{r.rate.toFixed(1)}%</td>
                <td className="py-2 pl-3 w-40">
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-2 rounded-full bg-blue-600"
                      style={{ width: `${Math.min(r.rate, 100)}%` }}
                    />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-bold text-slate-900">
              <td className="py-2">Total</td>
              <td className="py-2 text-right">{totalLeads}</td>
              <td className="py-2 text-right">{totalAdmitted}</td>
              <td className="py-2 text-right">{overallRate.toFixed(1)}%</td>
              <td />
            </tr>
          </tfoot>
        </table>
      )}
      <p className="text-xs text-slate-500 mt-2">
        Admitted means the lead has an admissions row or is currently at the
        Admitted stage. A lead-less admission row cannot be put in a group
        and is not counted here.
      </p>
    </Card>
  );
}
