import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, DataTableShell, EmptyState, Pill, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { createSchedule, toggleSchedule, deleteSchedule } from "./actions";

export const dynamic = "force-dynamic";

interface ScheduleRow {
  id: string;
  report_name: string;
  frequency: string;
  recipients: string;
  next_run: string | null;
  last_run: string | null;
  active: boolean;
  created_at: string;
}

/**
 * Report Scheduler — CRUD on the report_schedules table (new in the P8
 * migration). A schedule is bookkeeping only: no scheduler runner and no
 * mail provider is built here, so nothing is sent automatically — the
 * page says so, and next_run / last_run are updated by a future runner
 * or by hand.
 */
export default async function ReportSchedulerPage() {
  const session = await requireUser();
  const supabase = await createServerSupabase();
  const isSuperAdmin = session.profile?.role === "super_admin";

  const { data, error } = await supabase
    .from("report_schedules")
    .select("*")
    .order("next_run", { ascending: true, nullsFirst: false })
    .limit(200);
  const rows = (data ?? []) as ScheduleRow[];
  const activeCount = rows.filter((r) => r.active).length;

  return (
    <div className="space-y-4">
      <PageHeader title="Report Scheduler" breadcrumb="Reports • Report Scheduler" />

      <Card>
        <p className="text-sm text-slate-600">
          Schedule reports to run on a daily, weekly or monthly cycle. This only stores the schedule — no
          automatic runner or email sender is built yet, so nothing is delivered automatically until one is
          added.
        </p>
        {error && (
          <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3">
            The report_schedules table is not set up yet — migration 20261226-fullaccess-monitor-reports.sql is
            proposal-only and has not been run.
          </p>
        )}
      </Card>

      {rows.length === 0 ? (
        <Card>
          <EmptyState text="No scheduled reports yet." />
        </Card>
      ) : (
        <DataTableShell>
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-3 font-semibold">Report</th>
                <th className="px-3 py-3 font-semibold">Frequency</th>
                <th className="px-3 py-3 font-semibold">Recipients</th>
                <th className="px-3 py-3 font-semibold">Next Run</th>
                <th className="px-3 py-3 font-semibold">Last Run</th>
                <th className="px-3 py-3 font-semibold">Status</th>
                {isSuperAdmin && <th className="px-3 py-3 font-semibold">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="px-3 py-3 font-semibold">{r.report_name}</td>
                  <td className="px-3 py-3 capitalize">{r.frequency}</td>
                  <td className="px-3 py-3">{r.recipients || "—"}</td>
                  <td className="px-3 py-3">{r.next_run ? formatDate(r.next_run) : "—"}</td>
                  <td className="px-3 py-3">{r.last_run ? formatDate(r.last_run) : "Never"}</td>
                  <td className="px-3 py-3">
                    <Pill tone={r.active ? "green" : "slate"}>{r.active ? "Active" : "Paused"}</Pill>
                  </td>
                  {isSuperAdmin && (
                    <td className="px-3 py-3">
                      <div className="flex gap-2">
                        <form action={toggleSchedule}>
                          <input type="hidden" name="id" value={r.id} />
                          <input type="hidden" name="active" value={String(!r.active)} />
                          <button type="submit" className="text-sm font-semibold text-blue-600">
                            {r.active ? "Pause" : "Resume"}
                          </button>
                        </form>
                        <form action={deleteSchedule}>
                          <input type="hidden" name="id" value={r.id} />
                          <button type="submit" className="text-sm font-semibold text-red-600">Delete</button>
                        </form>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      )}

      <p className="text-xs text-slate-500">
        {rows.length} scheduled report{rows.length === 1 ? "" : "s"} ({activeCount} active).
      </p>

      {isSuperAdmin && (
        <Card>
          <h2 className="font-bold text-slate-900 mb-1">Schedule a report</h2>
          <form action={createSchedule} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-48">
              <label className={labelCls} htmlFor="report_name">Report *</label>
              <input
                id="report_name"
                name="report_name"
                required
                placeholder="e.g. Task Report, Officer Performance"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls} htmlFor="frequency">Frequency</label>
              <select id="frequency" name="frequency" className={inputCls}>
                <option value="weekly">Weekly</option>
                <option value="daily">Daily</option>
                <option value="monthly">Monthly</option>
              </select>
            </div>
            <div className="flex-1 min-w-48">
              <label className={labelCls} htmlFor="recipients">Recipients</label>
              <input
                id="recipients"
                name="recipients"
                placeholder="Comma-separated emails"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls} htmlFor="next_run">Next run</label>
              <input id="next_run" name="next_run" type="date" className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>Schedule</button>
          </form>
        </Card>
      )}
    </div>
  );
}
