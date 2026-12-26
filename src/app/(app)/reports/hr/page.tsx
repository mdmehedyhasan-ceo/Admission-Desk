import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, DataTableShell, StatCard, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

interface AttendanceRow {
  user_name: string;
  status: string;
  hours_clocked: number | null;
  late_minutes: number | null;
}

interface LeaveRow {
  user_name: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  status: string;
}

/**
 * HR Reports — from the EXISTING attendance + leaves tables (and holidays).
 * "Not in yet" is derived: profiles with no attendance row, no leave and no
 * holiday that day. "Not clocked out" and "No shift" have no source data and
 * show 0.
 */
export default async function HrReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const today = new Date().toISOString().slice(0, 10);
  const date = params.date ?? today;
  const tab = params.tab === "to_fix" ? "to_fix" : params.tab === "leave" ? "leave" : params.tab === "late" ? "late" : "today";
  const supabase = await createServerSupabase();

  const [{ data: attData }, { data: leaveData }, { data: holData }, { data: profData }] = await Promise.all([
    supabase.from("attendance").select("user_name, status, hours_clocked, late_minutes").eq("att_date", date).limit(5000),
    supabase.from("leaves").select("user_name, leave_type, start_date, end_date, status").lte("start_date", date).gte("end_date", date).limit(5000),
    supabase.from("holidays").select("id").eq("holiday_date", date).limit(10),
    supabase.from("profiles").select("full_name").limit(500),
  ]);

  const att = (attData ?? []) as AttendanceRow[];
  const leaves = (leaveData ?? []) as LeaveRow[];
  const isHoliday = (holData ?? []).length > 0;
  const profiles = (profData ?? []) as { full_name: string }[];

  const count = (s: string) => att.filter((a) => a.status === s).length;
  const onLeaveNames = new Set(leaves.filter((l) => l.status === "approved").map((l) => l.user_name));
  const presentNames = new Set(att.map((a) => a.user_name));
  const notInYet = isHoliday
    ? 0
    : profiles.filter((p) => !presentNames.has(p.full_name) && !onLeaveNames.has(p.full_name)).length;

  const summary = [
    { label: "Present", value: count("present") + count("late") + count("wfh"), tone: "green" as const },
    { label: "Late", value: count("late"), tone: "amber" as const },
    { label: "Half day", value: count("half_day"), tone: "amber" as const },
    { label: "Work from home", value: count("wfh"), tone: "blue" as const },
    { label: "On leave", value: count("on_leave") + onLeaveNames.size, tone: "slate" as const },
    { label: "Not in yet", value: notInYet, tone: "red" as const },
    { label: "Absent", value: count("absent"), tone: "red" as const },
    { label: "No shift", value: 0, tone: "slate" as const },
    { label: "Day off", value: count("day_off"), tone: "slate" as const },
    { label: "Holiday", value: isHoliday ? profiles.length : count("holiday"), tone: "purple" as const },
    { label: "Not clocked out", value: 0, tone: "slate" as const },
  ];

  const toFix = att.filter((a) => a.status === "late" || a.status === "absent");
  const lateRows = att.filter((a) => a.status === "late");

  const tabHref = (t: string) => {
    const sp = new URLSearchParams();
    sp.set("date", date);
    sp.set("tab", t);
    return `/reports/hr?${sp.toString()}`;
  };

  return (
    <div className="space-y-4">
      <PageHeader title="HR Reports" breadcrumb="Reports • HR Reports" />

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div>
            <label className={labelCls} htmlFor="date">Date</label>
            <input id="date" name="date" type="date" defaultValue={date} className={inputCls} />
          </div>
          <input type="hidden" name="tab" value={tab} />
          <button type="submit" className={btnPrimary}>Show</button>
        </form>
        <p className="text-sm text-slate-600 mt-3">
          Today {formatDate(date)} — {profiles.length} people on record{isHoliday ? " — holiday" : ""}.
        </p>
      </Card>

      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
        {summary.map((s) => (
          <StatCard key={s.label} label={s.label} value={String(s.value)} tone={s.tone} />
        ))}
      </div>

      <Card>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["today", `Today ${att.length}/${profiles.length}`],
              ["to_fix", `To fix ${toFix.length}`],
              ["leave", `Leave ${leaves.length}`],
              ["late", "Late & hours"],
            ] as const
          ).map(([t, label]) => (
            <Link
              key={t}
              href={tabHref(t)}
              className={`text-sm font-semibold rounded-full px-3 py-1.5 ${tab === t ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700"}`}
            >
              {label}
            </Link>
          ))}
        </div>

        <div className="mt-4">
          {tab === "leave" ? (
            leaves.length === 0 ? (
              <EmptyState text="No leave records for this date." />
            ) : (
              <DataTableShell>
                <table className="w-full min-w-[700px] text-left text-[13px]">
                  <thead>
                    <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <th className="px-3 py-3 font-semibold">Employee</th>
                      <th className="px-3 py-3 font-semibold">Leave Type</th>
                      <th className="px-3 py-3 font-semibold">From</th>
                      <th className="px-3 py-3 font-semibold">To</th>
                      <th className="px-3 py-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leaves.map((l, i) => (
                      <tr key={i} className="border-t border-slate-100">
                        <td className="px-3 py-3 font-semibold">{l.user_name}</td>
                        <td className="px-3 py-3">{l.leave_type}</td>
                        <td className="px-3 py-3 whitespace-nowrap">{formatDate(l.start_date)}</td>
                        <td className="px-3 py-3 whitespace-nowrap">{formatDate(l.end_date)}</td>
                        <td className="px-3 py-3">{l.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </DataTableShell>
            )
          ) : tab === "late" ? (
            lateRows.length === 0 ? (
              <EmptyState text="No late arrivals for this date." />
            ) : (
              <DataTableShell>
                <table className="w-full min-w-[700px] text-left text-[13px]">
                  <thead>
                    <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <th className="px-3 py-3 font-semibold">Employee</th>
                      <th className="px-3 py-3 font-semibold">Late (minutes)</th>
                      <th className="px-3 py-3 font-semibold">Hours Clocked</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lateRows.map((a, i) => (
                      <tr key={i} className="border-t border-slate-100">
                        <td className="px-3 py-3 font-semibold">{a.user_name}</td>
                        <td className="px-3 py-3">{a.late_minutes ?? 0}</td>
                        <td className="px-3 py-3">{Number(a.hours_clocked ?? 0).toFixed(1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </DataTableShell>
            )
          ) : tab === "to_fix" ? (
            toFix.length === 0 ? (
              <EmptyState text="Nothing to fix for this date." />
            ) : (
              <DataTableShell>
                <table className="w-full min-w-[700px] text-left text-[13px]">
                  <thead>
                    <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <th className="px-3 py-3 font-semibold">Employee</th>
                      <th className="px-3 py-3 font-semibold">Status</th>
                      <th className="px-3 py-3 font-semibold">Late (minutes)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {toFix.map((a, i) => (
                      <tr key={i} className="border-t border-slate-100">
                        <td className="px-3 py-3 font-semibold">{a.user_name}</td>
                        <td className="px-3 py-3">{a.status}</td>
                        <td className="px-3 py-3">{a.late_minutes ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </DataTableShell>
            )
          ) : att.length === 0 ? (
            <EmptyState text="No attendance records for this date." />
          ) : (
            <DataTableShell>
              <table className="w-full min-w-[700px] text-left text-[13px]">
                <thead>
                  <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <th className="px-3 py-3 font-semibold">Employee</th>
                    <th className="px-3 py-3 font-semibold">Status</th>
                    <th className="px-3 py-3 font-semibold">Hours Clocked</th>
                  </tr>
                </thead>
                <tbody>
                  {att.map((a, i) => (
                    <tr key={i} className="border-t border-slate-100">
                      <td className="px-3 py-3 font-semibold">{a.user_name}</td>
                      <td className="px-3 py-3">{a.status}</td>
                      <td className="px-3 py-3">{Number(a.hours_clocked ?? 0).toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataTableShell>
          )}
        </div>
      </Card>

      <p className="text-xs text-slate-500">
        &quot;Not clocked out&quot; and &quot;No shift&quot; have no source data in the attendance table, so they show 0.
        Clock-in by hour is not recorded in the attendance table.
      </p>
    </div>
  );
}
