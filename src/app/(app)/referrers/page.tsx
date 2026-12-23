import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateBn } from "@/lib/format";
import { REFERRER_TYPES, REFERRER_TYPE_LABELS } from "@/lib/constants";
import { createReferrer } from "./actions";

export const dynamic = "force-dynamic";

export default async function ReferrersPage() {
  const session = await requireUser();
  const supabase = await createServerSupabase();

  const { data: list } = await supabase
    .from("referrers")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);

  const writable = canWrite(session);

  return (
    <div className="space-y-4">
      <PageTitle title="রেফারার" subtitle={`${list?.length ?? 0} জন রেফারার`} />

      {writable && (
        <Card>
          <h2 className="font-bold mb-3">নতুন রেফারার যোগ করুন</h2>
          <form action={createReferrer} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-40">
              <label className={labelCls} htmlFor="name">নাম *</label>
              <input id="name" name="name" required placeholder="রেফারারের নাম" className={inputCls} />
            </div>
            <div className="flex-1 min-w-32">
              <label className={labelCls} htmlFor="phone">মোবাইল</label>
              <input id="phone" name="phone" inputMode="tel" placeholder="01XXXXXXXXX" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="type">ধরন</label>
              <select id="type" name="type" className={inputCls}>
                {REFERRER_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
            <div className="flex-1 min-w-28">
              <label className={labelCls} htmlFor="su_id">SU ID</label>
              <input id="su_id" name="su_id" placeholder="SU-..." className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>যোগ করুন</button>
          </form>
        </Card>
      )}

      {(list ?? []).length === 0 ? (
        <Card><EmptyState text="কোনো রেফারার নেই।" /></Card>
      ) : (
        <div className="space-y-2">
          {(list ?? []).map((r) => (
            <Card key={r.id}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold">{r.name}</p>
                  <p className="text-sm text-slate-600">
                    {r.phone || "মোবাইল নেই"} {r.su_id ? `• ${r.su_id}` : ""}
                  </p>
                  <p className="text-xs text-slate-500">
                    যোগ করেছেন: {r.added_by || "—"} • {formatDateBn(r.created_at.slice(0, 10))}
                  </p>
                </div>
                <Badge tone={r.status === "active" ? "green" : "slate"}>
                  {REFERRER_TYPE_LABELS[r.type as keyof typeof REFERRER_TYPE_LABELS] ?? r.type}
                </Badge>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
