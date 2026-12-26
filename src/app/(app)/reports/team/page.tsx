import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, DataTableShell, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDate, formatTime } from "@/lib/format";

export const dynamic = "force-dynamic";

interface TimelogRow {
  user_name: string;
  start_at: string;
  end_at: string | null;
}

interface TaskRow {
  assigned_to_name: string;
}

/**
 * Team Reports — from the EXISTING timelogs + tasks tables.
 * "Late" is taken from the attendance table for the same employee and date
 * (no clock-in threshold is invented). Blockers / Scores / Cards tabs have no
 * source tables, so they show honest empty states.
 */
export default async function TeamReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const tab = params.tab === "my" ? "my" : params.tab === "review" ? "review" : params.tab === "all" ? "all" : params.tab === "blockers" ? "blockers" : params.tab === "scores" ? "scores" : params.tab === "cards" ? "cards" : "team";
  const from = params.from ?? "2026-12-01";
  const to = params.to ?? "2026-12-25";
  const supabase = await createServerSupabase();

  const [{ data: logsData }, { data: tasksData }, { data: attData }] = await Promise.all([
    supabase
      .from("timelogs")
      .select("user_name, start_at, end_at")
      .gte("start_at", `${from}T00:00:00`)
      .lte("start_at", `${to}T23:59:59`)
      .order("start_at", { ascending: false })
      .limit(1000),
    supabase.from("tasks").select("assigned_to_name").limit(5000),
    supabase.from("attendance").select("user_name, att_date, status").gte("att_date", from).lte("att_date", to).limit(5000),
  ]);

  const logs = (logsData ?? []) as TimelogRow[];
  const tasks = (tasksData ?? []) as TaskRow[];
  const att = (attData ?? []) as { user_name: string; att_date: string; status: string }[];

  const lateByKey = new Map<string, boolean>();
  for (const a of att) lateByKey.set(`${a.user_name}|${a.att_date}`, a.status === "late");

  const taskCountByName = new Map<string, number>();
  for (const t of tasks) {
    if (t.assigned_to_name) taskCountByName.set(t.assigned_to_name, (taskCountByName.get(t.assigned_to_name) ?? 0) + 1);
  }

  const tabHref = (t: string) => {
    const sp = new URLSearchParams();
    sp.set("tab", t);
    sp.set("from", from);
    sp.set("to", to);
    return `/reports/team?${sp.toString()}`;
  };

  const tabs = [
    ["my", "My Reports"],
    ["team", "Team"],
    ["review", "Review pending"],
    ["all", "All Reports"],
    ["blockers", "Blockers"],
    ["scores", "Scores"],
    ["cards", "Cards"],
  ] as const;

  return (
    <div className="space-y-4">
      <PageHeader title="Team Reports" breadcrumb="Reports • Team Reports" />

      <Card>
        <div className="flex flex-wrap gap-2">
          {tabs.map(([t, label]) => (
            <Link
              key={t}
              href={tabHref(t)}
              className={`text-sm font-semibold rounded-full px-3 py-1.5 ${tab === t ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700"}`}
            >
              {label}
            </Link>
          ))}
        </div>
        <form method="get" className="mt-3 flex flex-wrap gap-2 items-end">
          <input type="hidden" name="tab" value={tab} />
          <div>
            <label className={labelCls} htmlFor="from">Duration — From</label>
            <input id="from" name="from" type="date" defaultValue={from} className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="to">To</label>
            <input id="to" name="to" type="date" defaultValue={to} className={inputCls} />
          </div>
          <button type="submit" className={btnPrimary}>Show</button>
        </form>
      </Card>

      {tab === "blockers" || tab === "scores" || tab === "cards" ? (
        <Card>
          <EmptyState text="No data for this tab yet." />
          <p className="text-xs text-slate-500 mt-2 text-center">
            Blockers, scores and cards have no source tables in this CRM.
          </p>
        </Card>
      ) : logs.length === 0 ? (
        <Card>
          <EmptyState text="No time logs found for the selected period." />
        </Card>
      ) : (
        <DataTableShell>
          <table className="w-full min-w-[900px] text-left text-[13px]">
            <thead>
              <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-3 font-semibold">Employee</th>
                <th className="px-3 py-3 font-semibold">Date</th>
                <th className="px-3 py-3 font-semibold">Clock In</th>
                <th className="px-3 py-3 font-semibold">Clock Out</th>
                <th className="px-3 py-3 font-semibold">Late</th>
                <th className="px-3 py-3 font-semibold">Assigned Tasks</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l, i) => {
                const dateKey = l.start_at.slice(0, 10);
                const late = lateByKey.get(`${l.user_name}|${dateKey}`);
                return (
                  <tr key={`${l.user_name}-${l.start_at}-${i}`} className="border-t border-slate-100 hover:bg-slate-50">
                    <td className="px-3 py-3 font-semibold">{l.user_name}</td>
                    <td className="px-3 py-3 whitespace-nowrap">{formatDate(l.start_at)}</td>
                    <td className="px-3 py-3 whitespace-nowrap">{formatTime(l.start_at)}</td>
                    <td className="px-3 py-3 whitespace-nowrap">{l.end_at ? formatTime(l.end_at) : "—"}</td>
                    <td className="px-3 py-3">{late === undefined ? "—" : late ? "Yes" : "No"}</td>
                    <td className="px-3 py-3">{taskCountByName.get(l.user_name) ?? 0}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </DataTableShell>
      )}

      <p className="text-xs text-slate-500">
        Clock in/out come from time-log start/end times. &quot;Late&quot; comes from the attendance table for the
        same employee and date; &quot;—&quot; means no attendance record that day.
      </p>
    </div>
  );
}
