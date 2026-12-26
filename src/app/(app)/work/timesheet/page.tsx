import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { PageTitle, Card, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { logTime } from "../actions";

export const dynamic = "force-dynamic";

export default async function TimesheetPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const mine = params.mine !== "0";
  const supabase = await createServerSupabase();

  let query = supabase
    .from("timelogs")
    .select("*")
    .order("start_at", { ascending: false })
    .limit(100);
  if (mine) query = query.eq("user_id", session.authId);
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
      <PageTitle title="Timesheet" subtitle={`Total ${totalHours.toFixed(1)} hours logged`} />

      <Card>
        <div className="flex gap-2">
          <a href="/work/timesheet?mine=1" className={`text-sm font-semibold rounded-full px-3 py-1.5 ${mine ? "bg-[#2563EB] text-white" : "bg-slate-100"}`}>My Logs</a>
          <a href="/work/timesheet?mine=0" className={`text-sm font-semibold rounded-full px-3 py-1.5 ${!mine ? "bg-[#2563EB] text-white" : "bg-slate-100"}`}>All Logs</a>
        </div>
      </Card>

      {writable && (
        <Card>
          <h2 className="font-bold mb-3">Log Time</h2>
          <form action={logTime} className="flex flex-wrap gap-2 items-end">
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
        <Card><EmptyState text="No time logs yet." /></Card>
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left border-b">
                  <th className="py-2 pr-2">Start</th>
                  <th className="py-2 pr-2">Name</th>
                  <th className="py-2 pr-2">Work</th>
                  <th className="py-2 pr-2">Project</th>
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
