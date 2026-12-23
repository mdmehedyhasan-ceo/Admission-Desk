import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateBn } from "@/lib/format";
import { TASK_STATUSES, TASK_STATUS_LABELS } from "@/lib/constants";
import { createTask, updateTaskStatus } from "../actions";

export const dynamic = "force-dynamic";

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const status = params.status ?? "";
  const mine = params.mine === "1";
  const supabase = await createServerSupabase();

  let query = supabase
    .from("tasks")
    .select("*")
    .order("due_date", { ascending: true })
    .limit(100);
  if (status) query = query.eq("status", status);
  if (mine) query = query.eq("assigned_to", session.authId);
  const { data: tasks } = await query;

  const { data: projects } = await supabase.from("projects").select("id, name").order("name");
  const { data: officers } = await supabase
    .from("profiles_public")
    .select("id, full_name")
    .in("role", ["officer", "coordinator", "super_admin"])
    .order("full_name");

  const writable = canWrite(session);

  return (
    <div className="space-y-4">
      <PageTitle title="টাস্ক" subtitle={`${tasks?.length ?? 0}টি টাস্ক`} />

      <Card>
        <div className="flex flex-wrap gap-2">
          <Link href="/work/tasks" className={`text-sm font-semibold rounded-full px-3 py-1.5 ${!status && !mine ? "bg-su-purple text-white" : "bg-slate-100"}`}>সব</Link>
          <Link href="/work/tasks?mine=1" className={`text-sm font-semibold rounded-full px-3 py-1.5 ${mine ? "bg-su-purple text-white" : "bg-slate-100"}`}>আমার টাস্ক</Link>
          {TASK_STATUSES.map((s) => (
            <Link
              key={s}
              href={`/work/tasks?status=${s}`}
              className={`text-sm font-semibold rounded-full px-3 py-1.5 ${status === s ? "bg-su-purple text-white" : "bg-slate-100"}`}
            >
              {TASK_STATUS_LABELS[s]}
            </Link>
          ))}
        </div>
      </Card>

      {writable && (
        <Card>
          <h2 className="font-bold mb-3">নতুন টাস্ক</h2>
          <form action={createTask} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-48">
              <label className={labelCls} htmlFor="title">শিরোনাম *</label>
              <input id="title" name="title" required placeholder="টাস্কের শিরোনাম" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="project_id">প্রজেক্ট</label>
              <select id="project_id" name="project_id" className={inputCls} defaultValue="">
                <option value="">—</option>
                {(projects ?? []).map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="assigned_to">দায়িত্বে</label>
              <select id="assigned_to" name="assigned_to" className={inputCls} defaultValue="">
                <option value="">—</option>
                {(officers ?? []).map((o) => (
                  <option key={o.id} value={o.id}>{o.full_name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="priority">অগ্রাধিকার</label>
              <select id="priority" name="priority" className={inputCls}>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="due_date">শেষ তারিখ</label>
              <input id="due_date" name="due_date" type="date" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="estimated_hours">আনুমানিক ঘণ্টা</label>
              <input id="estimated_hours" name="estimated_hours" type="number" step="0.5" className={inputCls + " !w-24"} />
            </div>
            <button type="submit" className={btnPrimary}>তৈরি করুন</button>
          </form>
          <p className="text-xs text-slate-500 mt-2">
            প্রজেক্ট ও দায়িত্বপ্রাপ্তের নাম স্বয়ংক্রিয়ভাবে সংরক্ষিত হয়।
          </p>
        </Card>
      )}

      {(tasks ?? []).length === 0 ? (
        <Card><EmptyState text="কোনো টাস্ক নেই।" /></Card>
      ) : (
        <div className="space-y-2">
          {(tasks ?? []).map((t) => (
            <Card key={t.id}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold">{t.title}</p>
                  <p className="text-sm text-slate-600">
                    {t.code} • {t.project_name || "—"} • দায়িত্বে: {t.assigned_to_name || "—"} • দিয়েছেন: {t.assigned_by || "—"}
                  </p>
                  <p className="text-xs text-slate-500">
                    {t.due_date ? `শেষ: ${formatDateBn(t.due_date)} • ` : ""}
                    আনুমানিক {t.estimated_hours ?? "—"} ঘণ্টা • লগ {t.hours_logged ?? 0} ঘণ্টা
                  </p>
                </div>
                <Badge tone={t.status === "completed" ? "green" : t.status === "in_progress" ? "blue" : t.status === "review" ? "amber" : "slate"}>
                  {TASK_STATUS_LABELS[t.status]}
                </Badge>
              </div>
              {writable && t.status !== "completed" && (
                <form action={updateTaskStatus} className="flex flex-wrap gap-2 mt-3">
                  <input type="hidden" name="id" value={t.id} />
                  {t.status === "todo" && (
                    <button type="submit" name="status" value="in_progress" className="bg-su-purple text-white text-sm font-bold rounded-xl px-3 py-2">শুরু করুন</button>
                  )}
                  {t.status === "in_progress" && (
                    <button type="submit" name="status" value="review" className="bg-su-purple text-white text-sm font-bold rounded-xl px-3 py-2">রিভিউতে পাঠান</button>
                  )}
                  {t.status === "review" && (
                    <button type="submit" name="status" value="completed" className="bg-green-600 text-white text-sm font-bold rounded-xl px-3 py-2">সম্পন্ন করুন</button>
                  )}
                </form>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
