import { notFound } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, BackLink, inputCls, labelCls, btnPrimary, btnGhost } from "@/components/ui";
import { formatDateTimeBn, formatDateBn } from "@/lib/format";
import { STAGES, STAGE_LABELS, SOURCE_LABELS, CAMPUS_LABELS, LOST_REASONS } from "@/lib/constants";
import { addLeadNote, changeLeadStage, scheduleFollowup, markLeadAdmitted, handoverLead } from "../actions";

export const dynamic = "force-dynamic";

export default async function LeadDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireUser();
  const { id } = await params;
  const supabase = await createServerSupabase();

  const { data: lead } = await supabase.from("leads").select("*").eq("id", id).single();
  if (!lead) notFound();

  const { data: notes } = await supabase
    .from("lead_notes")
    .select("*")
    .eq("lead_id", id)
    .order("created_at", { ascending: false })
    .limit(50);

  const { data: visits } = await supabase
    .from("visits")
    .select("*")
    .eq("lead_id", id)
    .order("scheduled_for", { ascending: false })
    .limit(10);

  const { data: officers } = await supabase
    .from("profiles_public")
    .select("id, full_name, role")
    .in("role", ["officer", "coordinator", "super_admin"])
    .order("full_name");

  const writable = canWrite(session);
  const kindLabels: Record<string, string> = {
    call: "📞 কল",
    note: "📝 নোট",
    visit: "📍 ভিজিট",
    followup: "⏰ ফলো-আপ",
    system: "⚙️ সিস্টেম",
  };

  return (
    <div className="space-y-4">
      <BackLink href="/leads" label="লিড তালিকা" />
      <PageTitle
        title={lead.name}
        subtitle={`${lead.mobile} • ${lead.program || "—"} • ${lead.email || "ইমেইল নেই"}`}
      />

      <Card>
        <div className="flex flex-wrap gap-2 items-center">
          <Badge tone={lead.stage === "admitted" ? "green" : lead.stage === "rejected_lost" ? "red" : lead.stage === "hot_call" ? "amber" : "purple"}>
            {STAGE_LABELS[lead.stage as keyof typeof STAGE_LABELS] ?? lead.stage}
          </Badge>
          <Badge tone={lead.temperature === "hot" ? "red" : "slate"}>
            {lead.temperature === "hot" ? "🔥 হট" : lead.temperature === "warm" ? "Warm" : "Cold"}
          </Badge>
          <Badge tone="slate">{SOURCE_LABELS[lead.source as keyof typeof SOURCE_LABELS] ?? lead.source}</Badge>
          {lead.campus && <Badge tone="blue">{CAMPUS_LABELS[lead.campus as keyof typeof CAMPUS_LABELS] ?? lead.campus}</Badge>}
          {lead.is_demo && <Badge tone="slate">ডেমো লিড</Badge>}
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 mt-3 text-sm">
          <div><dt className="text-slate-500">দায়িত্বে</dt><dd className="font-semibold">{lead.owner_name || "কেউ নেই"}</dd></div>
          <div><dt className="text-slate-500">লেভেল</dt><dd className="font-semibold">{lead.program_level}</dd></div>
          <div><dt className="text-slate-500">শেষ যোগাযোগ</dt><dd className="font-semibold">{lead.last_contact_at ? formatDateTimeBn(lead.last_contact_at) : "—"}</dd></div>
          <div><dt className="text-slate-500">পরবর্তী ফলো-আপ</dt><dd className="font-semibold">{lead.next_followup_at ? formatDateTimeBn(lead.next_followup_at) : "—"}</dd></div>
          {lead.lost_reason && (
            <div><dt className="text-slate-500">হারানোর কারণ</dt><dd className="font-semibold">{lead.lost_reason}</dd></div>
          )}
          <div><dt className="text-slate-500">রি-এনকোয়ারি</dt><dd className="font-semibold">{lead.re_enquiry_count} বার</dd></div>
        </dl>
        <div className="mt-3">
          <a href={`tel:${lead.mobile}`} className={btnPrimary}>📞 কল করুন</a>
        </div>
      </Card>

      {writable && (
        <>
          <Card>
            <h2 className="font-bold mb-3">স্টেজ পরিবর্তন</h2>
            <form action={changeLeadStage} className="flex flex-wrap gap-2 items-end">
              <input type="hidden" name="lead_id" value={lead.id} />
              <select name="stage" defaultValue={lead.stage} className={inputCls + " !w-auto flex-1 min-w-40"}>
                {STAGES.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
              <select name="lost_reason" className={inputCls + " !w-auto flex-1 min-w-40"} defaultValue={lead.lost_reason ?? ""}>
                <option value="">হারানোর কারণ (যদি হারানো হয়)</option>
                {LOST_REASONS.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
              <button type="submit" className={btnPrimary}>পরিবর্তন করুন</button>
            </form>
          </Card>

          <Card>
            <h2 className="font-bold mb-3">পরবর্তী ফলো-আপ নির্ধারণ</h2>
            <form action={scheduleFollowup} className="flex flex-wrap gap-2 items-end">
              <input type="hidden" name="lead_id" value={lead.id} />
              <input type="datetime-local" name="next_followup_at" required className={inputCls + " !w-auto flex-1 min-w-48"} />
              <button type="submit" className={btnPrimary}>নির্ধারণ করুন</button>
            </form>
          </Card>

          {lead.stage !== "admitted" && (
            <Card>
              <h2 className="font-bold mb-3">ভর্তি সম্পন্ন করুন</h2>
              <form action={markLeadAdmitted} className="flex flex-wrap gap-2 items-end">
                <input type="hidden" name="lead_id" value={lead.id} />
                <div className="flex-1 min-w-32">
                  <label className={labelCls} htmlFor="fee">ভর্তি ফি (৳)</label>
                  <input id="fee" name="fee" type="number" defaultValue={12500} className={inputCls} />
                </div>
                <div className="flex-1 min-w-32">
                  <label className={labelCls} htmlFor="type">ধরন</label>
                  <select id="type" name="type" className={inputCls}>
                    <option value="fresh">Fresh</option>
                    <option value="referral">Referral</option>
                  </select>
                </div>
                <div className="flex-1 min-w-32">
                  <label className={labelCls} htmlFor="referred_by">রেফারার (যদি থাকে)</label>
                  <input id="referred_by" name="referred_by" placeholder="নাম" className={inputCls} />
                </div>
                <div className="flex-1 min-w-32">
                  <label className={labelCls} htmlFor="su_id">SU ID</label>
                  <input id="su_id" name="su_id" placeholder="SU-..." className={inputCls} />
                </div>
                <button type="submit" className="bg-green-600 text-white font-bold rounded-xl px-4 py-3">🎓 ভর্তি সম্পন্ন</button>
              </form>
            </Card>
          )}

          <Card>
            <h2 className="font-bold mb-3">হ্যান্ডওভার</h2>
            <form action={handoverLead} className="flex flex-wrap gap-2 items-end">
              <input type="hidden" name="lead_id" value={lead.id} />
              <select name="to_officer_id" className={inputCls + " !w-auto flex-1 min-w-48"} defaultValue="">
                <option value="">অফিসার বাছুন…</option>
                {(officers ?? []).map((o) => (
                  <option key={o.id} value={o.id}>{o.full_name}</option>
                ))}
              </select>
              <button type="submit" className={btnGhost}>হ্যান্ডওভার করুন</button>
            </form>
            <p className="text-xs text-slate-500 mt-2">
              হ্যান্ডওভার করলে লিডটি নতুন অফিসারের দায়িত্বে যাবে এবং হ্যান্ডওভার তালিকায় “To Call” হিসেবে থাকবে।
            </p>
          </Card>
        </>
      )}

      <Card>
        <h2 className="font-bold mb-3">কল / নোট যোগ করুন</h2>
        {writable ? (
          <form action={addLeadNote} className="space-y-3">
            <input type="hidden" name="lead_id" value={lead.id} />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls} htmlFor="kind">ধরন</label>
                <select id="kind" name="kind" className={inputCls}>
                  <option value="call">কল</option>
                  <option value="note">নোট</option>
                  <option value="visit">ভিজিট</option>
                  <option value="followup">ফলো-আপ</option>
                </select>
              </div>
              <div>
                <label className={labelCls} htmlFor="outcome">ফলাফল (কলের ক্ষেত্রে)</label>
                <select id="outcome" name="outcome" className={inputCls}>
                  <option value="">—</option>
                  <option value="connected">Connected</option>
                  <option value="not_reachable">Not reachable</option>
                  <option value="busy">Busy</option>
                  <option value="interested">Interested</option>
                  <option value="not_interested">Not interested</option>
                </select>
              </div>
            </div>
            <div>
              <label className={labelCls} htmlFor="body">বিবরণ *</label>
              <textarea id="body" name="body" required rows={3} placeholder="কথোপকথনের সারাংশ লিখুন…" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="note_followup">পরবর্তী ফলো-আপ (ঐচ্ছিক)</label>
              <input id="note_followup" name="next_followup_at" type="datetime-local" className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>নোট যোগ করুন</button>
          </form>
        ) : (
          <p className="text-sm text-slate-500">Viewer শুধু দেখতে পারেন।</p>
        )}
      </Card>

      <Card>
        <h2 className="font-bold mb-2">কল / নোট ইতিহাস ({notes?.length ?? 0})</h2>
        {(notes ?? []).length === 0 ? (
          <EmptyState text="এখনো কোনো কল/নোট নেই।" />
        ) : (
          <ul className="divide-y">
            {(notes ?? []).map((n) => (
              <li key={n.id} className="py-2.5 text-sm">
                <div className="flex justify-between gap-2">
                  <span className="font-semibold">{kindLabels[n.kind] ?? n.kind} — {n.author_name}</span>
                  <span className="text-xs text-slate-500 shrink-0">{formatDateTimeBn(n.created_at)}</span>
                </div>
                <p className="text-slate-700 mt-0.5">{n.body}</p>
                {n.outcome && <p className="text-xs text-slate-500">ফলাফল: {n.outcome}</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h2 className="font-bold mb-2">ভিজিট ({visits?.length ?? 0})</h2>
        {(visits ?? []).length === 0 ? (
          <EmptyState text="এই লিডের কোনো ভিজিট নেই।" />
        ) : (
          <ul className="divide-y">
            {(visits ?? []).map((v) => (
              <li key={v.id} className="py-2 text-sm flex justify-between gap-2">
                <span>
                  {formatDateBn(v.scheduled_for.slice(0, 10))} • {v.campus}
                  <span className="block text-xs text-slate-500">{v.notes || "—"}</span>
                </span>
                <Badge tone={v.status === "visited" ? "green" : "purple"}>{v.status}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
