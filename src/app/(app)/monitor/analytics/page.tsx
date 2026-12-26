import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, StatCard, EmptyState, Pill, DataTableShell, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { avgScore, formatMinutes, scoreTone, type MonitorSnapshot } from "../monitor-lib";

export const dynamic = "force-dynamic";

/**
 * Monitor Analytics — from manual monitor_snapshots (scores, departments,
 * compliance) and existing timelogs (project time). No monitoring agent is
 * installed, so snapshots are manual and the page is empty until they exist.
 */
export default async function MonitorAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const tab = params.tab === "departments" ? "departments" : params.tab === "compliance" ? "compliance" : params.tab === "project" ? "project" : "scores";
  const from = params.from ?? "";
  const to = params.to ?? "";
  const supabase = await createServerSupabase();

  let snapQuery = supabase
    .from("monitor_snapshots")
    .select("*")
    .order("snapshot_date", { ascending: false })
    .order("employee_name", { ascending: true })
    .limit(1000);
  if (from) snapQuery = snapQuery.gte("snapshot_date", from);
  if (to) snapQuery = snapQuery.lte("snapshot_date", to);
  const { data: snapData, error: snapError } = await snapQuery;
  const snapshots = (snapData ?? []) as MonitorSnapshot[];

  // Per-employee average over the selected range (ranking).
  const byEmployee = new Map<string, MonitorSnapshot[]>();
  for (const s of snapshots) {
    const rows = byEmployee.get(s.employee_name) ?? [];
    rows.push(s);
    byEmployee.set(s.employee_name, rows);
  }
  const ranking = [...byEmployee.entries()]
    .map(([name, rows]) => ({
      name,
      department: rows[0].department,
      days: rows.length,
      avg: avgScore(rows),
      active: rows.reduce((s, r) => s + Number(r.active_minutes ?? 0), 0),
      online: rows.filter((r) => r.status === "online").length,
    }))
    .sort((a, b) => b.avg - a.avg);

  const deptMap = new Map<string, MonitorSnapshot[]>();
  for (const s of snapshots) {
    const rows = deptMap.get(s.department) ?? [];
    rows.push(s);
    deptMap.set(s.department, rows);
  }
  const departments = [...deptMap.entries()].map(([name, rows]) => ({
    name,
    employees: new Set(rows.map((r) => r.employee_name)).size,
    online: rows.filter((r) => r.status === "online").length,
    avg: avgScore(rows),
    active: rows.reduce((s, r) => s + Number(r.active_minutes ?? 0), 0),
  }));

  const compliant = ranking.filter((r) => r.avg >= 70).length;
  const onlineNow = snapshots.filter((s) => s.status === "online").length;
  const totalActive = snapshots.reduce((s, r) => s + Number(r.active_minutes ?? 0), 0);

  // Project Time tab — real logged time from the existing timelogs table.
  let projectRows: { project: string; hours: number; entries: number }[] = [];
  if (tab === "project") {
    let logQuery = supabase
      .from("timelogs")
      .select("project_name, hours")
      .order("start_at", { ascending: false })
      .limit(1000);
    if (from) logQuery = logQuery.gte("start_at", `${from}T00:00:00`);
    if (to) logQuery = logQuery.lte("start_at", `${to}T23:59:59`);
    const { data: logData } = await logQuery;
    const byProject = new Map<string, { hours: number; entries: number }>();
    for (const row of (logData ?? []) as { project_name: string; hours: number | null }[]) {
      const p = byProject.get(row.project_name || "—") ?? { hours: 0, entries: 0 };
      p.hours += Number(row.hours ?? 0);
      p.entries += 1;
      byProject.set(row.project_name || "—", p);
    }
    projectRows = [...byProject.entries()]
      .map(([project, v]) => ({ project, hours: v.hours, entries: v.entries }))
      .sort((a, b) => b.hours - a.hours);
  }

  const tabHref = (t: string) => {
    const sp = new URLSearchParams();
    if (from) sp.set("from", from);
    if (to) sp.set("to", to);
    sp.set("tab", t);
    return `/monitor/analytics?${sp.toString()}`;
  };
  const exportHref = `/monitor/export?type=analytics${from ? `&from=${from}` : ""}${to ? `&to=${to}` : ""}`;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Analytics"
        breadcrumb="Monitor Center • Analytics"
        actions={
          <Link href={exportHref} className={btnPrimary}>
            Export CSV
          </Link>
        }
      />

      <Card>
        <p className="text-sm text-slate-600">
          Scores come from manual monitor snapshots — no monitoring agent is installed, so there is no live
          activity until a Super Admin records snapshots. Project Time comes from real time logs.
        </p>
        {snapError && (
          <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3">
            The monitor tables are not set up yet — migration 20261226-fullaccess-monitor-reports.sql is
            proposal-only and has not been run.
          </p>
        )}
      </Card>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="Employees" value={`${ranking.length} of ${ranking.length}`} tone="slate" />
        <StatCard label="Online Now" value={String(onlineNow)} tone="blue" />
        <StatCard
          label="Team Average Productivity"
          value={`${ranking.length > 0 ? avgScore(snapshots).toFixed(0) : 0}%`}
          tone="amber"
        />
        <StatCard label="Active Time" value={formatMinutes(totalActive)} tone="green" />
      </div>

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end mb-4">
          <div>
            <label className={labelCls} htmlFor="from">From</label>
            <input id="from" name="from" type="date" defaultValue={from} className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="to">To</label>
            <input id="to" name="to" type="date" defaultValue={to} className={inputCls} />
          </div>
          <input type="hidden" name="tab" value={tab} />
          <button type="submit" className={btnPrimary}>Filter</button>
        </form>

        <div className="flex flex-wrap gap-2">
          {(
            [
              ["scores", "Scores & Ranking"],
              ["departments", "Departments"],
              ["compliance", "Compliance"],
              ["project", "Project Time"],
            ] as const
          ).map(([t, label]) => (
            <Link
              key={t}
              href={tabHref(t)}
              className={`text-sm font-semibold rounded-full px-3 py-1.5 ${tab === t ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700"}`}
            >
              {label}
            </Link>
          ))}
        </div>

        <div className="mt-4">
          {tab === "scores" &&
            (ranking.length === 0 ? (
              <EmptyState text="No analytics data yet." />
            ) : (
              <DataTableShell>
                <table className="w-full text-left text-[13px]">
                  <thead>
                    <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <th className="px-3 py-3 font-semibold">#</th>
                      <th className="px-3 py-3 font-semibold">Employee</th>
                      <th className="px-3 py-3 font-semibold">Department</th>
                      <th className="px-3 py-3 font-semibold">Days</th>
                      <th className="px-3 py-3 font-semibold">Avg Productivity</th>
                      <th className="px-3 py-3 font-semibold">Active Time</th>
                      <th className="px-3 py-3 font-semibold">Online Days</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ranking.map((r, i) => (
                      <tr key={r.name} className="border-t border-slate-100">
                        <td className="px-3 py-3">{i + 1}</td>
                        <td className="px-3 py-3 font-semibold">{r.name}</td>
                        <td className="px-3 py-3">{r.department}</td>
                        <td className="px-3 py-3">{r.days}</td>
                        <td className="px-3 py-3">
                          <Pill tone={scoreTone(r.avg)}>{r.avg.toFixed(1)}%</Pill>
                        </td>
                        <td className="px-3 py-3">{formatMinutes(r.active)}</td>
                        <td className="px-3 py-3">{r.online}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </DataTableShell>
            ))}

          {tab === "departments" &&
            (departments.length === 0 ? (
              <EmptyState text="No analytics data yet." />
            ) : (
              <DataTableShell>
                <table className="w-full text-left text-[13px]">
                  <thead>
                    <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <th className="px-3 py-3 font-semibold">Department</th>
                      <th className="px-3 py-3 font-semibold">Employees</th>
                      <th className="px-3 py-3 font-semibold">Online</th>
                      <th className="px-3 py-3 font-semibold">Avg Productivity</th>
                      <th className="px-3 py-3 font-semibold">Active Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {departments.map((d) => (
                      <tr key={d.name} className="border-t border-slate-100">
                        <td className="px-3 py-3 font-semibold">{d.name}</td>
                        <td className="px-3 py-3">{d.employees}</td>
                        <td className="px-3 py-3">{d.online}</td>
                        <td className="px-3 py-3">
                          <Pill tone={scoreTone(d.avg)}>{d.avg.toFixed(1)}%</Pill>
                        </td>
                        <td className="px-3 py-3">{formatMinutes(d.active)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </DataTableShell>
            ))}

          {tab === "compliance" &&
            (ranking.length === 0 ? (
              <EmptyState text="No analytics data yet." />
            ) : (
              <div>
                <p className="text-sm text-slate-600 mb-3">
                  Compliant means an average productivity of 70% or higher over the selected period.{" "}
                  {compliant} of {ranking.length} employees are compliant.
                </p>
                <DataTableShell>
                  <table className="w-full text-left text-[13px]">
                    <thead>
                      <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                        <th className="px-3 py-3 font-semibold">Employee</th>
                        <th className="px-3 py-3 font-semibold">Avg Productivity</th>
                        <th className="px-3 py-3 font-semibold">Compliance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ranking.map((r) => (
                        <tr key={r.name} className="border-t border-slate-100">
                          <td className="px-3 py-3 font-semibold">{r.name}</td>
                          <td className="px-3 py-3">{r.avg.toFixed(1)}%</td>
                          <td className="px-3 py-3">
                            <Pill tone={r.avg >= 70 ? "green" : "red"}>
                              {r.avg >= 70 ? "Compliant" : "Below target"}
                            </Pill>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </DataTableShell>
              </div>
            ))}

          {tab === "project" &&
            (projectRows.length === 0 ? (
              <div>
                <EmptyState text="No project time logged for the selected period." />
                <p className="text-xs text-slate-500 mt-2 text-center">
                  Project Time reads the existing time logs — it is empty because no time has been logged, not
                  because monitoring is missing.
                </p>
              </div>
            ) : (
              <DataTableShell>
                <table className="w-full text-left text-[13px]">
                  <thead>
                    <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <th className="px-3 py-3 font-semibold">Project</th>
                      <th className="px-3 py-3 font-semibold">Time Logged</th>
                      <th className="px-3 py-3 font-semibold">Entries</th>
                    </tr>
                  </thead>
                  <tbody>
                    {projectRows.map((p) => (
                      <tr key={p.project} className="border-t border-slate-100">
                        <td className="px-3 py-3 font-semibold">{p.project}</td>
                        <td className="px-3 py-3">{p.hours.toFixed(1)}h</td>
                        <td className="px-3 py-3">{p.entries}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </DataTableShell>
            ))}
        </div>
        <p className="text-xs text-slate-500 mt-3">
          {snapshots.length} snapshot{snapshots.length === 1 ? "" : "s"} in the selected period
          {from || to ? ` (${from || "…"} to ${to || "…"})` : ""}.
        </p>
      </Card>
    </div>
  );
}
