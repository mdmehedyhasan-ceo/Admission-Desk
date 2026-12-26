import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, DataTableShell, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

interface AttendanceRow {
  user_name: string;
  att_date: string;
  status: string;
  hours_clocked: number | null;
}

/**
 * Attendance Report — from the EXISTING attendance table.
 * "Extra Working Days" has no source field in the table, so it renders "—".
 */
export default async function AttendanceReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const from = params.from ?? "2026-12-01";
  const to = params.to ?? "2026-12-25";
  const supabase = await createServerSupabase();

  const { data } = await supabase
    .from("attendance")
    .select("user_name, att_date, status, hours_clocked")
    .gte("att_date", from)
    .lte("att_date", to)
    .order("user_name")
    .limit(5000);
  const rows = (data ?? []) as AttendanceRow[];

  const byEmployee = new Map<string, { present: number; absent: number; hours: number; late: number; half: number }>();
  for (const r of rows) {
    const s = byEmployee.get(r.user_name) ?? { present: 0, absent: 0, hours: 0, late: 0, half: 0 };
    if (r.status === "present" || r.status === "late" || r.status === "wfh") s.present += 1;
    if (r.status === "absent") s.absent += 1;
    if (r.status === "late") s.late += 1;
    if (r.status === "half_day") s.half += 1;
    s.hours += Number(r.hours_clocked ?? 0);
    byEmployee.set(r.user_name, s);
  }
  const employees = [...byEmployee.entries()].sort((a, b) => a[0].localeCompare(b[0]));

  return (
    <div className="space-y-4">
      <PageHeader title="Attendance Report" breadcrumb="Reports • Attendance Report" />

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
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
        <p className="text-sm text-slate-600 mt-3">
          {formatDate(from)} to {formatDate(to)} — {employees.length} {employees.length === 1 ? "employee" : "employees"} with
          attendance records.
        </p>
      </Card>

      {employees.length === 0 ? (
        <Card>
          <EmptyState text="No attendance records found for the selected period." />
        </Card>
      ) : (
        <DataTableShell>
          <table className="w-full min-w-[900px] text-left text-[13px]">
            <thead>
              <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-3 font-semibold">Employee</th>
                <th className="px-3 py-3 font-semibold">Present</th>
                <th className="px-3 py-3 font-semibold">Absent</th>
                <th className="px-3 py-3 font-semibold">Extra Working Days</th>
                <th className="px-3 py-3 font-semibold">Hours Clocked</th>
                <th className="px-3 py-3 font-semibold">Day(s) Late</th>
                <th className="px-3 py-3 font-semibold">Half Day</th>
              </tr>
            </thead>
            <tbody>
              {employees.map(([name, s]) => (
                <tr key={name} className="border-t border-slate-100 hover:bg-slate-50">
                  <td className="px-3 py-3 font-semibold">{name}</td>
                  <td className="px-3 py-3">{s.present}</td>
                  <td className="px-3 py-3">{s.absent}</td>
                  <td className="px-3 py-3">—</td>
                  <td className="px-3 py-3">{s.hours.toFixed(1)}</td>
                  <td className="px-3 py-3">{s.late}</td>
                  <td className="px-3 py-3">{s.half}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      )}

      <p className="text-xs text-slate-500">
        Extra Working Days has no source field in the attendance table, so it shows &quot;—&quot;. Work from home
        days count as Present.
      </p>
    </div>
  );
}
