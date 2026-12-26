import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, DataTableShell, EmptyState, Pill, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { escapeLike } from "../../monitor/monitor-lib";

export const dynamic = "force-dynamic";

interface TaskRow {
  code: string;
  title: string;
  project_name: string;
  assigned_to_name: string;
  assigned_by: string;
  status: string;
  priority: string;
  due_date: string | null;
  estimated_hours: number | null;
  hours_logged: number | null;
  created_at: string;
}

const STATUS_TONE: Record<string, "slate" | "blue" | "amber" | "green"> = {
  todo: "slate",
  in_progress: "blue",
  review: "amber",
  completed: "green",
};

const STATUS_LABEL: Record<string, string> = {
  todo: "To Do",
  in_progress: "In Progress",
  review: "Review",
  completed: "Completed",
};

/**
 * Task Report v2 — from the EXISTING tasks table, same columns as the
 * DataBrandix Task Report: Code, Task, Project, Client, Due Date,
 * Assigned To, Status. Tasks have no client, label, category or billable
 * field in this CRM, so Client shows "—" and those filters are not offered
 * (they would filter on nothing). Status summary counts are computed live.
 */
export default async function TaskReportV2Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const from = params.from ?? "";
  const to = params.to ?? "";
  const status = params.status ?? "";
  const project = params.project ?? "";
  const assigned = params.assigned_to ?? "";
  const assignedBy = params.assigned_by ?? "";
  const supabase = await createServerSupabase();

  let query = supabase
    .from("tasks")
    .select("code, title, project_name, assigned_to_name, assigned_by, status, priority, due_date, estimated_hours, hours_logged, created_at")
    .order("due_date", { ascending: true, nullsFirst: false })
    .limit(500);
  if (from) query = query.gte("due_date", from);
  if (to) query = query.lte("due_date", to);
  if (status) query = query.eq("status", status);
  if (project) query = query.ilike("project_name", `%${escapeLike(project)}%`);
  if (assigned) query = query.ilike("assigned_to_name", `%${escapeLike(assigned)}%`);
  if (assignedBy) query = query.ilike("assigned_by", `%${escapeLike(assignedBy)}%`);

  const { data } = await query;
  const rows = (data ?? []) as TaskRow[];

  const counts = {
    total: rows.length,
    completed: rows.filter((r) => r.status === "completed").length,
    in_progress: rows.filter((r) => r.status === "in_progress").length,
    review: rows.filter((r) => r.status === "review").length,
    todo: rows.filter((r) => r.status === "todo").length,
  };
  const totalHours = rows.reduce((s, r) => s + Number(r.hours_logged ?? 0), 0);

  return (
    <div className="space-y-4">
      <PageHeader title="Task Report v2" breadcrumb="Reports • Task Report v2" />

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
            <label className={labelCls} htmlFor="status">Status</label>
            <select id="status" name="status" defaultValue={status} className={inputCls}>
              <option value="">All</option>
              <option value="todo">To Do</option>
              <option value="in_progress">In Progress</option>
              <option value="review">Review</option>
              <option value="completed">Completed</option>
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="project">Project</label>
            <input id="project" name="project" defaultValue={project} placeholder="All projects" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="assigned_to">Assigned To</label>
            <input id="assigned_to" name="assigned_to" defaultValue={assigned} placeholder="All assignees" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="assigned_by">Assigned By</label>
            <input id="assigned_by" name="assigned_by" defaultValue={assignedBy} placeholder="All assigners" className={inputCls} />
          </div>
          <button type="submit" className={btnPrimary}>Filter</button>
        </form>
        <p className="text-xs text-slate-500 mt-3">
          {counts.total} task{counts.total === 1 ? "" : "s"} — {counts.completed} completed, {counts.in_progress}{" "}
          in progress, {counts.review} in review, {counts.todo} to do. {totalHours.toFixed(1)} hours logged.
          Tasks have no client field in this CRM, so the Client column shows &quot;—&quot;.
        </p>
      </Card>

      {counts.total > 0 && (
        <Card>
          <h2 className="font-bold text-slate-900 mb-2">Status breakdown</h2>
          <div className="flex h-3 rounded-full overflow-hidden bg-slate-100">
            <div className="bg-green-500" style={{ width: `${(counts.completed / counts.total) * 100}%` }} />
            <div className="bg-blue-500" style={{ width: `${(counts.in_progress / counts.total) * 100}%` }} />
            <div className="bg-amber-500" style={{ width: `${(counts.review / counts.total) * 100}%` }} />
            <div className="bg-slate-400" style={{ width: `${(counts.todo / counts.total) * 100}%` }} />
          </div>
          <div className="flex flex-wrap gap-4 mt-2 text-xs text-slate-600">
            <span><span className="inline-block w-2.5 h-2.5 rounded-full bg-green-500 mr-1" />Completed {counts.completed}</span>
            <span><span className="inline-block w-2.5 h-2.5 rounded-full bg-blue-500 mr-1" />In Progress {counts.in_progress}</span>
            <span><span className="inline-block w-2.5 h-2.5 rounded-full bg-amber-500 mr-1" />Review {counts.review}</span>
            <span><span className="inline-block w-2.5 h-2.5 rounded-full bg-slate-400 mr-1" />To Do {counts.todo}</span>
          </div>
        </Card>
      )}

      {rows.length === 0 ? (
        <Card>
          <EmptyState text="No tasks found for the selected filters." />
        </Card>
      ) : (
        <DataTableShell>
          <table className="w-full min-w-[1000px] text-left text-[13px]">
            <thead>
              <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-3 font-semibold">Code</th>
                <th className="px-3 py-3 font-semibold">Task</th>
                <th className="px-3 py-3 font-semibold">Project</th>
                <th className="px-3 py-3 font-semibold">Client</th>
                <th className="px-3 py-3 font-semibold">Due Date</th>
                <th className="px-3 py-3 font-semibold">Assigned To</th>
                <th className="px-3 py-3 font-semibold">Status</th>
                <th className="px-3 py-3 font-semibold">Hours Logged</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.code} className="border-t border-slate-100">
                  <td className="px-3 py-3 font-semibold">{r.code}</td>
                  <td className="px-3 py-3">{r.title}</td>
                  <td className="px-3 py-3">{r.project_name || "—"}</td>
                  <td className="px-3 py-3 text-slate-500">—</td>
                  <td className="px-3 py-3">{r.due_date ? formatDate(r.due_date) : "—"}</td>
                  <td className="px-3 py-3">{r.assigned_to_name || "—"}</td>
                  <td className="px-3 py-3">
                    <Pill tone={STATUS_TONE[r.status] ?? "slate"}>{STATUS_LABEL[r.status] ?? r.status}</Pill>
                  </td>
                  <td className="px-3 py-3">{Number(r.hours_logged ?? 0).toFixed(1)}h</td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      )}
    </div>
  );
}
