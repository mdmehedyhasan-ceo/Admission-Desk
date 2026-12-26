import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, DataTableShell, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { escapeLike } from "../../monitor/monitor-lib";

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
 * Work Log Report — from the EXISTING timelogs table (same source as the
 * Time Log Report, presented as the DataBrandix Work Log Report): columns
 * Code, Tasks, Employee, Start Time, End Time, Total Hours, Earnings.
 * Earnings have no source field, so they render "—"; there is no invoice
 * data either, so the Invoice Generated filter is not offered.
 */
export default async function WorkLogReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const from = params.from ?? "";
  const to = params.to ?? "";
  const employee = params.employee ?? "";
  const project = params.project ?? "";
  const supabase = await createServerSupabase();

  let query = supabase
    .from("timelogs")
    .select("id, user_name, task_id, task_title, project_name, start_at, end_at, hours")
    .order("start_at", { ascending: false })
    .limit(500);
  if (from) query = query.gte("start_at", `${from}T00:00:00`);
  if (to) query = query.lte("start_at", `${to}T23:59:59`);
  if (employee) query = query.ilike("user_name", `%${escapeLike(employee)}%`);
  if (project) query = query.ilike("project_name", `%${escapeLike(project)}%`);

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
      <PageHeader title="Work Log Report" breadcrumb="Reports • Work Log Report" />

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
        <p className="text-xs text-slate-500 mt-3">
          {rows.length} work log {rows.length === 1 ? "entry" : "entries"} — {totalHours.toFixed(1)} total hours.
          Earnings have no source field in this CRM, so the Earnings column shows &quot;—&quot;.
        </p>
      </Card>

      {rows.length === 0 ? (
        <Card>
          <EmptyState text="No work logs found for the selected period." />
        </Card>
      ) : (
        <DataTableShell>
          <table className="w-full min-w-[900px] text-left text-[13px]">
            <thead>
              <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-3 font-semibold">Code</th>
                <th className="px-3 py-3 font-semibold">Task</th>
                <th className="px-3 py-3 font-semibold">Employee</th>
                <th className="px-3 py-3 font-semibold">Project</th>
                <th className="px-3 py-3 font-semibold">Start Time</th>
                <th className="px-3 py-3 font-semibold">End Time</th>
                <th className="px-3 py-3 font-semibold">Total Hours</th>
                <th className="px-3 py-3 font-semibold">Earnings</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="px-3 py-3 font-semibold">{r.task_id ? codeByTaskId.get(r.task_id) ?? "—" : "—"}</td>
                  <td className="px-3 py-3">{r.task_title || "—"}</td>
                  <td className="px-3 py-3">{r.user_name || "—"}</td>
                  <td className="px-3 py-3">{r.project_name || "—"}</td>
                  <td className="px-3 py-3">{formatDateTime(r.start_at)}</td>
                  <td className="px-3 py-3">{r.end_at ? formatDateTime(r.end_at) : "—"}</td>
                  <td className="px-3 py-3">{r.hours != null ? `${Number(r.hours).toFixed(1)}h` : "—"}</td>
                  <td className="px-3 py-3 text-slate-500">—</td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      )}
    </div>
  );
}
