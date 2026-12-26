import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { addTaskComment } from "./actions";

export const dynamic = "force-dynamic";

/**
 * Task Comments — comments on tasks, from the task_comments table
 * (DataBrandix /account/task-comments was 404). Filter by task or search.
 */
export default async function TaskCommentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const taskId = params.task_id ?? "";
  const q = (params.q ?? "").trim();
  const supabase = await createServerSupabase();

  let query = supabase
    .from("task_comments")
    .select("*, tasks (id, code, title)")
    .order("created_at", { ascending: false })
    .limit(200);
  if (taskId) query = query.eq("task_id", taskId);
  if (q) query = query.ilike("body", `%${q.replace(/[%_,]/g, "")}%`);
  const { data: comments } = await query;

  const { data: tasks } = await supabase
    .from("tasks")
    .select("id, code, title")
    .order("title")
    .limit(200);

  const isSuperAdmin = session.profile?.role === "super_admin";

  return (
    <div className="space-y-4">
      <PageHeader title="Task Comments" breadcrumb="Work • Task Comments" />

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div className="flex-1 min-w-48">
            <label className={labelCls} htmlFor="task_id">Task</label>
            <select id="task_id" name="task_id" className={inputCls} defaultValue={taskId}>
              <option value="">All tasks</option>
              {(tasks ?? []).map((t) => (
                <option key={t.id} value={t.id}>{t.title}</option>
              ))}
            </select>
          </div>
          <div className="flex-1 min-w-40">
            <label className={labelCls} htmlFor="q">Search comments</label>
            <input id="q" name="q" defaultValue={q} placeholder="Search comment text" className={inputCls} />
          </div>
          <button type="submit" className={btnPrimary}>Filter</button>
        </form>
      </Card>

      {isSuperAdmin && (
        <Card>
          <h2 className="font-bold mb-3">Add Comment</h2>
          <form action={addTaskComment} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-48">
              <label className={labelCls} htmlFor="new_task_id">Task *</label>
              <select id="new_task_id" name="task_id" className={inputCls} required defaultValue="">
                <option value="" disabled>Select a task</option>
                {(tasks ?? []).map((t) => (
                  <option key={t.id} value={t.id}>{t.title}</option>
                ))}
              </select>
            </div>
            <div className="flex-[3] min-w-64">
              <label className={labelCls} htmlFor="body">Comment *</label>
              <input id="body" name="body" required placeholder="Write a comment on this task" className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>Add Comment</button>
          </form>
        </Card>
      )}

      {(comments ?? []).length === 0 ? (
        <Card><EmptyState text="No comments yet. Add a comment on a task to start the discussion." /></Card>
      ) : (
        <div className="space-y-2">
          {(comments ?? []).map((c) => (
            <Card key={c.id}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-sm">
                    {c.tasks?.title ?? "Task"} {c.tasks?.code ? <span className="text-slate-500 font-normal">({c.tasks.code})</span> : null}
                  </p>
                  <p className="text-sm text-slate-700 mt-1 whitespace-pre-wrap">{c.body}</p>
                  <p className="text-xs text-slate-500 mt-2">
                    {c.author_name || "—"} • {formatDateTime(c.created_at)}
                  </p>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
