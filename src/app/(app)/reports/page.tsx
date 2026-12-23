import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState } from "@/components/ui";
import { formatDateBn, formatDateTimeBn } from "@/lib/format";
import { TASK_STATUS_LABELS, ATTENDANCE_LABELS, LEAVE_TYPE_LABELS } from "@/lib/constants";

export const dynamic = "force-dynamic";

const TABS = [
  { value: "tasks", label: "টাস্ক রিপোর্ট" },
  { value: "timelogs", label: "টাইম লগ রিপোর্ট" },
  { value: "leaves", label: "ছুটির রিপোর্ট" },
  { value: "attendance", label: "উপস্থিতি রিপোর্ট" },
  { value: "work", label: "কাজের রিপোর্ট / স্কোর" },
] as const;

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const tab = (params.tab ?? "tasks") as (typeof TABS)[number]["value"];
  const month = params.month ?? new Date().toISOString().slice(0, 7);
  const supabase = await createServerSupabase();
  const monthStart = month + "-01";
  const monthEnd = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)
    .toISOString()
    .slice(0, 10);

  return (
    <div className="space-y-4">
      <PageTitle title="রিপোর্ট" subtitle={`${month} মাসের রিপোর্ট`} />

      <Card>
        <div className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <Link
              key={t.value}
              href={`/reports?tab=${t.value}&month=${month}`}
              className={`text-sm font-semibold rounded-full px-3 py-1.5 ${tab === t.value ? "bg-su-purple text-white" : "bg-slate-100"}`}
            >
              {t.label}
            </Link>
          ))}
        </div>
        <form method="get" className="mt-3 flex gap-2 items-center">
          <input type="hidden" name="tab" value={tab} />
          <label className="text-sm font-semibold" htmlFor="month">মাস</label>
          <input id="month" name="month" type="month" defaultValue={month} className="rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm" />
          <button type="submit" className="bg-su-purple text-white font-bold rounded-xl px-3 py-2 text-sm">দেখুন</button>
        </form>
      </Card>

      {tab === "tasks" && <TaskReport supabase={supabase} monthStart={monthStart} monthEnd={monthEnd} />}
      {tab === "timelogs" && <TimeLogReport supabase={supabase} monthStart={monthStart} monthEnd={monthEnd} />}
      {tab === "leaves" && <LeaveReport supabase={supabase} monthStart={monthStart} monthEnd={monthEnd} />}
      {tab === "attendance" && <AttendanceReport supabase={supabase} monthStart={monthStart} monthEnd={monthEnd} />}
      {tab === "work" && <WorkReport supabase={supabase} monthStart={monthStart} monthEnd={monthEnd} />}
    </div>
  );
}

type SB = Awaited<ReturnType<typeof createServerSupabase>>;

async function TaskReport({ supabase, monthStart, monthEnd }: { supabase: SB; monthStart: string; monthEnd: string }) {
  const { data: tasks } = await supabase
    .from("tasks")
    .select("*")
    .gte("created_at", monthStart)
    .lte("created_at", monthEnd + "T23:59:59")
    .order("created_at", { ascending: false })
    .limit(200);

  const byStatus: Record<string, number> = {};
  (tasks ?? []).forEach((t) => { byStatus[t.status] = (byStatus[t.status] ?? 0) + 1; });
  const byPerson: Record<string, { total: number; done: number }> = {};
  (tasks ?? []).forEach((t) => {
    const p = t.assigned_to_name || "—";
    byPerson[p] ??= { total: 0, done: 0 };
    byPerson[p].total++;
    if (t.status === "completed") byPerson[p].done++;
  });

  return (
    <div className="space-y-4">
      <Card>
        <h2 className="font-bold mb-2">স্ট্যাটাস অনুযায়ী ({tasks?.length ?? 0}টি টাস্ক)</h2>
        <div className="flex flex-wrap gap-2">
          {Object.entries(byStatus).map(([s, c]) => (
            <Badge key={s} tone={s === "completed" ? "green" : "slate"}>{TASK_STATUS_LABELS[s] ?? s}: {c}</Badge>
          ))}
          {Object.keys(byStatus).length === 0 && <EmptyState text="এই মাসে কোনো টাস্ক নেই।" />}
        </div>
      </Card>
      <Card>
        <h2 className="font-bold mb-2">অফিসার অনুযায়ী</h2>
        {Object.keys(byPerson).length === 0 ? (
          <EmptyState text="কোনো টাস্ক নেই।" />
        ) : (
          <ul className="divide-y">
            {Object.entries(byPerson)
              .sort((a, b) => b[1].done - a[1].done)
              .map(([p, v]) => (
                <li key={p} className="py-2 text-sm flex justify-between">
                  <span>{p}</span>
                  <span className="font-bold">{v.done} / {v.total} সম্পন্ন</span>
                </li>
              ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

async function TimeLogReport({ supabase, monthStart, monthEnd }: { supabase: SB; monthStart: string; monthEnd: string }) {
  const { data: logs } = await supabase
    .from("timelogs")
    .select("*")
    .gte("start_at", monthStart)
    .lte("start_at", monthEnd + "T23:59:59")
    .order("start_at", { ascending: false })
    .limit(300);

  const byPerson: Record<string, number> = {};
  (logs ?? []).forEach((l) => {
    byPerson[l.user_name] = (byPerson[l.user_name] ?? 0) + (Number(l.hours) || 0);
  });
  const total = Object.values(byPerson).reduce((a, b) => a + b, 0);

  return (
    <div className="space-y-4">
      <Card>
        <h2 className="font-bold mb-2">মোট লগ করা সময়: {total.toFixed(1)} ঘণ্টা ({logs?.length ?? 0}টি লগ)</h2>
        {Object.keys(byPerson).length === 0 ? (
          <EmptyState text="এই মাসে কোনো টাইম লগ নেই।" />
        ) : (
          <ul className="divide-y">
            {Object.entries(byPerson)
              .sort((a, b) => b[1] - a[1])
              .map(([p, h]) => (
                <li key={p} className="py-2 text-sm flex justify-between">
                  <span>{p}</span>
                  <span className="font-bold">{h.toFixed(1)} ঘণ্টা</span>
                </li>
              ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

async function LeaveReport({ supabase, monthStart, monthEnd }: { supabase: SB; monthStart: string; monthEnd: string }) {
  const { data: leaves } = await supabase
    .from("leaves")
    .select("*")
    .gte("start_date", monthStart)
    .lte("start_date", monthEnd)
    .order("start_date", { ascending: false })
    .limit(200);

  const byPerson: Record<string, { days: number; approved: number }> = {};
  (leaves ?? []).forEach((l) => {
    byPerson[l.user_name] ??= { days: 0, approved: 0 };
    byPerson[l.user_name].days += l.days;
    if (l.status === "approved") byPerson[l.user_name].approved += l.days;
  });

  return (
    <div className="space-y-4">
      <Card>
        <h2 className="font-bold mb-2">কর্মী অনুযায়ী ছুটি ({leaves?.length ?? 0}টি আবেদন)</h2>
        {Object.keys(byPerson).length === 0 ? (
          <EmptyState text="এই মাসে কোনো ছুটির আবেদন নেই।" />
        ) : (
          <ul className="divide-y">
            {Object.entries(byPerson).map(([p, v]) => (
              <li key={p} className="py-2 text-sm flex justify-between">
                <span>{p}</span>
                <span className="font-bold">{v.approved} / {v.days} দিন অনুমোদিত</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card>
        <h2 className="font-bold mb-2">বিস্তারিত</h2>
        {(leaves ?? []).length === 0 ? (
          <EmptyState text="কোনো আবেদন নেই।" />
        ) : (
          <ul className="divide-y">
            {(leaves ?? []).map((l) => (
              <li key={l.id} className="py-2 text-sm flex justify-between gap-2">
                <span>
                  {l.user_name} — {LEAVE_TYPE_LABELS[l.leave_type] ?? l.leave_type} ({l.days} দিন)
                  <span className="block text-xs text-slate-500">{formatDateBn(l.start_date)} → {formatDateBn(l.end_date)}</span>
                </span>
                <Badge tone={l.status === "approved" ? "green" : l.status === "rejected" ? "red" : "amber"}>{l.status}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

async function AttendanceReport({ supabase, monthStart, monthEnd }: { supabase: SB; monthStart: string; monthEnd: string }) {
  const { data: rows } = await supabase
    .from("attendance")
    .select("*")
    .gte("att_date", monthStart)
    .lte("att_date", monthEnd)
    .limit(500);

  const byPerson: Record<string, Record<string, number>> = {};
  (rows ?? []).forEach((r) => {
    byPerson[r.user_name] ??= {};
    byPerson[r.user_name][r.status] = (byPerson[r.user_name][r.status] ?? 0) + 1;
  });

  return (
    <Card>
      <h2 className="font-bold mb-2">কর্মী অনুযায়ী উপস্থিতি ({rows?.length ?? 0}টি রেকর্ড)</h2>
      {Object.keys(byPerson).length === 0 ? (
        <EmptyState text="এই মাসে কোনো উপস্থিতি রেকর্ড নেই।" />
      ) : (
        <ul className="divide-y">
          {Object.entries(byPerson).map(([p, c]) => (
            <li key={p} className="py-2 text-sm">
              <p className="font-semibold">{p}</p>
              <div className="flex flex-wrap gap-1.5 mt-1">
                {Object.entries(c).map(([s, n]) => (
                  <Badge key={s} tone={s === "present" ? "green" : s === "late" ? "amber" : s === "absent" ? "red" : "slate"}>
                    {ATTENDANCE_LABELS[s] ?? s}: {n}
                  </Badge>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

async function WorkReport({ supabase, monthStart, monthEnd }: { supabase: SB; monthStart: string; monthEnd: string }) {
  const { data: board } = await supabase.rpc("leaderboard");
  const rows = (board ?? []) as { officer_id: string; officer_name: string; admissions: number; contacts: number; visits: number }[];

  const { data: tasks } = await supabase
    .from("tasks")
    .select("assigned_to_name, status")
    .gte("created_at", monthStart)
    .lte("created_at", monthEnd + "T23:59:59")
    .limit(500);

  const taskScore: Record<string, { total: number; done: number }> = {};
  (tasks ?? []).forEach((t) => {
    const p = t.assigned_to_name || "—";
    taskScore[p] ??= { total: 0, done: 0 };
    taskScore[p].total++;
    if (t.status === "completed") taskScore[p].done++;
  });

  return (
    <div className="space-y-4">
      <Card>
        <h2 className="font-bold mb-2">কাজের স্কোর — ভর্তি + কল + ভিজিট (এ মাস)</h2>
        {rows.length === 0 ? (
          <EmptyState text="কোনো পরিসংখ্যান নেই।" />
        ) : (
          <ol className="divide-y">
            {rows.map((r, i) => (
              <li key={r.officer_id} className="py-2.5 flex items-center gap-3 text-sm">
                <span className="w-7 h-7 shrink-0 rounded-full bg-su-light text-su-purple font-bold flex items-center justify-center">{i + 1}</span>
                <span className="flex-1 min-w-0">
                  <span className="font-semibold block truncate">{r.officer_name}</span>
                  <span className="text-xs text-slate-500">কল {r.contacts} • ভিজিট {r.visits} • টাস্ক {taskScore[r.officer_name]?.done ?? 0}/{taskScore[r.officer_name]?.total ?? 0}</span>
                </span>
                <span className="font-bold text-su-purple shrink-0">{r.admissions} ভর্তি</span>
              </li>
            ))}
          </ol>
        )}
      </Card>
      <Card>
        <h2 className="font-bold mb-2">ব্লকার ও মন্তব্য</h2>
        <p className="text-sm text-slate-600">
          কোনো টাস্ক দীর্ঘদিন “In Progress”-এ আটকে থাকলে তা এখানে ব্লকার হিসেবে দেখা উচিত — v1-এ ব্লকার ফিল্ড নেই, তাই
          টাস্কের বিবরণে ব্লকার লিখুন এবং টিকিট তৈরি করুন।
        </p>
      </Card>
    </div>
  );
}
