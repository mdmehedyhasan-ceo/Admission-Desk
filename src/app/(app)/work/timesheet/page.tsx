import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { PageTitle, Card, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateTimeBn } from "@/lib/format";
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
      <PageTitle title="টাইমশিট" subtitle={`মোট ${totalHours.toFixed(1)} ঘণ্টা লগ করা`} />

      <Card>
        <div className="flex gap-2">
          <a href="/work/timesheet?mine=1" className={`text-sm font-semibold rounded-full px-3 py-1.5 ${mine ? "bg-su-purple text-white" : "bg-slate-100"}`}>আমার লগ</a>
          <a href="/work/timesheet?mine=0" className={`text-sm font-semibold rounded-full px-3 py-1.5 ${!mine ? "bg-su-purple text-white" : "bg-slate-100"}`}>সবার লগ</a>
        </div>
      </Card>

      {writable && (
        <Card>
          <h2 className="font-bold mb-3">সময় লগ করুন</h2>
          <form action={logTime} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-48">
              <label className={labelCls} htmlFor="task_id">টাস্ক</label>
              <select id="task_id" name="task_id" className={inputCls} defaultValue="">
                <option value="">— টাস্ক ছাড়া —</option>
                {(tasks ?? []).map((t) => (
                  <option key={t.id} value={t.id}>{t.title}</option>
                ))}
              </select>
            </div>
            <div className="flex-1 min-w-40">
              <label className={labelCls} htmlFor="task_title">কাজের বিবরণ</label>
              <input id="task_title" name="task_title" placeholder="কী কাজ করলেন" className={inputCls} />
            </div>
            <div className="flex-1 min-w-32">
              <label className={labelCls} htmlFor="project_name">প্রজেক্ট</label>
              <input id="project_name" name="project_name" placeholder="প্রজেক্টের নাম" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="start_at">শুরু *</label>
              <input id="start_at" name="start_at" type="datetime-local" required className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="end_at">শেষ</label>
              <input id="end_at" name="end_at" type="datetime-local" className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>লগ করুন</button>
          </form>
        </Card>
      )}

      {(logs ?? []).length === 0 ? (
        <Card><EmptyState text="কোনো টাইম লগ নেই।" /></Card>
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left border-b">
                  <th className="py-2 pr-2">শুরু</th>
                  <th className="py-2 pr-2">নাম</th>
                  <th className="py-2 pr-2">কাজ</th>
                  <th className="py-2 pr-2">প্রজেক্ট</th>
                  <th className="py-2">ঘণ্টা</th>
                </tr>
              </thead>
              <tbody>
                {(logs ?? []).map((l) => (
                  <tr key={l.id} className="border-b">
                    <td className="py-2 pr-2 whitespace-nowrap">{formatDateTimeBn(l.start_at)}</td>
                    <td className="py-2 pr-2">{l.user_name}</td>
                    <td className="py-2 pr-2">{l.task_title || "—"}</td>
                    <td className="py-2 pr-2">{l.project_name || "—"}</td>
                    <td className="py-2">{l.hours !== null ? `${l.hours} ঘ.` : "চলমান"}</td>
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
