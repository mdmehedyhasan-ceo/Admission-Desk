import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, StatCard, Pill, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { addSnapshot } from "./actions";
import {
  avgScore,
  formatMinutes,
  type MonitorSnapshot,
  type MonitorScreenshot,
} from "./monitor-lib";

export const dynamic = "force-dynamic";

/**
 * Monitor Center — computed from the manual monitor_snapshots table
 * (migration 20261226-fullaccess-monitor-reports.sql, proposal-only).
 *
 * No employee-monitoring agent is installed, so snapshots are entered
 * manually by a Super Admin and the pages are empty by design until then.
 * No figure on this page is invented: every number comes from the table.
 */
export default async function MonitorCenterPage() {
  const session = await requireUser();
  const supabase = await createServerSupabase();
  const isSuperAdmin = session.profile?.role === "super_admin";

  const { data: snapData, error: snapError } = await supabase
    .from("monitor_snapshots")
    .select("*")
    .order("snapshot_date", { ascending: false })
    .order("employee_name", { ascending: true })
    .limit(500);
  const snapshots = (snapData ?? []) as MonitorSnapshot[];
  const tablesMissing = !!snapError;

  const { data: shotData } = await supabase
    .from("monitor_screenshots")
    .select("app, category")
    .order("captured_at", { ascending: false })
    .limit(500);
  const screenshots = (shotData ?? []) as Pick<MonitorScreenshot, "app" | "category">[];

  const latestDate = snapshots.length > 0 ? snapshots[0].snapshot_date : null;
  const latest = latestDate ? snapshots.filter((s) => s.snapshot_date === latestDate) : [];
  const online = latest.filter((s) => s.status === "online");
  const teamHealth = latest.length > 0 ? Math.round(avgScore(latest)) : 0;
  const productivity = latest.length > 0 ? avgScore(latest) : 0;
  const totalFocus = latest.reduce((s, r) => s + Number(r.focus_minutes ?? 0), 0);
  const alerts = latest.filter(
    (s) => Number(s.productivity_score ?? 0) < 40 || (s.status === "offline" && Number(s.active_minutes ?? 0) === 0)
  );
  const high = latest.filter((s) => Number(s.productivity_score ?? 0) >= 70).length;
  const average = latest.filter(
    (s) => Number(s.productivity_score ?? 0) >= 40 && Number(s.productivity_score ?? 0) < 70
  ).length;
  const needsAttention = latest.filter((s) => Number(s.productivity_score ?? 0) < 40).length;

  const departments = new Map<string, { online: number; total: number }>();
  for (const s of latest) {
    const d = departments.get(s.department) ?? { online: 0, total: 0 };
    d.total += 1;
    if (s.status === "online") d.online += 1;
    departments.set(s.department, d);
  }

  const appCounts = new Map<string, number>();
  for (const shot of screenshots) appCounts.set(shot.app, (appCounts.get(shot.app) ?? 0) + 1);
  const topApps = [...appCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const topAppTotal = topApps.reduce((s, [, n]) => s + n, 0);

  return (
    <div className="space-y-4">
      <PageHeader title="Monitor Center" breadcrumb="Monitor Center • Monitor Center" />

      <Card>
        <p className="text-sm text-slate-600">
          No employee-monitoring agent is installed, so this page shows only manual snapshots entered by a Super
          Admin. Until snapshots are added, the team shows as offline with 0% productivity — that is the honest
          empty state, not a measured result.
        </p>
        {tablesMissing && (
          <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3">
            The monitor tables are not set up yet — migration 20261226-fullaccess-monitor-reports.sql is
            proposal-only and has not been run. Add a snapshot below once it is.
          </p>
        )}
      </Card>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard
          label="Team Health"
          value={`${teamHealth}/100`}
          sub={teamHealth >= 70 ? "Healthy" : teamHealth >= 40 ? "Fair" : "Critical"}
          tone={teamHealth >= 70 ? "green" : teamHealth >= 40 ? "amber" : "red"}
        />
        <StatCard label="Online" value={`${online.length}/${latest.length}`} tone="blue" />
        <StatCard label="Productivity" value={`${productivity.toFixed(1)}%`} tone="blue" />
        <StatCard
          label="Alerts"
          value={String(alerts.length)}
          sub={alerts.length > 0 ? "Low — Unusual inactivity" : "No alerts"}
          tone={alerts.length > 0 ? "amber" : "green"}
        />
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <Card>
          <h2 className="font-bold text-slate-900 mb-2">Team Live Status</h2>
          {latest.length === 0 ? (
            <p className="text-sm text-slate-600">No one is online right now — no snapshots recorded.</p>
          ) : (
            <div className="space-y-2 text-sm">
              {latest.map((s) => (
                <div key={s.id} className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="font-semibold">
                    {s.employee_name}
                    <span className="block text-xs font-normal text-slate-500">
                      {s.department} • {formatDate(s.snapshot_date)}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span>{Number(s.productivity_score ?? 0).toFixed(1)}%</span>
                    <Pill tone={s.status === "online" ? "green" : "slate"}>
                      {s.status === "online" ? "Online" : "Offline"}
                    </Pill>
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <h2 className="font-bold text-slate-900 mb-2">Live Workforce Snapshot</h2>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div><p className="text-slate-500">Working</p><p className="text-xl font-bold">{online.length}</p></div>
            <div><p className="text-slate-500">Idle</p><p className="text-xl font-bold">{latest.length - online.length}</p></div>
            <div><p className="text-slate-500">Paused</p><p className="text-xl font-bold">0</p></div>
            <div><p className="text-slate-500">Focus time</p><p className="text-xl font-bold">{formatMinutes(totalFocus)}</p></div>
          </div>
          <p className="text-xs text-slate-500 mt-3">
            Paused time is not tracked — no agent reports a paused state, so it always shows 0.
          </p>
        </Card>
      </div>

      <div className="grid md:grid-cols-3 gap-4">
        <Card>
          <h2 className="font-bold text-slate-900 mb-2">Department Status</h2>
          {departments.size === 0 ? (
            <p className="text-sm text-slate-500">No departments recorded yet.</p>
          ) : (
            <div className="space-y-1 text-sm">
              {[...departments.entries()].map(([name, d]) => (
                <div key={name} className="flex items-center justify-between">
                  <span>{name}</span>
                  <span className="text-slate-500">{d.online} online · {d.total - d.online} offline</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <h2 className="font-bold text-slate-900 mb-2">Top Applications</h2>
          {topApps.length === 0 ? (
            <p className="text-sm text-slate-500">No app usage recorded yet.</p>
          ) : (
            <div className="space-y-2 text-sm">
              {topApps.map(([app, n]) => (
                <div key={app}>
                  <div className="flex items-center justify-between">
                    <span>{app}</span>
                    <span className="font-semibold">{topAppTotal > 0 ? Math.round((n / topAppTotal) * 100) : 0}%</span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-slate-100">
                    <div
                      className="h-2 rounded-full bg-blue-600"
                      style={{ width: `${topAppTotal > 0 ? (n / topAppTotal) * 100 : 0}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <h2 className="font-bold text-slate-900 mb-2">Productivity Distribution</h2>
          <div className="space-y-1 text-sm">
            <div className="flex items-center justify-between"><span>High (70%+)</span><span className="font-semibold">{high}</span></div>
            <div className="flex items-center justify-between"><span>Average (40–69%)</span><span className="font-semibold">{average}</span></div>
            <div className="flex items-center justify-between"><span>Needs Attention (under 40%)</span><span className="font-semibold">{needsAttention}</span></div>
          </div>
        </Card>
      </div>

      {alerts.length > 0 && (
        <Card>
          <h2 className="font-bold text-slate-900 mb-2">Alerts</h2>
          <div className="space-y-2 text-sm">
            {alerts.map((s) => (
              <div key={s.id} className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span>
                  <Pill tone="amber">Low</Pill> <span className="ml-2 font-semibold">{s.employee_name}</span>
                  <span className="text-slate-500"> — Unusual inactivity, {Number(s.productivity_score ?? 0).toFixed(1)}% productivity, {formatDate(s.snapshot_date)}</span>
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {latest.length === 0 && (
        <Card>
          <EmptyState text="No live activity to show." />
        </Card>
      )}

      {isSuperAdmin && (
        <Card>
          <h2 className="font-bold text-slate-900 mb-1">Add a manual snapshot</h2>
          <p className="text-xs text-slate-500 mb-3">
            No monitoring agent feeds this page — a Super Admin records one snapshot per employee per day by hand.
            High is 70%+, Average 40–69%, Needs Attention under 40%.
          </p>
          <form action={addSnapshot} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-40">
              <label className={labelCls} htmlFor="employee_name">Employee *</label>
              <input id="employee_name" name="employee_name" required placeholder="Full name" className={inputCls} />
            </div>
            <div className="flex-1 min-w-40">
              <label className={labelCls} htmlFor="employee_email">Email</label>
              <input id="employee_email" name="employee_email" type="email" placeholder="name@example.com" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="department">Department</label>
              <input id="department" name="department" defaultValue="Admission" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="snapshot_date">Date *</label>
              <input id="snapshot_date" name="snapshot_date" type="date" required className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="productivity_score">Productivity %</label>
              <input id="productivity_score" name="productivity_score" type="number" min="0" max="100" defaultValue="0" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="active_minutes">Active (min)</label>
              <input id="active_minutes" name="active_minutes" type="number" min="0" defaultValue="0" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="idle_minutes">Idle (min)</label>
              <input id="idle_minutes" name="idle_minutes" type="number" min="0" defaultValue="0" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="focus_minutes">Focus (min)</label>
              <input id="focus_minutes" name="focus_minutes" type="number" min="0" defaultValue="0" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="status">Status</label>
              <select id="status" name="status" className={inputCls}>
                <option value="offline">Offline</option>
                <option value="online">Online</option>
              </select>
            </div>
            <button type="submit" className={btnPrimary}>Save snapshot</button>
          </form>
          <p className="text-xs text-slate-500 mt-2">
            Saving the same employee and date again updates that day&apos;s snapshot.
          </p>
        </Card>
      )}
    </div>
  );
}
