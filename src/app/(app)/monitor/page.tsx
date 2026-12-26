import { requireUser } from "@/lib/auth";
import { PageHeader, Card, StatCard, Pill, EmptyState } from "@/components/ui";

export const dynamic = "force-dynamic";

/**
 * Monitor Center — DataBrandix parity layout.
 * No monitoring tables exist in this CRM yet (no monitor_snapshots,
 * monitor_app_usage or monitor_screenshots tables), so the figures are the
 * honest zero-activity state from the spec.
 */
export default async function MonitorCenterPage() {
  await requireUser();

  return (
    <div className="space-y-4">
      <PageHeader title="Monitor Center" breadcrumb="Monitor Center • Monitor Center" />

      <Card>
        <p className="text-sm text-slate-600">
          No monitoring data is stored in this CRM yet — there are no monitor tables. The figures below show
          the zero-activity state until the monitor agent is connected.
        </p>
      </Card>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="Team Health" value="0/100" sub="Critical" tone="red" />
        <StatCard label="Online" value="0/1" tone="slate" />
        <StatCard label="Productivity" value="0.0%" tone="blue" />
        <StatCard label="Alerts" value="1" sub="Low — Unusual inactivity" tone="amber" />
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <Card>
          <h2 className="font-bold text-slate-900 mb-2">Team Live Status</h2>
          <p className="text-sm text-slate-600">No one is online right now.</p>
          <div className="mt-3 space-y-2 text-sm">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="font-semibold">Team</span>
              <Pill tone="slate">Offline</Pill>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Productivity</span>
              <span>0.0%</span>
            </div>
          </div>
        </Card>

        <Card>
          <h2 className="font-bold text-slate-900 mb-2">Live Workforce Snapshot</h2>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div><p className="text-slate-500">Working</p><p className="text-xl font-bold">0</p></div>
            <div><p className="text-slate-500">Idle</p><p className="text-xl font-bold">0</p></div>
            <div><p className="text-slate-500">Paused</p><p className="text-xl font-bold">0</p></div>
            <div><p className="text-slate-500">Focus time</p><p className="text-xl font-bold">0m</p></div>
          </div>
        </Card>
      </div>

      <div className="grid md:grid-cols-3 gap-4">
        <Card>
          <h2 className="font-bold text-slate-900 mb-2">Department Status</h2>
          <div className="flex items-center justify-between text-sm">
            <span>Admission</span>
            <span className="text-slate-500">0 online · 1 offline</span>
          </div>
        </Card>

        <Card>
          <h2 className="font-bold text-slate-900 mb-2">Top Applications</h2>
          <div className="flex items-center justify-between text-sm">
            <span>Chrome</span>
            <span className="font-semibold">100%</span>
          </div>
          <div className="mt-2 h-2 rounded-full bg-slate-100">
            <div className="h-2 rounded-full bg-blue-600" style={{ width: "100%" }} />
          </div>
        </Card>

        <Card>
          <h2 className="font-bold text-slate-900 mb-2">Productivity Distribution</h2>
          <div className="space-y-1 text-sm">
            <div className="flex items-center justify-between"><span>High</span><span className="font-semibold">0</span></div>
            <div className="flex items-center justify-between"><span>Average</span><span className="font-semibold">0</span></div>
            <div className="flex items-center justify-between"><span>Needs Attention</span><span className="font-semibold">1</span></div>
          </div>
        </Card>
      </div>

      <Card>
        <EmptyState text="No live activity to show." />
      </Card>
    </div>
  );
}
