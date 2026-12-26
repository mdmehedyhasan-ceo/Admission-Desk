import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, DataTableShell, EmptyState, Pill, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

interface TaskRow {
  code: string;
  title: string;
  project_name: string;
  due_date: string | null;
  assigned_to_name: string;
  status: string;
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
 * Task Report — from the EXISTING tasks table.
 * Tasks have no client field, so the Client column renders "—".
 */
export default async function TaskReportPage({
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
  const supabase = await createServerSupabase();

  let query = supabase
    .from("tasks")
    .select("code, title, project_name, due_date, assigned_to_name, status")
    .order("due_date", { ascending: true, nullsFirst: false })
    .limit(500);
  if (from) query = query.gte("due_date", from);
  if (to) query = query.lte("due_date", to);
  if (status) query = query.eq("status", status);
  if (project) query = query.ilike("project_name", `%${project.replace(/[%_\\]/g, (m) => `\\${m}`)}%`);
  if (assigned) query = query.ilike("assigned_to_name", `%${assigned.replace(/[%_\\]/g, (m) => `\\${m}`)}%`);

  const { data } = await query;
  const rows = (data ?? []) as TaskRow[];

  return (
    <div className="space-y-4">
      <PageHeader title="Task Report" breadcrumb="Reports • Task Report" />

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
          <button type="submit" className={btnPrimary}>Filter</button>
        </form>
        <p className="text-xs text-slate-500 mt-3">
          {rows.length} {rows.length === 1 ? "task" : "tasks"}. Tasks have no client field in this CRM, so the
          Client column shows &quot;—&quot;.
        </p>
      </Card>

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
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.code} className="border-t border-slate-100 hover:bg-slate-50">
                  <td className="px-3 py-3 font-semibold">{t.code}</td>
                  <td className="px-3 py-3">{t.title}</td>
                  <td className="px-3 py-3">{t.project_name || "—"}</td>
                  <td className="px-3 py-3">—</td>
                  <td className="px-3 py-3 whitespace-nowrap">{formatDate(t.due_date)}</td>
                  <td className="px-3 py-3">{t.assigned_to_name || "—"}</td>
                  <td className="px-3 py-3">
                    <Pill tone={STATUS_TONE[t.status] ?? "slate"}>{STATUS_LABEL[t.status] ?? t.status}</Pill>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      )}
    </div>
  );
}
