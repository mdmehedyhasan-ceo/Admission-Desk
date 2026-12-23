import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateTimeBn } from "@/lib/format";
import { CAMPUSES, CAMPUS_LABELS, VISIT_STATUSES } from "@/lib/constants";
import { createVisit, updateVisitStatus } from "./actions";

export const dynamic = "force-dynamic";

export default async function VisitsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const status = params.status ?? "";
  const supabase = await createServerSupabase();

  let query = supabase
    .from("visits")
    .select("*")
    .order("scheduled_for", { ascending: false })
    .limit(100);
  if (status) query = query.eq("status", status);
  const { data: visits } = await query;

  const { data: leads } = await supabase
    .from("leads")
    .select("id, name")
    .not("stage", "in", '("admitted","rejected_lost")')
    .order("name")
    .limit(200);

  const writable = canWrite(session);

  return (
    <div className="space-y-4">
      <PageTitle title="ভিজিট ব্যবস্থাপনা" subtitle={`${visits?.length ?? 0}টি ভিজিট`} />

      <Card>
        <div className="flex flex-wrap gap-2">
          <Link href="/visits" className={`text-sm font-semibold rounded-full px-3 py-1.5 ${!status ? "bg-su-purple text-white" : "bg-slate-100"}`}>সব</Link>
          {VISIT_STATUSES.map((s) => (
            <Link
              key={s.value}
              href={`/visits?status=${s.value}`}
              className={`text-sm font-semibold rounded-full px-3 py-1.5 ${status === s.value ? "bg-su-purple text-white" : "bg-slate-100"}`}
            >
              {s.label}
            </Link>
          ))}
        </div>
      </Card>

      {writable && (
        <Card>
          <h2 className="font-bold mb-3">নতুন ভিজিট নির্ধারণ</h2>
          <form action={createVisit} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-48">
              <label className={labelCls} htmlFor="lead_id">লিড</label>
              <select id="lead_id" name="lead_id" className={inputCls}>
                <option value="">— লিড ছাড়া —</option>
                {(leads ?? []).map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
            </div>
            <div className="flex-1 min-w-40">
              <label className={labelCls} htmlFor="lead_name">নাম *</label>
              <input id="lead_name" name="lead_name" required placeholder="ভিজিটরের নাম" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="campus">ক্যাম্পাস</label>
              <select id="campus" name="campus" className={inputCls}>
                {CAMPUSES.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="scheduled_for">তারিখ ও সময় *</label>
              <input id="scheduled_for" name="scheduled_for" type="datetime-local" required className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>নির্ধারণ করুন</button>
          </form>
          <p className="text-xs text-slate-500 mt-2">লিড বাছলে তার নাম স্বয়ংক্রিয়ভাবে আসে না — নাম নিজে লিখুন, অথবা লিডের বিস্তারিত পাতা থেকে ভিজিট নির্ধারণ করুন।</p>
        </Card>
      )}

      {(visits ?? []).length === 0 ? (
        <Card><EmptyState text="কোনো ভিজিট নেই।" /></Card>
      ) : (
        <div className="space-y-2">
          {(visits ?? []).map((v) => (
            <Card key={v.id}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold">
                    {v.lead_id ? <Link href={`/leads/${v.lead_id}`} className="hover:text-su-purple">{v.lead_name}</Link> : v.lead_name}
                  </p>
                  <p className="text-sm text-slate-600">
                    {CAMPUS_LABELS[v.campus as keyof typeof CAMPUS_LABELS] ?? v.campus} • {formatDateTimeBn(v.scheduled_for)}
                  </p>
                  <p className="text-xs text-slate-500">
                    দায়িত্বে: {v.assigned_officer_name || "—"} • ফলো-আপ: {v.followup_responsible || "—"}
                    {v.notes ? ` • ${v.notes}` : ""}
                  </p>
                </div>
                <Badge tone={v.status === "visited" || v.status === "admitted" ? "green" : v.status === "no_show" ? "red" : "purple"}>
                  {VISIT_STATUSES.find((s) => s.value === v.status)?.label ?? v.status}
                </Badge>
              </div>
              {writable && v.status !== "visited" && v.status !== "admitted" && (
                <form action={updateVisitStatus} className="flex flex-wrap gap-2 mt-3">
                  <input type="hidden" name="id" value={v.id} />
                  <button type="submit" name="status" value="visited" className="bg-green-600 text-white text-sm font-bold rounded-xl px-3 py-2">ভিজিট হয়েছে</button>
                  <button type="submit" name="status" value="no_show" className="bg-white border border-slate-300 text-sm font-semibold rounded-xl px-3 py-2">আসেননি</button>
                  <button type="submit" name="status" value="rescheduled" className="bg-white border border-slate-300 text-sm font-semibold rounded-xl px-3 py-2">পুনঃনির্ধারণ</button>
                </form>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
