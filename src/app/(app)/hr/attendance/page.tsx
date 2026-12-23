import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateBn } from "@/lib/format";
import { ATTENDANCE_LABELS } from "@/lib/constants";
import { addAttendance } from "../actions";

export const dynamic = "force-dynamic";

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const month = params.month ?? new Date().toISOString().slice(0, 7);
  const supabase = await createServerSupabase();

  const start = month + "-01";
  const end = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)
    .toISOString()
    .slice(0, 10);

  const { data: rows } = await supabase
    .from("attendance")
    .select("*")
    .gte("att_date", start)
    .lte("att_date", end)
    .order("att_date", { ascending: false })
    .order("user_name")
    .limit(300);

  const isCoordinator =
    session.profile?.role === "super_admin" || session.profile?.role === "coordinator";

  const counts: Record<string, number> = {};
  (rows ?? []).forEach((r) => {
    counts[r.status] = (counts[r.status] ?? 0) + 1;
  });

  return (
    <div className="space-y-4">
      <PageTitle title="উপস্থিতি" subtitle={`${month} — মোট ${rows?.length ?? 0}টি রেকর্ড`} />

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div>
            <label className={labelCls} htmlFor="month">মাস</label>
            <input id="month" name="month" type="month" defaultValue={month} className={inputCls} />
          </div>
          <button type="submit" className={btnPrimary}>দেখুন</button>
        </form>
      </Card>

      <Card>
        <h2 className="font-bold mb-2">সারাংশ</h2>
        {Object.keys(counts).length === 0 ? (
          <EmptyState text="এই মাসে কোনো উপস্থিতি রেকর্ড নেই।" />
        ) : (
          <div className="flex flex-wrap gap-2">
            {Object.entries(counts).map(([s, c]) => (
              <Badge key={s} tone={s === "present" ? "green" : s === "late" ? "amber" : s === "absent" ? "red" : "slate"}>
                {ATTENDANCE_LABELS[s] ?? s}: {c}
              </Badge>
            ))}
          </div>
        )}
      </Card>

      {isCoordinator && (
        <Card>
          <h2 className="font-bold mb-3">উপস্থিতি যোগ করুন</h2>
          <form action={addAttendance} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-40">
              <label className={labelCls} htmlFor="user_name">নাম *</label>
              <input id="user_name" name="user_name" required placeholder="কর্মীর নাম" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="att_date">তারিখ *</label>
              <input id="att_date" name="att_date" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="status">অবস্থা</label>
              <select id="status" name="status" className={inputCls}>
                {Object.entries(ATTENDANCE_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="hours_clocked">ঘণ্টা</label>
              <input id="hours_clocked" name="hours_clocked" type="number" step="0.5" placeholder="8.5" className={inputCls + " !w-24"} />
            </div>
            <div>
              <label className={labelCls} htmlFor="late_minutes">দেরি (মিনিট)</label>
              <input id="late_minutes" name="late_minutes" type="number" defaultValue={0} className={inputCls + " !w-24"} />
            </div>
            <button type="submit" className={btnPrimary}>যোগ করুন</button>
          </form>
        </Card>
      )}

      {(rows ?? []).length === 0 ? (
        <Card><EmptyState text="এই মাসে কোনো রেকর্ড নেই।" /></Card>
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left border-b">
                  <th className="py-2 pr-2">তারিখ</th>
                  <th className="py-2 pr-2">নাম</th>
                  <th className="py-2 pr-2">অবস্থা</th>
                  <th className="py-2 pr-2">ঘণ্টা</th>
                  <th className="py-2">দেরি</th>
                </tr>
              </thead>
              <tbody>
                {(rows ?? []).map((r) => (
                  <tr key={r.id} className="border-b">
                    <td className="py-2 pr-2">{formatDateBn(r.att_date)}</td>
                    <td className="py-2 pr-2">{r.user_name}</td>
                    <td className="py-2 pr-2">{ATTENDANCE_LABELS[r.status] ?? r.status}</td>
                    <td className="py-2 pr-2">{r.hours_clocked ?? "—"}</td>
                    <td className="py-2">{r.late_minutes ? `${r.late_minutes} মি.` : "—"}</td>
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
