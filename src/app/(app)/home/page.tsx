import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, StatCard, Badge, EmptyState } from "@/components/ui";
import { formatDateBn, formatDateTimeBn } from "@/lib/format";
import { STAGE_LABELS, SOURCE_LABELS } from "@/lib/constants";
import type { DashboardStats } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await requireUser();
  const supabase = await createServerSupabase();
  const today = new Date().toISOString().slice(0, 10);
  const month = today.slice(0, 7);

  const { data: statsRaw } = await supabase.rpc("dashboard_stats");
  const stats = (statsRaw ?? {}) as DashboardStats;

  // On leave today
  const { data: onLeave } = await supabase
    .from("leaves")
    .select("user_name, leave_type")
    .eq("status", "approved")
    .lte("start_date", today)
    .gte("end_date", today)
    .limit(10);

  // Birthdays this month (profiles with dob)
  const { data: birthdayProfiles } = await supabase
    .from("profiles")
    .select("full_name, dob")
    .not("dob", "is", null);

  const birthdays = (birthdayProfiles ?? []).filter((p) => {
    const d = new Date(p.dob as string);
    return String(d.getMonth() + 1).padStart(2, "0") === month.slice(5, 7);
  });

  // My shift today + this week
  const { data: myShifts } = await supabase
    .from("shifts")
    .select("*")
    .eq("user_id", session.authId)
    .gte("shift_date", today)
    .order("shift_date")
    .limit(7);

  // Latest notices
  const { data: notices } = await supabase
    .from("notices")
    .select("*")
    .order("published_at", { ascending: false })
    .limit(5);

  // Upcoming holidays
  const { data: holidays } = await supabase
    .from("holidays")
    .select("*")
    .gte("holiday_date", today)
    .order("holiday_date")
    .limit(4);

  // Overdue follow-ups (top 5)
  const { data: overdue } = await supabase
    .from("leads")
    .select("id, name, mobile, program, stage, next_followup_at")
    .not("next_followup_at", "is", null)
    .lt("next_followup_at", today)
    .not("stage", "in", '("admitted","rejected_lost")')
    .order("next_followup_at")
    .limit(5);

  // Hot leads (top 5)
  const { data: hot } = await supabase
    .from("leads")
    .select("id, name, mobile, program, stage, source")
    .eq("temperature", "hot")
    .not("stage", "in", '("admitted","rejected_lost")')
    .order("updated_at", { ascending: false })
    .limit(5);

  // Today's visits
  const { data: visitsToday } = await supabase
    .from("visits")
    .select("id, lead_name, campus, scheduled_for, status")
    .gte("scheduled_for", today + "T00:00:00")
    .lt("scheduled_for", today + "T23:59:59")
    .order("scheduled_for")
    .limit(5);

  // Open tasks assigned to me
  const { data: myTasks } = await supabase
    .from("tasks")
    .select("id, code, title, status, priority, due_date")
    .eq("assigned_to", session.authId)
    .neq("status", "completed")
    .order("due_date")
    .limit(5);

  // Open tickets
  const { data: tickets } = await supabase
    .from("tickets")
    .select("id, title, status, priority")
    .in("status", ["open", "pending"])
    .order("created_at", { ascending: false })
    .limit(5);

  return (
    <div className="space-y-4">
      <PageTitle
        title="ড্যাশবোর্ড"
        subtitle={`${formatDateBn(new Date().toISOString().slice(0, 10))} — সোনারগাঁও ইউনিভার্সিটি`}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="মোট লিড" value={String(stats.total_leads ?? 0)} sub={`এ মাসে +${stats.new_leads_month ?? 0}`} />
        <StatCard label="ওভারডিউ ফলো-আপ" value={String(stats.overdue_followups ?? 0)} tone="red" sub="আজই কল করুন" />
        <StatCard label="হট লিড" value={String(stats.hot_leads ?? 0)} tone="amber" />
        <StatCard label="এ মাসের ভর্তি" value={String(stats.admissions_month ?? 0)} tone="green" sub={`লক্ষ্য ${64}`} />
        <StatCard label="ভিজিট নির্ধারিত" value={String(stats.visits_scheduled ?? 0)} />
        <StatCard label="সক্রিয় সিট বুকিং" value={String(stats.seat_bookings_active ?? 0)} />
        <StatCard label="হারানো লিড" value={String(stats.lost_leads_total ?? 0)} tone="slate" />
        <StatCard label="আজ ছুটিতে" value={String(onLeave?.length ?? 0)} sub={(onLeave ?? []).map((l) => l.user_name).join(", ") || "কেউ নেই"} tone="slate" />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        {/* Shift schedule */}
        <Card>
          <h2 className="font-bold mb-2">🗓️ আমার শিফট (এই সপ্তাহ)</h2>
          {(myShifts ?? []).length === 0 ? (
            <EmptyState text="এই সপ্তাহের কোনো শিফট নির্ধারিত নেই।" />
          ) : (
            <ul className="divide-y">
              {(myShifts ?? []).map((s) => (
                <li key={s.id} className="py-2 flex justify-between text-sm">
                  <span>
                    {formatDateBn(s.shift_date)}
                    <span className="block text-slate-500">{s.shift_type}</span>
                  </span>
                  <span className="text-slate-600">
                    {s.start_time ? `${s.start_time.slice(0, 5)} – ${s.end_time?.slice(0, 5) ?? ""}` : "—"}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/hr/shifts" className="text-sm text-su-purple font-semibold">সব শিফট দেখুন →</Link>
        </Card>

        {/* Birthdays */}
        <Card>
          <h2 className="font-bold mb-2">🎂 এ মাসের জন্মদিন</h2>
          {birthdays.length === 0 ? (
            <EmptyState text="এ মাসে কারো জন্মদিন নেই।" />
          ) : (
            <ul className="divide-y">
              {birthdays.map((p) => (
                <li key={p.full_name} className="py-2 text-sm flex justify-between">
                  <span>{p.full_name}</span>
                  <span className="text-slate-500">
                    {new Date(p.dob as string).getDate()} তারিখ
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* On leave today */}
        <Card>
          <h2 className="font-bold mb-2">🏖️ আজ ছুটিতে</h2>
          {(onLeave ?? []).length === 0 ? (
            <EmptyState text="আজ কেউ ছুটিতে নেই।" />
          ) : (
            <ul className="divide-y">
              {(onLeave ?? []).map((l, i) => (
                <li key={i} className="py-2 text-sm flex justify-between">
                  <span>{l.user_name}</span>
                  <Badge tone="amber">{l.leave_type}</Badge>
                </li>
              ))}
            </ul>
          )}
          <Link href="/hr/leaves" className="text-sm text-su-purple font-semibold">ছুটির তালিকা →</Link>
        </Card>

        {/* Notices */}
        <Card>
          <h2 className="font-bold mb-2">📌 নোটিশ বোর্ড</h2>
          {(notices ?? []).length === 0 ? (
            <EmptyState text="কোনো নোটিশ নেই।" />
          ) : (
            <ul className="divide-y">
              {(notices ?? []).map((n) => (
                <li key={n.id} className="py-2 text-sm">
                  <Link href="/work/notices" className="font-semibold hover:text-su-purple">
                    {n.is_urgent ? "🔴 " : ""}
                    {n.title}
                  </Link>
                  <span className="block text-slate-500 text-xs">
                    {n.category} • {formatDateTimeBn(n.published_at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/work/notices" className="text-sm text-su-purple font-semibold">সব নোটিশ →</Link>
        </Card>

        {/* Overdue follow-ups */}
        <Card>
          <h2 className="font-bold mb-2">⏰ ওভারডিউ ফলো-আপ</h2>
          {(overdue ?? []).length === 0 ? (
            <EmptyState text="কোনো ওভারডিউ ফলো-আপ নেই।" />
          ) : (
            <ul className="divide-y">
              {(overdue ?? []).map((l) => (
                <li key={l.id} className="py-2 text-sm">
                  <Link href={`/leads/${l.id}`} className="font-semibold hover:text-su-purple">
                    {l.name}
                  </Link>
                  <span className="block text-slate-500 text-xs">
                    {l.program} • {STAGE_LABELS[l.stage as keyof typeof STAGE_LABELS] ?? l.stage} •{" "}
                    {l.next_followup_at ? formatDateTimeBn(l.next_followup_at) : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/desk" className="text-sm text-su-purple font-semibold">আমার ডেস্ক →</Link>
        </Card>

        {/* Hot leads */}
        <Card>
          <h2 className="font-bold mb-2">🔥 হট লিড</h2>
          {(hot ?? []).length === 0 ? (
            <EmptyState text="কোনো হট লিড নেই।" />
          ) : (
            <ul className="divide-y">
              {(hot ?? []).map((l) => (
                <li key={l.id} className="py-2 text-sm">
                  <Link href={`/leads/${l.id}`} className="font-semibold hover:text-su-purple">
                    {l.name}
                  </Link>
                  <span className="block text-slate-500 text-xs">
                    {l.program} • {SOURCE_LABELS[l.source as keyof typeof SOURCE_LABELS] ?? l.source}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/leads?temperature=hot" className="text-sm text-su-purple font-semibold">সব হট লিড →</Link>
        </Card>

        {/* Visits today */}
        <Card>
          <h2 className="font-bold mb-2">📍 আজকের ভিজিট</h2>
          {(visitsToday ?? []).length === 0 ? (
            <EmptyState text="আজ কোনো ভিজিট নির্ধারিত নেই।" />
          ) : (
            <ul className="divide-y">
              {(visitsToday ?? []).map((v) => (
                <li key={v.id} className="py-2 text-sm flex justify-between">
                  <span>
                    {v.lead_name}
                    <span className="block text-slate-500 text-xs">{v.campus}</span>
                  </span>
                  <Badge tone={v.status === "visited" ? "green" : "purple"}>{v.status}</Badge>
                </li>
              ))}
            </ul>
          )}
          <Link href="/visits" className="text-sm text-su-purple font-semibold">সব ভিজিট →</Link>
        </Card>

        {/* My open tasks */}
        <Card>
          <h2 className="font-bold mb-2">✔️ আমার খোলা টাস্ক</h2>
          {(myTasks ?? []).length === 0 ? (
            <EmptyState text="কোনো খোলা টাস্ক নেই।" />
          ) : (
            <ul className="divide-y">
              {(myTasks ?? []).map((t) => (
                <li key={t.id} className="py-2 text-sm">
                  <Link href="/work/tasks" className="font-semibold hover:text-su-purple">
                    {t.title}
                  </Link>
                  <span className="block text-slate-500 text-xs">
                    {t.code} • {t.priority} • {t.due_date ? formatDateBn(t.due_date) : "তারিখ নেই"}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/work/tasks" className="text-sm text-su-purple font-semibold">সব টাস্ক →</Link>
        </Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        {/* Holidays */}
        <Card>
          <h2 className="font-bold mb-2">🎉 আসন্ন ছুটির দিন</h2>
          {(holidays ?? []).length === 0 ? (
            <EmptyState text="কোনো আসন্ন ছুটির দিন নেই।" />
          ) : (
            <ul className="divide-y">
              {(holidays ?? []).map((h) => (
                <li key={h.id} className="py-2 text-sm flex justify-between">
                  <span>{h.name}</span>
                  <span className="text-slate-500">{formatDateBn(h.holiday_date)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Open tickets */}
        <Card>
          <h2 className="font-bold mb-2">🎫 খোলা টিকিট</h2>
          {(tickets ?? []).length === 0 ? (
            <EmptyState text="কোনো খোলা টিকিট নেই।" />
          ) : (
            <ul className="divide-y">
              {(tickets ?? []).map((t) => (
                <li key={t.id} className="py-2 text-sm flex justify-between gap-2">
                  <span>{t.title}</span>
                  <Badge tone={t.priority === "high" ? "red" : "amber"}>{t.status}</Badge>
                </li>
              ))}
            </ul>
          )}
          <Link href="/work/tickets" className="text-sm text-su-purple font-semibold">সব টিকিট →</Link>
        </Card>
      </div>

    </div>
  );
}
