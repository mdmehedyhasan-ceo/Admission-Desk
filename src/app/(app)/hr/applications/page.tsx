import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateTimeBn } from "@/lib/format";
import { HR_APPLICATION_KINDS, LEAVE_STATUS_LABELS } from "@/lib/constants";
import { applyHrApplication, decideHrApplication } from "../actions";

export const dynamic = "force-dynamic";

const KIND_LABELS: Record<string, string> = Object.fromEntries(
  HR_APPLICATION_KINDS.map((k) => [k.value, k.label])
) as Record<string, string>;

export default async function HrApplicationsPage() {
  const session = await requireUser();
  const supabase = await createServerSupabase();

  const { data: list } = await supabase
    .from("hr_applications")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);

  const isCoordinator =
    session.profile?.role === "super_admin" || session.profile?.role === "coordinator";
  const writable = canWrite(session);

  return (
    <div className="space-y-4">
      <PageTitle title="HR আবেদন" subtitle="Late waiver ও অন্যান্য আবেদন" />

      {writable && (
        <Card>
          <h2 className="font-bold mb-3">আবেদন করুন</h2>
          <form action={applyHrApplication} className="flex flex-wrap gap-2 items-end">
            <div>
              <label className={labelCls} htmlFor="kind">ধরন</label>
              <select id="kind" name="kind" className={inputCls}>
                {HR_APPLICATION_KINDS.map((k) => (
                  <option key={k.value} value={k.value}>{k.label}</option>
                ))}
              </select>
            </div>
            <div className="flex-1 min-w-48">
              <label className={labelCls} htmlFor="details">বিবরণ *</label>
              <input id="details" name="details" required placeholder="আবেদনের বিবরণ" className={inputCls} />
            </div>
            <div className="flex-1 min-w-40">
              <label className={labelCls} htmlFor="sent_to">প্রাপক</label>
              <input id="sent_to" name="sent_to" placeholder="যেমন: Coordinator" className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>জমা দিন</button>
          </form>
        </Card>
      )}

      {(list ?? []).length === 0 ? (
        <Card><EmptyState text="কোনো আবেদন নেই।" /></Card>
      ) : (
        <div className="space-y-2">
          {(list ?? []).map((a) => (
            <Card key={a.id}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold">{KIND_LABELS[a.kind] ?? a.kind} — {a.user_name}</p>
                  <p className="text-sm text-slate-700">{a.details}</p>
                  <p className="text-xs text-slate-500">
                    প্রাপক: {a.sent_to || "—"} • {formatDateTimeBn(a.created_at)}
                  </p>
                </div>
                <Badge tone={a.status === "approved" ? "green" : a.status === "rejected" ? "red" : "amber"}>
                  {LEAVE_STATUS_LABELS[a.status]}
                </Badge>
              </div>
              {isCoordinator && a.status === "pending" && (
                <form action={decideHrApplication} className="flex gap-2 mt-3">
                  <input type="hidden" name="id" value={a.id} />
                  <button type="submit" name="status" value="approved" className="bg-green-600 text-white text-sm font-bold rounded-xl px-3 py-2">অনুমোদন</button>
                  <button type="submit" name="status" value="rejected" className="bg-white border border-red-300 text-red-700 text-sm font-semibold rounded-xl px-3 py-2">বাতিল</button>
                </form>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
