import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, KpiCard, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

/**
 * Work Report — team work report from the existing timelogs + tasks
 * tables (DataBrandix /account/work-report was 404; Team Reports reads
 * the same data). Summary cards + per-employee and per-project tables.
 */
export default async function WorkReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const from = params.from ?? "";
  const to = params.to ?? "";
  const supabase = await createServerSupabase();

  let logsQuery = supabase.from("timelogs").select("*").order("start_at", { ascending: false }).limit(500);
  if (from) logsQuery = logsQuery.gte("start_at", `${from}T00:00:00`);
  if (to) logsQuery = logsQuery.lte("start_at", `${to}T23:59:59`);
  const { data: logs } = await logsQuery;

  let tasksQuery = supabase.from("tasks").select("id, title, project_name, status, assigned_to_name, due_date").order("due_date", { ascending: true }).limit(200);
  if (from) tasksQuery = tasksQuery.gte("created_at", `${from}T00:00:00`);
  if (to) tasksQuery = tasksQuery.lte("created_at", `${to}T23:59:59`);
  const { data: tasks } = await tasksQuery;

  const logList = logs ?? [];
  const taskList = tasks ?? [];
  const totalHours = logList.reduce((s, l) => s + (Number(l.hours) || 0), 0);
  const completedTasks = taskList.filter((t) => t.status === "completed").length;
  const inProgressTasks = taskList.filter((t) => t.status === "in_progress").length;
  const people = new Set(logList.map((l) => l.user_name).filter(Boolean)).size;

  const byEmployee = new Map<string, { hours: number; logs: number }>();
  for (const l of logList) {
    const name = l.user_name || "Unknown";
    const row = byEmployee.get(name) ?? { hours: 0, logs: 0 };
    row.hours += Number(l.hours) || 0;
    row.logs += 1;
    byEmployee.set(name, row);
  }
  const employeeRows = [...byEmployee.entries()]
    .map(([name, v]) => ({ name, ...v }))
    .sort((a, b) => b.hours - a.hours);

  const byProject = new Map<string, { hours: number; logs: number }>();
  for (const l of logList) {
    const name = l.project_name || "No project";
    const row = byProject.get(name) ?? { hours: 0, logs: 0 };
    row.hours += Number(l.hours) || 0;
    row.logs += 1;
    byProject.set(name, row);
  }
  const projectRows = [...byProject.entries()]
    .map(([name, v]) => ({ name, ...v }))
    .sort((a, b) => b.hours - a.hours);

  return (
    <div className="space-y-4">
      <PageHeader title="Work Report" breadcrumb="Work • Work Report" />

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div>
            <label className={labelCls} htmlFor="from">From</label>
            <input id="from" name="from" type="date" defaultValue={from} className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="to">To</label>
            <input id="to" name="to" type="date" defaultValue={to} className={inputCls} />
          </div>
          <button type="submit" className={btnPrimary}>Show</button>
        </form>
      </Card>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KpiCard label="Total Hours" value={totalHours.toFixed(1)} sub={`${logList.length} time logs`} accent="blue" />
        <KpiCard label="People Logged" value={String(people)} accent="green" />
        <KpiCard label="Tasks Completed" value={String(completedTasks)} sub={`${taskList.length} tasks in range`} accent="green" />
        <KpiCard label="Tasks In Progress" value={String(inProgressTasks)} accent="amber" />
      </div>

      {employeeRows.length === 0 ? (
        <Card><EmptyState text="No work logged for the selected period." /></Card>
      ) : (
        <>
          <Card>
            <h2 className="font-bold mb-3">Hours by Employee</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left border-b">
                    <th className="py-2 pr-2">Employee</th>
                    <th className="py-2 pr-2">Logs</th>
                    <th className="py-2">Total Hours</th>
                  </tr>
                </thead>
                <tbody>
                  {employeeRows.map((r) => (
                    <tr key={r.name} className="border-b">
                      <td className="py-2 pr-2">{r.name}</td>
                      <td className="py-2 pr-2">{r.logs}</td>
                      <td className="py-2">{r.hours.toFixed(1)} hrs</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card>
            <h2 className="font-bold mb-3">Hours by Project</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left border-b">
                    <th className="py-2 pr-2">Project</th>
                    <th className="py-2 pr-2">Logs</th>
                    <th className="py-2">Total Hours</th>
                  </tr>
                </thead>
                <tbody>
                  {projectRows.map((r) => (
                    <tr key={r.name} className="border-b">
                      <td className="py-2 pr-2">{r.name}</td>
                      <td className="py-2 pr-2">{r.logs}</td>
                      <td className="py-2">{r.hours.toFixed(1)} hrs</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card>
            <h2 className="font-bold mb-3">Tasks in Range</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left border-b">
                    <th className="py-2 pr-2">Task</th>
                    <th className="py-2 pr-2">Project</th>
                    <th className="py-2 pr-2">Assigned To</th>
                    <th className="py-2 pr-2">Due Date</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {taskList.map((t) => (
                    <tr key={t.id} className="border-b">
                      <td className="py-2 pr-2">{t.title}</td>
                      <td className="py-2 pr-2">{t.project_name || "—"}</td>
                      <td className="py-2 pr-2">{t.assigned_to_name || "—"}</td>
                      <td className="py-2 pr-2 whitespace-nowrap">{t.due_date ? formatDate(t.due_date) : "—"}</td>
                      <td className="py-2">{t.status.replace("_", " ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
