import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, DataTableShell, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

interface TimelogRow {
  user_name: string;
  start_at: string;
}

/** Monday (start of week) for a timestamp, as YYYY-MM-DD. */
function weekMonday(iso: string): string {
  const d = new Date(iso);
  const day = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - day);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Weekly Timesheet — from the EXISTING timelogs table.
 * Timelogs have no reporting-to or status fields, so those columns render "—".
 */
export default async function WeeklyTimesheetPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const week = params.week ?? "2026-12-21";
  const supabase = await createServerSupabase();

  const weekStart = new Date(`${week}T00:00:00`);
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 7);

  const { data } = await supabase
    .from("timelogs")
    .select("user_name, start_at")
    .gte("start_at", weekStart.toISOString())
    .lt("start_at", weekEnd.toISOString())
    .order("user_name")
    .limit(5000);
  const rows = (data ?? []) as TimelogRow[];

  const byEmployee = new Map<string, number>();
  for (const r of rows) byEmployee.set(r.user_name, (byEmployee.get(r.user_name) ?? 0) + 1);
  const employees = [...byEmployee.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const monday = weekMonday(`${week}T00:00:00`);
  const sunday = new Date(weekStart);
  sunday.setDate(sunday.getDate() + 6);

  return (
    <div className="space-y-4">
      <PageHeader title="Weekly Timesheet" breadcrumb="Reports • Weekly Timesheet" />

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div>
            <label className={labelCls} htmlFor="week">Week starting</label>
            <input id="week" name="week" type="date" defaultValue={week} className={inputCls} />
          </div>
          <button type="submit" className={btnPrimary}>Show</button>
        </form>
        <p className="text-sm text-slate-600 mt-3">
          Week {formatDate(monday)} to {formatDate(sunday.toISOString().slice(0, 10))} — {employees.length}{" "}
          {employees.length === 1 ? "employee" : "employees"} logged time.
        </p>
      </Card>

      {employees.length === 0 ? (
        <Card>
          <EmptyState text="No time logs found for the selected week." />
        </Card>
      ) : (
        <DataTableShell>
          <table className="w-full min-w-[700px] text-left text-[13px]">
            <thead>
              <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-3 font-semibold">Name</th>
                <th className="px-3 py-3 font-semibold">Reporting To</th>
                <th className="px-3 py-3 font-semibold">Week</th>
                <th className="px-3 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {employees.map(([name, count]) => (
                <tr key={name} className="border-t border-slate-100 hover:bg-slate-50">
                  <td className="px-3 py-3 font-semibold">
                    {name} <span className="font-normal text-slate-500">({count} {count === 1 ? "entry" : "entries"})</span>
                  </td>
                  <td className="px-3 py-3">—</td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    {formatDate(monday)} – {formatDate(sunday.toISOString().slice(0, 10))}
                  </td>
                  <td className="px-3 py-3">—</td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      )}

      <p className="text-xs text-slate-500">
        Reporting To and Status have no source fields in the timelogs table, so they show &quot;—&quot;.
      </p>
    </div>
  );
}
