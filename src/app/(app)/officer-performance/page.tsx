import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canSeeAllLeads } from "@/lib/auth";
import { PageTitle, Card, StatCard, EmptyState, Badge, btnGhost, inputCls, labelCls } from "@/components/ui";

export const dynamic = "force-dynamic";

/* ------------------------------------------------------------------ */
/* Officer Performance — DataBrandix spec section 8. English only.     */
/*                                                                     */
/* Call-outcome classification (schema gap — see report): lead_notes   */
/* stores a free-text `outcome`. Following desk_stats(),               */
/*   Received    = outcome exactly "connected"                         */
/*   Unreachable = outcome contains "unreachable" (case-insensitive)  */
/*   CNR         = all other call notes (call not received)           */
/* Base/campus: profiles has NO campus field. Base is the officer's    */
/* most common campus across the leads they own in the selected month; */
/* "—" when they own no leads with a campus that month.                */
/* ------------------------------------------------------------------ */

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function monthLabel(y: number, m: number): string {
  return `${MONTH_NAMES[m]} ${y}`;
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function fmtNum(n: number): string {
  return n.toLocaleString("en-US");
}

function pct(n: number, d: number): string {
  if (d === 0) return "0.0%";
  return `${((n / d) * 100).toFixed(1)}%`;
}

function campusLabel(c: string | null): string {
  if (c === "mohakhali") return "Mohakhali";
  if (c === "panthapath") return "Panthapath";
  if (c === "uttara") return "Uttara";
  return "—";
}

interface OfficerAgg {
  id: string;
  name: string;
  base: string;
  leads: number;
  calls: number;
  received: number;
  unreachable: number;
  cnr: number;
  hot: number;
  visitsScheduled: number;
  visitsCompleted: number;
  admissions: number;
  maxCallAttempt: number;
}

export default async function OfficerPerformancePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const session = await requireUser();
  const supabase = await createServerSupabase();
  const params = await searchParams;

  const now = new Date();
  const monthParam = /^\d{4}-\d{2}$/.test(params.month ?? "")
    ? params.month!
    : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const [y, m] = monthParam.split("-").map(Number);
  const start = new Date(y, m - 1, 1);
  const end = new Date(y, m, 1);
  const startStr = isoDate(start);
  const endStr = isoDate(end);
  const startIso = start.toISOString();
  const endIso = end.toISOString();

  const isAdmin = canSeeAllLeads(session);

  if (!isAdmin) {
    return (
      <div className="space-y-4">
        <PageTitle title="Officer Performance" subtitle={monthLabel(y, m - 1)} />
        <Card>
          <h2 className="font-bold mb-2">Not authorised</h2>
          <p className="text-sm text-slate-600">
            Officer Performance is available to Super Admin and Coordinator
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

  // Month options: current month + previous 11 months.
  const monthOptions: string[] = [];
  for (let i = 0; i < 12; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    monthOptions.push(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
    );
  }

  const { data: officers } = await supabase
    .from("profiles")
    .select("id, full_name")
    .in("role", ["officer", "coordinator", "super_admin"])
    .order("full_name");
  const officerList = officers ?? [];
  const nameById = new Map(officerList.map((o) => [o.id, o.full_name]));

  // Leads created in the month (owner, campus, temperature).
  const { data: leads } = await supabase
    .from("leads")
    .select("id, owner_id, campus, temperature")
    .gte("created_at", startIso)
    .lt("created_at", endIso)
    .limit(20000);

  // Call notes in the month.
  const { data: notes } = await supabase
    .from("lead_notes")
    .select("id, lead_id, author_id, outcome")
    .eq("kind", "call")
    .gte("created_at", startIso)
    .lt("created_at", endIso)
    .limit(50000);

  // Visits scheduled in the month.
  const { data: visits } = await supabase
    .from("visits")
    .select("id, assigned_officer_id, status")
    .gte("scheduled_for", startIso)
    .lt("scheduled_for", endIso)
    .limit(20000);

  // Admissions in the month (officer stored as a name).
  const { data: admissions } = await supabase
    .from("admissions")
    .select("id, followup_by")
    .gte("admitted_on", startStr)
    .lt("admitted_on", endStr)
    .limit(20000);

  const agg = new Map<string, OfficerAgg>();
  const init = (id: string): OfficerAgg => ({
    id,
    name: nameById.get(id) ?? "Unknown",
    base: "—",
    leads: 0,
    calls: 0,
    received: 0,
    unreachable: 0,
    cnr: 0,
    hot: 0,
    visitsScheduled: 0,
    visitsCompleted: 0,
    admissions: 0,
    maxCallAttempt: 0,
  });
  officerList.forEach((o) => agg.set(o.id, init(o.id)));

  // Base campus: most common campus among the officer's leads this month.
  const campusCounts = new Map<string, Map<string, number>>();
  (leads ?? []).forEach((l) => {
    if (!l.owner_id || !agg.has(l.owner_id)) return;
    const a = agg.get(l.owner_id)!;
    a.leads += 1;
    if (l.temperature === "hot") a.hot += 1;
    if (l.campus) {
      const m2 = campusCounts.get(l.owner_id) ?? new Map<string, number>();
      m2.set(l.campus, (m2.get(l.campus) ?? 0) + 1);
      campusCounts.set(l.owner_id, m2);
    }
  });
  campusCounts.forEach((m2, oid) => {
    const top = [...m2.entries()].sort((a, b) => b[1] - a[1])[0];
    if (top) agg.get(oid)!.base = campusLabel(top[0]);
  });

  // Calls per officer + max call attempts per lead.
  const callsPerLead = new Map<string, Map<string, number>>();
  (notes ?? []).forEach((n) => {
    if (!n.author_id || !agg.has(n.author_id)) return;
    const a = agg.get(n.author_id)!;
    a.calls += 1;
    const outcome = (n.outcome ?? "").trim().toLowerCase();
    if (outcome === "connected") a.received += 1;
    else if (outcome.includes("unreachable")) a.unreachable += 1;
    else a.cnr += 1;
    if (n.lead_id) {
      const perLead = callsPerLead.get(n.author_id) ?? new Map<string, number>();
      perLead.set(n.lead_id, (perLead.get(n.lead_id) ?? 0) + 1);
      callsPerLead.set(n.author_id, perLead);
    }
  });
  callsPerLead.forEach((perLead, oid) => {
    agg.get(oid)!.maxCallAttempt = Math.max(0, ...perLead.values());
  });

  (visits ?? []).forEach((v) => {
    if (!v.assigned_officer_id || !agg.has(v.assigned_officer_id)) return;
    const a = agg.get(v.assigned_officer_id)!;
    a.visitsScheduled += 1;
    if (v.status === "visited") a.visitsCompleted += 1;
  });

  // Admissions are keyed by officer name, not id.
  const idByName = new Map(officerList.map((o) => [o.full_name, o.id]));
  (admissions ?? []).forEach((ad) => {
    const oid = idByName.get(ad.followup_by);
    if (oid && agg.has(oid)) agg.get(oid)!.admissions += 1;
  });

  const rows = [...agg.values()].sort((a, b) => b.admissions - a.admissions);
  const totals = rows.reduce(
    (t, r) => ({
      leads: t.leads + r.leads,
      calls: t.calls + r.calls,
      received: t.received + r.received,
      unreachable: t.unreachable + r.unreachable,
      cnr: t.cnr + r.cnr,
      hot: t.hot + r.hot,
      visitsScheduled: t.visitsScheduled + r.visitsScheduled,
      visitsCompleted: t.visitsCompleted + r.visitsCompleted,
      admissions: t.admissions + r.admissions,
    }),
    {
      leads: 0, calls: 0, received: 0, unreachable: 0, cnr: 0, hot: 0,
      visitsScheduled: 0, visitsCompleted: 0, admissions: 0,
    }
  );
  const conversion = pct(totals.admissions, totals.leads);

  return (
    <div className="space-y-4">
      <PageTitle
        title="Officer Performance"
        subtitle={monthLabel(y, m - 1)}
        action={
          <Link href="/reports" className={btnGhost}>
            Export
          </Link>
        }
      />

      {/* Filters */}
      <Card>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="month" className={labelCls}>
              Select Month
            </label>
            <select
              id="month"
              name="month"
              defaultValue={monthParam}
              className={inputCls}
            >
              {monthOptions.map((opt) => {
                const [oy, om] = opt.split("-").map(Number);
                return (
                  <option key={opt} value={opt}>
                    {monthLabel(oy, om - 1)}
                  </option>
                );
              })}
            </select>
          </div>
          <button type="submit" className={btnGhost}>
            Apply
          </button>
          <span className="text-xs text-slate-500">
            Export downloads the full report from the Reports page.
          </span>
        </form>
      </Card>

      {/* Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Officers" value={String(rows.length)} />
        <StatCard label="Total Leads" value={fmtNum(totals.leads)} />
        <StatCard
          label="Total Calls"
          value={fmtNum(totals.calls)}
          sub={`${fmtNum(totals.received)} received · ${fmtNum(totals.cnr)} CNR · ${fmtNum(totals.unreachable)} unreachable`}
        />
        <StatCard label="Hot" value={fmtNum(totals.hot)} tone="amber" />
        <StatCard label="Visits Scheduled" value={fmtNum(totals.visitsScheduled)} />
        <StatCard label="Visits Completed" value={fmtNum(totals.visitsCompleted)} />
        <StatCard label="Admissions" value={fmtNum(totals.admissions)} tone="green" />
        <StatCard label="Conversion" value={conversion} tone="green" />
      </div>

      <Card>
        <h2 className="font-bold mb-2">
          Officer Performance — {monthLabel(y, m - 1)}
        </h2>
        <p className="text-xs text-slate-500 mb-3">
          Received = call outcome &ldquo;connected&rdquo;; Unreachable = outcome
          contains &ldquo;unreachable&rdquo;; CNR = all other call outcomes.
          Base is the officer&rsquo;s most common lead campus this month
          (profiles store no campus).
        </p>
        {rows.length === 0 ? (
          <EmptyState text="No officers found." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[1100px]">
              <thead>
                <tr className="text-left text-slate-500 border-b">
                  <th className="py-2 pr-2">Officer</th>
                  <th className="py-2 pr-2">Base</th>
                  <th className="py-2 pr-2 text-right">Total Leads</th>
                  <th className="py-2 pr-2 text-right">Total Calls</th>
                  <th className="py-2 pr-2 text-right">Received</th>
                  <th className="py-2 pr-2 text-right">Unreachable</th>
                  <th className="py-2 pr-2 text-right">CNR</th>
                  <th className="py-2 pr-2 text-right">Hot Calls</th>
                  <th className="py-2 pr-2 text-right">Visits Scheduled</th>
                  <th className="py-2 pr-2 text-right">Visits Completed</th>
                  <th className="py-2 pr-2 text-right">Admissions</th>
                  <th className="py-2 pr-2 text-right">Max Call Attempt</th>
                  <th className="py-2 text-right">Admission Reporting Conversion Rate</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b last:border-0">
                    <td className="py-2 pr-2 font-semibold">{r.name}</td>
                    <td className="py-2 pr-2">{r.base}</td>
                    <td className="py-2 pr-2 text-right">{fmtNum(r.leads)}</td>
                    <td className="py-2 pr-2 text-right">{fmtNum(r.calls)}</td>
                    <td className="py-2 pr-2 text-right">{fmtNum(r.received)}</td>
                    <td className="py-2 pr-2 text-right">{fmtNum(r.unreachable)}</td>
                    <td className="py-2 pr-2 text-right">{fmtNum(r.cnr)}</td>
                    <td className="py-2 pr-2 text-right">{fmtNum(r.hot)}</td>
                    <td className="py-2 pr-2 text-right">{fmtNum(r.visitsScheduled)}</td>
                    <td className="py-2 pr-2 text-right">{fmtNum(r.visitsCompleted)}</td>
                    <td className="py-2 pr-2 text-right font-bold">{fmtNum(r.admissions)}</td>
                    <td className="py-2 pr-2 text-right">{r.maxCallAttempt}</td>
                    <td className="py-2 text-right">
                      <Badge tone={r.leads > 0 && r.admissions / r.leads >= 0.1 ? "green" : "slate"}>
                        {pct(r.admissions, r.leads)}
                      </Badge>
                    </td>
                  </tr>
                ))}
                <tr className="font-bold bg-slate-50">
                  <td className="py-2 pr-2">Total</td>
                  <td className="py-2 pr-2">—</td>
                  <td className="py-2 pr-2 text-right">{fmtNum(totals.leads)}</td>
                  <td className="py-2 pr-2 text-right">{fmtNum(totals.calls)}</td>
                  <td className="py-2 pr-2 text-right">{fmtNum(totals.received)}</td>
                  <td className="py-2 pr-2 text-right">{fmtNum(totals.unreachable)}</td>
                  <td className="py-2 pr-2 text-right">{fmtNum(totals.cnr)}</td>
                  <td className="py-2 pr-2 text-right">{fmtNum(totals.hot)}</td>
                  <td className="py-2 pr-2 text-right">{fmtNum(totals.visitsScheduled)}</td>
                  <td className="py-2 pr-2 text-right">{fmtNum(totals.visitsCompleted)}</td>
                  <td className="py-2 pr-2 text-right">{fmtNum(totals.admissions)}</td>
                  <td className="py-2 pr-2 text-right">—</td>
                  <td className="py-2 text-right">{conversion}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
