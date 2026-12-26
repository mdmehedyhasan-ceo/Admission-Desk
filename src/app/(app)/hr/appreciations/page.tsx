import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { createAppreciation } from "../actions";

export const dynamic = "force-dynamic";

export default async function AppreciationsPage() {
  const session = await requireUser();
  const supabase = await createServerSupabase();

  const { data: list } = await supabase
    .from("appreciations")
    .select("*")
    .order("given_at", { ascending: false })
    .limit(100);

  const isCoordinator =
    session.profile?.role === "super_admin" || session.profile?.role === "coordinator";

  return (
    <div className="space-y-4">
      <PageTitle title="Appreciations" subtitle={`${list?.length ?? 0} appreciations`} />

      {isCoordinator && (
        <Card>
          <h2 className="font-bold mb-3">Give Appreciation</h2>
          <form action={createAppreciation} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-40">
              <label className={labelCls} htmlFor="user_name">Name *</label>
              <input id="user_name" name="user_name" required placeholder="Employee name" className={inputCls} />
            </div>
            <div className="flex-1 min-w-40">
              <label className={labelCls} htmlFor="kind">Type</label>
              <input id="kind" name="kind" placeholder="e.g. 1st Year Work Anniversary" className={inputCls} />
            </div>
            <div className="flex-1 min-w-48">
              <label className={labelCls} htmlFor="message">Message *</label>
              <input id="message" name="message" required placeholder="Appreciation message" className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>Give</button>
          </form>
        </Card>
      )}

      {(list ?? []).length === 0 ? (
        <Card><EmptyState text="No appreciations yet." /></Card>
      ) : (
        <div className="space-y-2">
          {(list ?? []).map((a) => (
            <Card key={a.id}>
              <p className="font-bold">🏆 {a.user_name}</p>
              {a.kind && <p className="text-sm text-[#2563EB] font-semibold">{a.kind}</p>}
              <p className="text-sm text-slate-700 mt-1">{a.message}</p>
              <p className="text-xs text-slate-500 mt-1">{formatDateTime(a.given_at)}</p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
