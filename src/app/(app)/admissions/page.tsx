import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState } from "@/components/ui";
import { formatBDT, formatDateBn } from "@/lib/format";
import { PROGRAMS } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function AdmissionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const type = params.type ?? "";
  const program = params.program ?? "";
  const q = (params.q ?? "").trim();
  const supabase = await createServerSupabase();

  let query = supabase
    .from("admissions")
    .select("*")
    .order("admitted_on", { ascending: false })
    .limit(100);
  if (type) query = query.eq("type", type);
  if (program) query = query.eq("program", program);
  if (q) query = query.ilike("student_name", `%${q}%`);
  const { data: list } = await query;

  const totalFee = (list ?? []).reduce((s, a) => s + (a.fee ?? 0), 0);
  const fresh = (list ?? []).filter((a) => a.type === "fresh").length;
  const referral = (list ?? []).filter((a) => a.type === "referral").length;

  return (
    <div className="space-y-4">
      <PageTitle title="ভর্তি হওয়া শিক্ষার্থী" subtitle={`${list?.length ?? 0} জন • মোট ফি ${formatBDT(totalFee)} • Fresh ${fresh} • Referral ${referral}`} />

      <Card>
        <form method="get" className="flex flex-wrap gap-2">
          <input name="q" defaultValue={q} placeholder="নাম দিয়ে খুঁজুন…" className="flex-1 min-w-40 rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          <select name="type" defaultValue={type} className="rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm">
            <option value="">সব ধরন</option>
            <option value="fresh">Fresh</option>
            <option value="referral">Referral</option>
          </select>
          <select name="program" defaultValue={program} className="rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm">
            <option value="">সব প্রোগ্রাম</option>
            {PROGRAMS.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          <button type="submit" className="bg-su-purple text-white font-bold rounded-xl px-4 py-2 text-sm">খুঁজুন</button>
        </form>
      </Card>

      {(list ?? []).length === 0 ? (
        <Card><EmptyState text="কোনো ভর্তি নেই। লিডের বিস্তারিত পাতা থেকে ভর্তি সম্পন্ন করুন।" /></Card>
      ) : (
        <div className="space-y-2">
          {(list ?? []).map((a) => (
            <Card key={a.id}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold">
                    {a.lead_id ? <Link href={`/leads/${a.lead_id}`} className="hover:text-su-purple">{a.student_name}</Link> : a.student_name}
                    {a.su_id ? <span className="ml-2 text-xs text-slate-500 font-normal">({a.su_id})</span> : ""}
                  </p>
                  <p className="text-sm text-slate-600">
                    {a.program} • ফি {formatBDT(a.fee)} • {formatDateBn(a.admitted_on)}
                  </p>
                  <p className="text-xs text-slate-500">
                    ফলো-আপ: {a.followup_by || "—"}
                    {a.type === "referral" && a.referred_by ? ` • রেফারার: ${a.referred_by}` : ""}
                  </p>
                </div>
                <Badge tone={a.type === "fresh" ? "green" : "blue"}>
                  {a.type === "fresh" ? "Fresh" : "Referral"}
                </Badge>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
