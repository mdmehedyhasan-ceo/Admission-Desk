import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, StatCard, Badge, EmptyState } from "@/components/ui";
import { formatDateTimeBn, formatDateBn } from "@/lib/format";
import { STAGE_LABELS, SOURCE_LABELS, MONTHLY_ADMISSION_TARGET } from "@/lib/constants";
import type { DeskStats, Lead } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function DeskPage() {
  const session = await requireUser();
  const supabase = await createServerSupabase();
  const today = new Date().toISOString().slice(0, 10);

  const { data: statsRaw } = await supabase.rpc("desk_stats", { p_user: session.authId });
  const stats = (statsRaw ?? {}) as DeskStats;

  const base = supabase
    .from("leads")
    .select("id, name, mobile, program, stage, source, temperature, next_followup_at, last_contact_at")
    .eq("owner_id", session.authId)
    .not("stage", "in", '("admitted","rejected_lost")');

  const { data: todayLeads } = await base
    .not("next_followup_at", "is", null)
    .gte("next_followup_at", today + "T00:00:00")
    .lt("next_followup_at", today + "T23:59:59")
    .order("next_followup_at")
    .limit(20);

  const { data: overdueLeads } = await supabase
    .from("leads")
    .select("id, name, mobile, program, stage, source, temperature, next_followup_at, last_contact_at")
    .eq("owner_id", session.authId)
    .not("next_followup_at", "is", null)
    .lt("next_followup_at", today)
    .not("stage", "in", '("admitted","rejected_lost")')
    .order("next_followup_at")
    .limit(20);

  const { data: hotLeads } = await supabase
    .from("leads")
    .select("id, name, mobile, program, stage, source, temperature, next_followup_at, last_contact_at")
    .eq("owner_id", session.authId)
    .eq("temperature", "hot")
    .not("stage", "in", '("admitted","rejected_lost")')
    .order("updated_at", { ascending: false })
    .limit(20);

  const { data: myHandovers } = await supabase
    .from("handovers")
    .select("*")
    .eq("to_officer_id", session.authId)
    .eq("status", "to_call")
    .order("handed_at", { ascending: false })
    .limit(10);

  const { data: myVisits } = await supabase
    .from("visits")
    .select("*")
    .eq("assigned_officer_id", session.authId)
    .in("status", ["upcoming", "due"])
    .order("scheduled_for")
    .limit(10);

  const leadRow = (l: Lead) => (
    <li key={l.id} className="py-2.5 flex items-center justify-between gap-2">
      <div className="min-w-0">
        <Link href={`/leads/${l.id}`} className="font-semibold hover:text-su-purple truncate block">
          {l.name}
        </Link>
        <span className="block text-xs text-slate-500">
          {l.program} • {STAGE_LABELS[l.stage]} • {SOURCE_LABELS[l.source]}
          {l.next_followup_at ? ` • ফলো-আপ: ${formatDateTimeBn(l.next_followup_at)}` : ""}
        </span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {l.temperature === "hot" && <Badge tone="red">হট</Badge>}
        <a href={`tel:${l.mobile}`} className="bg-su-light text-su-purple font-bold text-sm rounded-full px-3 py-1.5">
          📞 কল
        </a>
      </div>
    </li>
  );

  return (
    <div className="space-y-4">
      <PageTitle
        title="আমার ডেস্ক"
        subtitle={`আজ ${formatDateBn(today)} — আপনার ফলো-আপ ও কাজ`}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="আজকের ফলো-আপ" value={String(stats.today_followups ?? 0)} />
        <StatCard label="ওভারডিউ ফলো-আপ" value={String(stats.overdue_followups ?? 0)} tone="red" />
        <StatCard label="হট লিড" value={String(stats.hot_leads ?? 0)} tone="amber" />
        <StatCard
          label="এ মাসের ভর্তি"
          value={`${stats.month_admissions ?? 0} / ${MONTHLY_ADMISSION_TARGET}`}
          tone="green"
          sub={`কথোপকথন ${stats.month_conversations ?? 0} • কল ${stats.month_contacts ?? 0}`}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Card className="!p-3">
          <p className="text-sm font-semibold">বাকি কল: {stats.pending_calls ?? 0}</p>
        </Card>
        <Card className="!p-3">
          <p className="text-sm font-semibold">বাকি ভিজিট: {stats.pending_visits ?? 0}</p>
        </Card>
      </div>

      <Card>
        <h2 className="font-bold mb-1">⏰ আজকের ফলো-আপ ({todayLeads?.length ?? 0})</h2>
        {(todayLeads ?? []).length === 0 ? (
          <EmptyState text="আজ কোনো ফলো-আপ নির্ধারিত নেই।" />
        ) : (
          <ul className="divide-y">{(todayLeads as Lead[]).map(leadRow)}</ul>
        )}
      </Card>

      <Card>
        <h2 className="font-bold mb-1">🔴 ওভারডিউ ফলো-আপ ({overdueLeads?.length ?? 0})</h2>
        {(overdueLeads ?? []).length === 0 ? (
          <EmptyState text="কোনো ওভারডিউ ফলো-আপ নেই — দারুণ!" />
        ) : (
          <ul className="divide-y">{(overdueLeads as Lead[]).map(leadRow)}</ul>
        )}
      </Card>

      <Card>
        <h2 className="font-bold mb-1">🔥 হট লিড ({hotLeads?.length ?? 0})</h2>
        {(hotLeads ?? []).length === 0 ? (
          <EmptyState text="কোনো হট লিড নেই।" />
        ) : (
          <ul className="divide-y">{(hotLeads as Lead[]).map(leadRow)}</ul>
        )}
      </Card>

      <div className="grid lg:grid-cols-2 gap-4">
        <Card>
          <h2 className="font-bold mb-1">🔄 হ্যান্ডওভার — কল করতে হবে ({myHandovers?.length ?? 0})</h2>
          {(myHandovers ?? []).length === 0 ? (
            <EmptyState text="কোনো হ্যান্ডওভার নেই।" />
          ) : (
            <ul className="divide-y">
              {(myHandovers ?? []).map((h) => (
                <li key={h.id} className="py-2 text-sm">
                  <Link href={`/leads/${h.lead_id}`} className="font-semibold hover:text-su-purple">
                    {h.lead_name}
                  </Link>
                  <span className="block text-xs text-slate-500">
                    {h.program} • থেকে: {h.from_officer} • {formatDateTimeBn(h.handed_at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <h2 className="font-bold mb-1">📍 আমার আসন্ন ভিজিট ({myVisits?.length ?? 0})</h2>
          {(myVisits ?? []).length === 0 ? (
            <EmptyState text="কোনো আসন্ন ভিজিট নেই।" />
          ) : (
            <ul className="divide-y">
              {(myVisits ?? []).map((v) => (
                <li key={v.id} className="py-2 text-sm flex justify-between gap-2">
                  <span>
                    {v.lead_name}
                    <span className="block text-xs text-slate-500">
                      {v.campus} • {formatDateTimeBn(v.scheduled_for)}
                    </span>
                  </span>
                  <Badge tone="purple">{v.status}</Badge>
                </li>
              ))}
            </ul>
          )}
          <Link href="/visits" className="text-sm text-su-purple font-semibold">সব ভিজিট →</Link>
        </Card>
      </div>
    </div>
  );
}
