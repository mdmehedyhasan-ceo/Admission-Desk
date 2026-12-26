import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { PageHeader, Card, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { logTimeWorkLogs } from "./actions";

export const dynamic = "force-dynamic";

/**
 * Work Logs — work logs computed from the existing timelogs table
 * (DataBrandix /account/work-logs was 404; the Timesheet page reads the
 * same table). No separate work-logs table is needed.
 */
export default async function WorkLogsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const from = params.from ?? "";
  const to = params.to ?? "";
  const mine = params.mine !== "0";
  const supabase = await createServerSupabase();

  let query = supabase
    .from("timelogs")
    .select("*")
    .order("start_at", { ascending: false })
    .limit(200);
  if (mine) query = query.eq("user_id", session.authId);
  if (q) {
    const safe = q.replace(/[%_,]/g, "");
    query = query.or(
      `user_name.ilike.%${safe}%,task_title.ilike.%${safe}%,project_name.ilike.%${safe}%`,
    );
  }
  if (from) query = query.gte("start_at", `${from}T00:00:00`);
  if (to) query = query.lte("start_at", `${to}T23:59:59`);
  const { data: logs } = await query;

  const { data: tasks } = await supabase
    .from("tasks")
    .select("id, title, project_name")
    .neq("status", "completed")
    .order("title")
    .limit(100);

  const totalHours = (logs ?? []).reduce((s, l) => s + (Number(l.hours) || 0), 0);
  const writable = canWrite(session);

  return (
    <div className="space-y-4">
      <PageHeader title="Work Logs" breadcrumb="Work • Work Logs" />

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div className="flex-1 min-w-48">
            <label className={labelCls} htmlFor="q">Search</label>
            <input id="q" name="q" defaultValue={q} placeholder="Search by employee, work or project" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="from">From</label>
            <input id="from" name="from" type="date" defaultValue={from} className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="to">To</label>
            <input id="to" name="to" type="date" defaultValue={to} className={inputCls} />
          </div>
          <input type="hidden" name="mine" value={mine ? "1" : "0"} />
          <button type="submit" className={btnPrimary}>Filter</button>
          <a href="/work/logs?mine=1" className={`text-sm font-semibold rounded-full px-3 py-1.5 ${mine ? "bg-[#2563EB] text-white" : "bg-slate-100"}`}>My Logs</a>
          <a href="/work/logs?mine=0" className={`text-sm font-semibold rounded-full px-3 py-1.5 ${!mine ? "bg-[#2563EB] text-white" : "bg-slate-100"}`}>All Logs</a>
        </form>
        <p className="text-sm text-slate-500 mt-3">
          {logs?.length ?? 0} log{(logs?.length ?? 0) === 1 ? "" : "s"} • Total {totalHours.toFixed(1)} hours
        </p>
      </Card>

      {writable && (
        <Card>
          <h2 className="font-bold mb-3">Log Time</h2>
          <form action={logTimeWorkLogs} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-48">
              <label className={labelCls} htmlFor="task_id">Task</label>
              <select id="task_id" name="task_id" className={inputCls} defaultValue="">
                <option value="">— No task —</option>
                {(tasks ?? []).map((t) => (
                  <option key={t.id} value={t.id}>{t.title}</option>
                ))}
              </select>
            </div>
            <div className="flex-1 min-w-40">
              <label className={labelCls} htmlFor="task_title">Work Details</label>
              <input id="task_title" name="task_title" placeholder="What did you work on" className={inputCls} />
            </div>
            <div className="flex-1 min-w-32">
              <label className={labelCls} htmlFor="project_name">Project</label>
              <input id="project_name" name="project_name" placeholder="Project name" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="start_at">Start *</label>
              <input id="start_at" name="start_at" type="datetime-local" required className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="end_at">End</label>
              <input id="end_at" name="end_at" type="datetime-local" className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>Log</button>
          </form>
        </Card>
      )}

      {(logs ?? []).length === 0 ? (
        <Card><EmptyState text="No work logs found for the selected filters." /></Card>
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left border-b">
                  <th className="py-2 pr-2">Start</th>
                  <th className="py-2 pr-2">Employee</th>
                  <th className="py-2 pr-2">Work</th>
                  <th className="py-2 pr-2">Project</th>
                  <th className="py-2 pr-2">End</th>
                  <th className="py-2">Hours</th>
                </tr>
              </thead>
              <tbody>
                {(logs ?? []).map((l) => (
                  <tr key={l.id} className="border-b">
                    <td className="py-2 pr-2 whitespace-nowrap">{formatDateTime(l.start_at)}</td>
                    <td className="py-2 pr-2">{l.user_name}</td>
                    <td className="py-2 pr-2">{l.task_title || "—"}</td>
                    <td className="py-2 pr-2">{l.project_name || "—"}</td>
                    <td className="py-2 pr-2 whitespace-nowrap">{l.end_at ? formatDateTime(l.end_at) : "—"}</td>
                    <td className="py-2">{l.hours !== null ? `${l.hours} hrs` : "Ongoing"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
