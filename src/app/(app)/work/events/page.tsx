import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateBn } from "@/lib/format";
import { createEvent } from "../actions";

export const dynamic = "force-dynamic";

export default async function EventsPage() {
  const session = await requireUser();
  const supabase = await createServerSupabase();
  const today = new Date().toISOString().slice(0, 10);

  const { data: events } = await supabase
    .from("events")
    .select("*")
    .order("event_date")
    .limit(100);

  const isCoordinator =
    session.profile?.role === "super_admin" || session.profile?.role === "coordinator";

  return (
    <div className="space-y-4">
      <PageTitle title="ইভেন্ট" subtitle={`${events?.length ?? 0}টি ইভেন্ট`} />

      {isCoordinator && (
        <Card>
          <h2 className="font-bold mb-3">নতুন ইভেন্ট</h2>
          <form action={createEvent} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-48">
              <label className={labelCls} htmlFor="title">শিরোনাম *</label>
              <input id="title" name="title" required placeholder="ইভেন্টের নাম" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="event_date">তারিখ *</label>
              <input id="event_date" name="event_date" type="date" required defaultValue={today} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="start_time">শুরু</label>
              <input id="start_time" name="start_time" type="time" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="end_time">শেষ</label>
              <input id="end_time" name="end_time" type="time" className={inputCls} />
            </div>
            <div className="flex-1 min-w-32">
              <label className={labelCls} htmlFor="location">স্থান</label>
              <input id="location" name="location" placeholder="যেমন: Green Road Campus" className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>তৈরি করুন</button>
          </form>
        </Card>
      )}

      {(events ?? []).length === 0 ? (
        <Card><EmptyState text="কোনো ইভেন্ট নেই।" /></Card>
      ) : (
        <div className="space-y-2">
          {(events ?? []).map((e) => (
            <Card key={e.id}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold">{e.title}</p>
                  <p className="text-sm text-slate-600">
                    {formatDateBn(e.event_date)}
                    {e.start_time ? ` • ${e.start_time.slice(0, 5)}${e.end_time ? ` – ${e.end_time.slice(0, 5)}` : ""}` : ""}
                    {e.location ? ` • ${e.location}` : ""}
                  </p>
                </div>
                <Badge tone={e.event_date < today ? "slate" : "purple"}>{e.status}</Badge>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
