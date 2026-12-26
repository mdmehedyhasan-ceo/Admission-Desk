import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, EmptyState, Pill, DataTableShell, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { avgScore, formatMinutes, type MonitorScreenshot, type MonitorSnapshot } from "../monitor-lib";

export const dynamic = "force-dynamic";

/**
 * Monitor Reports — weekly report from manual monitor_snapshots and
 * monitor_screenshots. Tabs: Productivity Summary, App Usage, Website usage,
 * Idle Analysis, Screenshots Summary. Export CSV downloads live data;
 * PDF export is not built (no PDF generator in this CRM).
 */
export default async function MonitorReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const week = params.week ?? "2026-12-21";
  const tab = params.tab === "app" ? "app" : params.tab === "website" ? "website" : params.tab === "idle" ? "idle" : params.tab === "screenshots" ? "screenshots" : "summary";
  const supabase = await createServerSupabase();

  const weekStart = new Date(`${week}T00:00:00`);
  const validWeek = !Number.isNaN(weekStart.getTime());
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);
  const weekStartStr = validWeek ? weekStart.toISOString().slice(0, 10) : week;
  const weekEndStr = validWeek ? weekEnd.toISOString().slice(0, 10) : week;

  const days: { date: string; label: string }[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + i);
    days.push({
      date: d.toISOString().slice(0, 10),
      label: d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric" }),
    });
  }

  const { data: snapData, error: snapError } = await supabase
    .from("monitor_snapshots")
    .select("*")
    .gte("snapshot_date", weekStartStr)
    .lte("snapshot_date", weekEndStr)
    .order("snapshot_date", { ascending: true })
    .limit(1000);
  const snapshots = (snapData ?? []) as MonitorSnapshot[];

  const { data: shotData } = await supabase
    .from("monitor_screenshots")
    .select("*")
    .gte("snapshot_date", weekStartStr)
    .lte("snapshot_date", weekEndStr)
    .order("captured_at", { ascending: false })
    .limit(1000);
  const screenshots = (shotData ?? []) as MonitorScreenshot[];

  const byDay = (date: string) => snapshots.filter((s) => s.snapshot_date === date);
  const shotsByDay = (date: string) => screenshots.filter((s) => s.snapshot_date === date);

  const appCounts = new Map<string, { total: number; productive: number; neutral: number; unproductive: number }>();
  for (const shot of screenshots) {
    const a = appCounts.get(shot.app) ?? { total: 0, productive: 0, neutral: 0, unproductive: 0 };
    a.total += 1;
    if (shot.category === "productive") a.productive += 1;
    else if (shot.category === "neutral") a.neutral += 1;
    else if (shot.category === "unproductive") a.unproductive += 1;
    appCounts.set(shot.app, a);
  }
  const topApps = [...appCounts.entries()].sort((a, b) => b[1].total - a[1].total);

  const idleByEmployee = new Map<string, { idle: number; active: number; days: number }>();
  for (const s of snapshots) {
    const e = idleByEmployee.get(s.employee_name) ?? { idle: 0, active: 0, days: 0 };
    e.idle += Number(s.idle_minutes ?? 0);
    e.active += Number(s.active_minutes ?? 0);
    e.days += 1;
    idleByEmployee.set(s.employee_name, e);
  }

  const tabHref = (t: string) => {
    const sp = new URLSearchParams();
    sp.set("week", week);
    sp.set("tab", t);
    return `/monitor/reports?${sp.toString()}`;
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Monitor Reports"
        breadcrumb="Monitor Center • Monitor Reports"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/monitor/export?type=reports&week=${week}`} className={btnPrimary}>
              Export CSV
            </Link>
          </div>
        }
      />

      <Card>
        <p className="text-sm text-slate-600">
          Weekly report from manual monitor snapshots — no monitoring agent is installed, so days with no snapshots
          show &quot;—&quot;. Export CSV downloads the live data for this week. PDF export is not built yet.
        </p>
        {snapError && (
          <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3">
            The monitor tables are not set up yet — migration 20261226-fullaccess-monitor-reports.sql is
            proposal-only and has not been run.
          </p>
        )}
      </Card>

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div>
            <label className={labelCls} htmlFor="week">Week starting</label>
            <input id="week" name="week" type="date" defaultValue={week} className={inputCls} />
          </div>
          <input type="hidden" name="tab" value={tab} />
          <button type="submit" className={btnPrimary}>Show</button>
        </form>
      </Card>

      <Card>
        <h2 className="font-bold text-slate-900 mb-2">
          Productivity Summary — week of {formatDate(weekStartStr)} to {formatDate(weekEndStr)}
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-3 font-semibold">Metric</th>
                {days.map((d) => (
                  <th key={d.date} className="px-3 py-3 font-semibold">{d.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-slate-100">
                <td className="px-3 py-3">Productivity</td>
                {days.map((d) => {
                  const rows = byDay(d.date);
                  return (
                    <td key={d.date} className="px-3 py-3 text-slate-500">
                      {rows.length > 0 ? `${avgScore(rows).toFixed(1)}%` : "—"}
                    </td>
                  );
                })}
              </tr>
              <tr className="border-t border-slate-100">
                <td className="px-3 py-3">Active time</td>
                {days.map((d) => {
                  const rows = byDay(d.date);
                  const total = rows.reduce((s, r) => s + Number(r.active_minutes ?? 0), 0);
                  return (
                    <td key={d.date} className="px-3 py-3 text-slate-500">
                      {rows.length > 0 ? formatMinutes(total) : "—"}
                    </td>
                  );
                })}
              </tr>
              <tr className="border-t border-slate-100">
                <td className="px-3 py-3">Employees online</td>
                {days.map((d) => {
                  const rows = byDay(d.date);
                  return (
                    <td key={d.date} className="px-3 py-3 text-slate-500">
                      {rows.length > 0 ? `${rows.filter((r) => r.status === "online").length}/${rows.length}` : "—"}
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["summary", "Productivity Summary"],
              ["app", "App Usage"],
              ["website", "Website usage"],
              ["idle", "Idle Analysis"],
              ["screenshots", "Screenshots Summary"],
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
          {tab === "summary" && (
            <div>
              {snapshots.length === 0 ? (
                <EmptyState text="No data for this report yet." />
              ) : (
                <p className="text-sm text-slate-600">
                  {snapshots.length} snapshot{snapshots.length === 1 ? "" : "s"} this week, average productivity{" "}
                  {avgScore(snapshots).toFixed(1)}%, total active time{" "}
                  {formatMinutes(snapshots.reduce((s, r) => s + Number(r.active_minutes ?? 0), 0))}.
                </p>
              )}
            </div>
          )}

          {tab === "app" &&
            (topApps.length === 0 ? (
              <EmptyState text="No app usage recorded this week." />
            ) : (
              <DataTableShell>
                <table className="w-full text-left text-[13px]">
                  <thead>
                    <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <th className="px-3 py-3 font-semibold">App</th>
                      <th className="px-3 py-3 font-semibold">Records</th>
                      <th className="px-3 py-3 font-semibold">Productive</th>
                      <th className="px-3 py-3 font-semibold">Neutral</th>
                      <th className="px-3 py-3 font-semibold">Unproductive</th>
                    </tr>
                  </thead>
                  <tbody>
                    {topApps.map(([app, c]) => (
                      <tr key={app} className="border-t border-slate-100">
                        <td className="px-3 py-3 font-semibold">{app}</td>
                        <td className="px-3 py-3">{c.total}</td>
                        <td className="px-3 py-3">{c.productive}</td>
                        <td className="px-3 py-3">{c.neutral}</td>
                        <td className="px-3 py-3">{c.unproductive}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </DataTableShell>
            ))}

          {tab === "website" && (
            <div>
              <EmptyState text="Website usage is not tracked." />
              <p className="text-xs text-slate-500 mt-2 text-center">
                Screenshot records carry an app name only — there is no website-visit data source in this CRM,
                and no monitoring agent records browser history. This tab stays empty until one exists.
              </p>
            </div>
          )}

          {tab === "idle" &&
            (idleByEmployee.size === 0 ? (
              <EmptyState text="No idle data for this week." />
            ) : (
              <DataTableShell>
                <table className="w-full text-left text-[13px]">
                  <thead>
                    <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <th className="px-3 py-3 font-semibold">Employee</th>
                      <th className="px-3 py-3 font-semibold">Days</th>
                      <th className="px-3 py-3 font-semibold">Idle Time</th>
                      <th className="px-3 py-3 font-semibold">Active Time</th>
                      <th className="px-3 py-3 font-semibold">Idle Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...idleByEmployee.entries()].map(([name, v]) => {
                      const total = v.idle + v.active;
                      return (
                        <tr key={name} className="border-t border-slate-100">
                          <td className="px-3 py-3 font-semibold">{name}</td>
                          <td className="px-3 py-3">{v.days}</td>
                          <td className="px-3 py-3">{formatMinutes(v.idle)}</td>
                          <td className="px-3 py-3">{formatMinutes(v.active)}</td>
                          <td className="px-3 py-3">{total > 0 ? `${Math.round((v.idle / total) * 100)}%` : "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </DataTableShell>
            ))}

          {tab === "screenshots" && (
            <div>
              {screenshots.length === 0 ? (
                <EmptyState text="No screenshots recorded this week." />
              ) : (
                <DataTableShell>
                  <table className="w-full text-left text-[13px]">
                    <thead>
                      <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                        <th className="px-3 py-3 font-semibold">Day</th>
                        <th className="px-3 py-3 font-semibold">Total</th>
                        <th className="px-3 py-3 font-semibold">Productive</th>
                        <th className="px-3 py-3 font-semibold">Neutral</th>
                        <th className="px-3 py-3 font-semibold">Unproductive</th>
                      </tr>
                    </thead>
                    <tbody>
                      {days.map((d) => {
                        const rows = shotsByDay(d.date);
                        return (
                          <tr key={d.date} className="border-t border-slate-100">
                            <td className="px-3 py-3 font-semibold">{d.label}</td>
                            <td className="px-3 py-3">{rows.length}</td>
                            <td className="px-3 py-3">
                              <Pill tone="green">{rows.filter((r) => r.category === "productive").length}</Pill>
                            </td>
                            <td className="px-3 py-3">
                              <Pill tone="slate">{rows.filter((r) => r.category === "neutral").length}</Pill>
                            </td>
                            <td className="px-3 py-3">
                              <Pill tone="red">{rows.filter((r) => r.category === "unproductive").length}</Pill>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </DataTableShell>
              )}
              <p className="text-xs text-slate-500 mt-3">
                Screenshot records are metadata only — no image files are stored.
              </p>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
