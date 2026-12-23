import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateBn } from "@/lib/format";
import { SHIFT_TYPES } from "@/lib/constants";
import { createShift } from "../actions";

export const dynamic = "force-dynamic";

export default async function ShiftsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const today = new Date().toISOString().slice(0, 10);
  const from = params.from ?? today;
  const to = params.to ?? new Date(Date.now() + 6 * 86400000).toISOString().slice(0, 10);
  const supabase = await createServerSupabase();

  const { data: shifts } = await supabase
    .from("shifts")
    .select("*")
    .gte("shift_date", from)
    .lte("shift_date", to)
    .order("shift_date")
    .order("user_name")
    .limit(200);

  const isCoordinator =
    session.profile?.role === "super_admin" || session.profile?.role === "coordinator";

  // Group by date
  const byDate: Record<string, typeof shifts> = {};
  (shifts ?? []).forEach((s) => {
    (byDate[s.shift_date] ??= []).push(s);
  });

  return (
    <div className="space-y-4">
      <PageTitle title="শিফট রোস্টার" subtitle={`${from} → ${to}`} />

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div>
            <label className={labelCls} htmlFor="from">শুরু</label>
            <input id="from" name="from" type="date" defaultValue={from} className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="to">শেষ</label>
            <input id="to" name="to" type="date" defaultValue={to} className={inputCls} />
          </div>
          <button type="submit" className={btnPrimary}>দেখুন</button>
        </form>
      </Card>

      {isCoordinator && (
        <Card>
          <h2 className="font-bold mb-3">শিফট যোগ করুন</h2>
          <form action={createShift} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-40">
              <label className={labelCls} htmlFor="user_name">নাম *</label>
              <input id="user_name" name="user_name" required placeholder="কর্মীর নাম" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="shift_date">তারিখ *</label>
              <input id="shift_date" name="shift_date" type="date" required defaultValue={today} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="shift_type">শিফট</label>
              <select id="shift_type" name="shift_type" className={inputCls}>
                {SHIFT_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="start_time">শুরু</label>
              <input id="start_time" name="start_time" type="time" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="end_time">শেষ</label>
              <input id="end_time" name="end_time" type="time" className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>যোগ করুন</button>
          </form>
        </Card>
      )}

      {Object.keys(byDate).length === 0 ? (
        <Card><EmptyState text="এই সময়ে কোনো শিফট নেই।" /></Card>
      ) : (
        Object.entries(byDate).map(([date, list]) => (
          <Card key={date}>
            <h2 className="font-bold mb-2">{formatDateBn(date)}</h2>
            <ul className="divide-y">
              {list!.map((s) => (
                <li key={s.id} className="py-2 text-sm flex justify-between gap-2">
                  <span>
                    {s.user_name}
                    <span className="block text-xs text-slate-500">{s.shift_type}</span>
                  </span>
                  <span className="text-slate-600">
                    {s.start_time ? `${s.start_time.slice(0, 5)} – ${s.end_time?.slice(0, 5) ?? ""}` : "—"}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        ))
      )}
    </div>
  );
}
