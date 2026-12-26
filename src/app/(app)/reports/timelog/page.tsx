import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, DataTableShell, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateTime, formatTime } from "@/lib/format";

export const dynamic = "force-dynamic";

interface TimelogRow {
  id: string;
  user_name: string;
  task_id: string | null;
  task_title: string;
  project_name: string;
  start_at: string;
  end_at: string | null;
  hours: number | null;
}

/**
 * Time Log Report — from the EXISTING timelogs table (task codes joined from
 * the tasks table). Earnings have no source field, so they render "—".
 */
export default async function TimeLogReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const from = params.from ?? "2026-12-01";
  const to = params.to ?? "2026-12-25";
  const employee = params.employee ?? "";
  const project = params.project ?? "";
  const supabase = await createServerSupabase();

  let query = supabase
    .from("timelogs")
    .select("id, user_name, task_id, task_title, project_name, start_at, end_at, hours")
    .gte("start_at", `${from}T00:00:00`)
    .lte("start_at", `${to}T23:59:59`)
    .order("start_at", { ascending: false })
    .limit(500);
  if (employee) query = query.ilike("user_name", `%${employee.replace(/[%_\\]/g, (m) => `\\${m}`)}%`);
  if (project) query = query.ilike("project_name", `%${project.replace(/[%_\\]/g, (m) => `\\${m}`)}%`);

  const { data } = await query;
  const rows = (data ?? []) as TimelogRow[];

  const taskIds = [...new Set(rows.map((r) => r.task_id).filter((x): x is string => !!x))];
  const codeByTaskId = new Map<string, string>();
  if (taskIds.length > 0) {
    const { data: tasksData } = await supabase.from("tasks").select("id, code").in("id", taskIds).limit(500);
    for (const t of (tasksData ?? []) as { id: string; code: string }[]) codeByTaskId.set(t.id, t.code);
  }

  const totalHours = rows.reduce((sum, r) => sum + Number(r.hours ?? 0), 0);

  return (
    <div className="space-y-4">
      <PageHeader title="Time Log Report" breadcrumb="Reports • Time Log Report" />

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div>
            <label className={labelCls} htmlFor="from">Duration — From</label>
            <input id="from" name="from" type="date" defaultValue={from} className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="to">To</label>
            <input id="to" name="to" type="date" defaultValue={to} className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="employee">Employee</label>
            <input id="employee" name="employee" defaultValue={employee} placeholder="All employees" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="project">Project</label>
            <input id="project" name="project" defaultValue={project} placeholder="All projects" className={inputCls} />
          </div>
          <button type="submit" className={btnPrimary}>Filter</button>
        </form>
        <p className="text-sm text-slate-600 mt-3">
          {rows.length} {rows.length === 1 ? "entry" : "entries"} — {totalHours.toFixed(1)} total hours.
        </p>
      </Card>

      {rows.length === 0 ? (
        <Card>
          <EmptyState text="No time logs found for the selected period." />
        </Card>
      ) : (
        <DataTableShell>
          <table className="w-full min-w-[1000px] text-left text-[13px]">
            <thead>
              <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-3 font-semibold">Code</th>
                <th className="px-3 py-3 font-semibold">Tasks</th>
                <th className="px-3 py-3 font-semibold">Employee</th>
                <th className="px-3 py-3 font-semibold">Start Time</th>
                <th className="px-3 py-3 font-semibold">End Time</th>
                <th className="px-3 py-3 font-semibold">Total Hours</th>
                <th className="px-3 py-3 font-semibold">Earnings</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-slate-100 hover:bg-slate-50">
                  <td className="px-3 py-3 font-semibold">{r.task_id ? codeByTaskId.get(r.task_id) ?? "—" : "—"}</td>
                  <td className="px-3 py-3">
                    {r.task_title || "—"}
                    {r.project_name ? <span className="block text-xs text-slate-500">{r.project_name}</span> : null}
                  </td>
                  <td className="px-3 py-3">{r.user_name}</td>
                  <td className="px-3 py-3 whitespace-nowrap">{formatDateTime(r.start_at)}</td>
                  <td className="px-3 py-3 whitespace-nowrap">{r.end_at ? formatDateTime(r.end_at) : "—"}</td>
                  <td className="px-3 py-3">{Number(r.hours ?? 0).toFixed(1)}</td>
                  <td className="px-3 py-3">—</td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      )}

      <p className="text-xs text-slate-500">
        Earnings have no source field in the timelogs table, so they show &quot;—&quot;.
      </p>
    </div>
  );
}
