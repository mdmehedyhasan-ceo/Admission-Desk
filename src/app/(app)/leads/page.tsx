import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, btnPrimary } from "@/components/ui";
import { formatDateTimeBn } from "@/lib/format";
import { STAGES, SOURCES, CAMPUSES, STAGE_LABELS, SOURCE_LABELS, CAMPUS_LABELS, PROGRAMS } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const writable = canWrite(session);
  const params = await searchParams;
  const supabase = await createServerSupabase();

  const q = (params.q ?? "").trim();
  const program = params.program ?? "";
  const stage = params.stage ?? "";
  const source = params.source ?? "";
  const campus = params.campus ?? "";
  const temperature = params.temperature ?? "";

  let query = supabase
    .from("leads")
    .select("id, name, mobile, program, stage, source, campus, temperature, owner_name, last_contact_at, next_followup_at, is_demo")
    .order("updated_at", { ascending: false })
    .limit(100);

  if (program) query = query.eq("program", program);
  if (stage) query = query.eq("stage", stage);
  if (source) query = query.eq("source", source);
  if (campus) query = query.eq("campus", campus);
  if (temperature) query = query.eq("temperature", temperature);
  if (q) {
    const digits = q.replace(/\D/g, "");
    if (digits.length >= 4) {
      query = query.ilike("mobile_digits", `%${digits}%`);
    } else {
      query = query.ilike("name", `%${q}%`);
    }
  }

  const { data: leads } = await query;

  const selectCls = "rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm";

  return (
    <div className="space-y-4">
      <PageTitle
        title="লিড পরিচিতি"
        subtitle={`${leads?.length ?? 0}টি লিড দেখানো হচ্ছে`}
        action={
          writable ? (
            <Link href="/leads/new" className={btnPrimary}>
              ➕ নতুন লিড
            </Link>
          ) : undefined
        }
      />

      <Card>
        <form method="get" className="flex flex-wrap gap-2">
          <input
            name="q"
            defaultValue={q}
            placeholder="নাম বা মোবাইল দিয়ে খুঁজুন…"
            className="flex-1 min-w-40 rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <select name="program" defaultValue={program} className={selectCls}>
            <option value="">সব প্রোগ্রাম</option>
            {PROGRAMS.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          <select name="stage" defaultValue={stage} className={selectCls}>
            <option value="">সব স্টেজ</option>
            {STAGES.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
          <select name="source" defaultValue={source} className={selectCls}>
            <option value="">সব সোর্স</option>
            {SOURCES.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
          <select name="campus" defaultValue={campus} className={selectCls}>
            <option value="">সব ক্যাম্পাস</option>
            {CAMPUSES.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
          <select name="temperature" defaultValue={temperature} className={selectCls}>
            <option value="">সব তাপমাত্রা</option>
            <option value="hot">হট</option>
            <option value="warm">Warm</option>
            <option value="cold">Cold</option>
          </select>
          <button type="submit" className="bg-su-purple text-white font-bold rounded-xl px-4 py-2 text-sm">
            খুঁজুন
          </button>
          {(q || program || stage || source || campus || temperature) && (
            <Link href="/leads" className="text-sm text-su-purple font-semibold self-center">
              ফিল্টার মুছুন
            </Link>
          )}
        </form>
      </Card>

      {(leads ?? []).length === 0 ? (
        <Card>
          <EmptyState text="কোনো লিড পাওয়া যায়নি। নতুন লিড যোগ করুন বা CSV ইমপোর্ট করুন।" />
        </Card>
      ) : (
        <div className="space-y-2">
          {(leads ?? []).map((l) => (
            <Link key={l.id} href={`/leads/${l.id}`}>
              <Card className="hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold truncate">
                      {l.name}
                      {l.is_demo && <span className="ml-2 text-[10px] bg-slate-200 text-slate-600 rounded px-1.5 py-0.5">ডেমো</span>}
                    </p>
                    <p className="text-sm text-slate-600">
                      {l.mobile} • {l.program || "—"} • {SOURCE_LABELS[l.source as keyof typeof SOURCE_LABELS] ?? l.source}
                      {l.campus ? ` • ${CAMPUS_LABELS[l.campus as keyof typeof CAMPUS_LABELS] ?? l.campus}` : ""}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {l.owner_name ? `দায়িত্বে: ${l.owner_name}` : "দায়িত্বে: কেউ নেই"}
                      {l.next_followup_at ? ` • পরবর্তী ফলো-আপ: ${formatDateTimeBn(l.next_followup_at)}` : ""}
                      {l.last_contact_at ? ` • শেষ যোগাযোগ: ${formatDateTimeBn(l.last_contact_at)}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <Badge tone={l.stage === "admitted" ? "green" : l.stage === "rejected_lost" ? "red" : l.stage === "hot_call" ? "amber" : "purple"}>
                      {STAGE_LABELS[l.stage as keyof typeof STAGE_LABELS] ?? l.stage}
                    </Badge>
                    {l.temperature === "hot" && <Badge tone="red">🔥 হট</Badge>}
                  </div>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <p className="text-xs text-slate-400 text-center">
        সর্বোচ্চ ১০০টি লিড দেখানো হচ্ছে — আরও নির্দিষ্ট করতে ফিল্টার ব্যবহার করুন।
      </p>
    </div>
  );
}
