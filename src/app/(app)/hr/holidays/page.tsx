import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateBn } from "@/lib/format";
import { createHoliday } from "../actions";

export const dynamic = "force-dynamic";

export default async function HolidaysPage() {
  const session = await requireUser();
  const supabase = await createServerSupabase();

  const { data: holidays } = await supabase
    .from("holidays")
    .select("*")
    .order("holiday_date");

  const isCoordinator =
    session.profile?.role === "super_admin" || session.profile?.role === "coordinator";
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-4">
      <PageTitle title="ছুটির দিন" subtitle={`${holidays?.length ?? 0}টি ছুটির দিন`} />

      {isCoordinator && (
        <Card>
          <h2 className="font-bold mb-3">ছুটির দিন যোগ করুন</h2>
          <form action={createHoliday} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-48">
              <label className={labelCls} htmlFor="name">নাম *</label>
              <input id="name" name="name" required placeholder="যেমন: বিজয় দিবস" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="holiday_date">তারিখ *</label>
              <input id="holiday_date" name="holiday_date" type="date" required className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>যোগ করুন</button>
          </form>
        </Card>
      )}

      {(holidays ?? []).length === 0 ? (
        <Card><EmptyState text="কোনো ছুটির দিন নেই।" /></Card>
      ) : (
        <div className="space-y-2">
          {(holidays ?? []).map((h) => (
            <Card key={h.id}>
              <div className="flex justify-between gap-2">
                <p className="font-bold">{h.name}</p>
                <p className="text-sm text-slate-600">
                  {formatDateBn(h.holiday_date)}
                  {h.holiday_date < today ? " (পার হয়ে গেছে)" : ""}
                </p>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
