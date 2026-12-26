import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, DataTableShell, EmptyState, Pill, inputCls, labelCls, btnPrimary, btnGhost } from "@/components/ui";
import { addLog, deleteLog } from "../actions";
import { getEmployeeOptions, fmtDateTime } from "../employee-options";

export const dynamic = "force-dynamic";

const MONTHS = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"];

/**
 * Attendance Logs — real page over biometric_logs
 * (migration 20261226-fullaccess-hr-biometric.sql, proposal-only).
 * Records/UI only: device sync is not connected, so punches are manual
 * entries recorded here, not arrivals from a device.
 */
export default async function BiometricLogsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const isSuperAdmin = session.profile?.role === "super_admin";
  const params = await searchParams;
  const employee = (params.employee ?? "").trim();
  const month = params.month ?? "";
  const year = params.year ?? "";
  const date = params.date ?? "";
  const supabase = await createServerSupabase();
  const { options: employees, directoryReady } = await getEmployeeOptions(supabase);

  const { data: devices } = await supabase
    .from("biometric_devices")
    .select("id, device_name")
    .order("device_name", { ascending: true });

  let query = supabase
    .from("biometric_logs")
    .select("id, employee_name, employee_code, device_name, status, punched_at")
    .order("punched_at", { ascending: false })
    .limit(500);
  if (employee) query = query.ilike("employee_name", `%${employee}%`);
  if (date) {
    query = query.gte("punched_at", `${date}T00:00:00`).lt("punched_at", `${date}T23:59:59`);
  } else {
    if (month) {
      const y = year || "2026";
      query = query.gte("punched_at", `${y}-${month}-01T00:00:00`).lt(
        "punched_at",
        month === "12" ? `${Number(y) + 1}-01-01T00:00:00` : `${y}-${String(Number(month) + 1).padStart(2, "0")}-01T00:00:00`
      );
    } else if (year) {
      query = query.gte("punched_at", `${year}-01-01T00:00:00`).lt("punched_at", `${Number(year) + 1}-01-01T00:00:00`);
    }
  }
  const { data: logs, error } = await query;
  const tableMissing = Boolean(error);

  return (
    <div className="space-y-4">
      <PageHeader title="Attendance Logs" breadcrumb="Biometric • Attendance Logs" />

      <Card>
        <p className="text-sm text-slate-600">
          Device sync is not connected — records shown are manual entries. Punches recorded here do not
          come from a device; they are entered by the Super Admin until a device sync is built.
        </p>
        {!directoryReady && (
          <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3">
            The employee directory table does not exist yet (migration not run), so employee names are
            picked from registered profiles for now.
          </p>
        )}
        {tableMissing && (
          <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3">
            The biometric_logs table does not exist yet — run migration
            20261226-fullaccess-hr-biometric.sql to enable this page.
          </p>
        )}
      </Card>

      {isSuperAdmin && !tableMissing && (
        <Card>
          <h2 className="font-bold text-slate-900 mb-3">Log a punch (manual entry)</h2>
          <form action={addLog} className="flex flex-wrap gap-3 items-end">
            <div className="min-w-[200px] flex-1">
              <label className={labelCls} htmlFor="employee_name">Employee *</label>
              <input
                id="employee_name"
                name="employee_name"
                list="log-employees"
                required
                placeholder="Employee name"
                className={inputCls}
              />
              <datalist id="log-employees">
                {employees.map((e) => (
                  <option key={`${e.name}-${e.code}`} value={e.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className={labelCls} htmlFor="employee_code">Employee code</label>
              <input id="employee_code" name="employee_code" placeholder="e.g. 00001" className={inputCls} />
            </div>
            <div className="min-w-[200px] flex-1">
              <label className={labelCls} htmlFor="device_id">Device</label>
              <select id="device_id" name="device_id" className={inputCls} defaultValue="">
                <option value="">No device (manual)</option>
                {(devices ?? []).map((d) => (
                  <option key={d.id} value={d.id}>{d.device_name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="status">Status *</label>
              <select id="status" name="status" className={inputCls}>
                <option value="clock-in">Clock In</option>
                <option value="clock-out">Clock Out</option>
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="punched_at">Timestamp</label>
              <input id="punched_at" name="punched_at" type="datetime-local" className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>Log Punch</button>
          </form>
          <p className="text-xs text-slate-500 mt-2">
            Leave the timestamp empty to use the current time. The device name is recorded from the
            selected device.
          </p>
        </Card>
      )}

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div>
            <label className={labelCls} htmlFor="employee">Employee</label>
            <input id="employee" name="employee" defaultValue={employee} placeholder="Search employee" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="month">Month</label>
            <select id="month" name="month" defaultValue={month} className={inputCls}>
              <option value="">All</option>
              {MONTHS.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="year">Year</label>
            <select id="year" name="year" defaultValue={year} className={inputCls}>
              <option value="">All</option>
              <option value="2025">2025</option>
              <option value="2026">2026</option>
              <option value="2027">2027</option>
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="date">Date</label>
            <input id="date" name="date" type="date" defaultValue={date} className={inputCls} />
          </div>
          <button type="submit" className={btnPrimary}>Filter</button>
          <a href="/biometric/logs" className={btnGhost}>Reset</a>
        </form>
      </Card>

      <DataTableShell>
        <table className="w-full min-w-[800px] text-left text-[13px]">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">Employee</th>
              <th className="px-3 py-3 font-semibold">Device Name</th>
              <th className="px-3 py-3 font-semibold">Status</th>
              <th className="px-3 py-3 font-semibold">Timestamp</th>
              {isSuperAdmin && <th className="px-3 py-3 font-semibold">Action</th>}
            </tr>
          </thead>
          <tbody>
            {(logs ?? []).length === 0 ? (
              <tr>
                <td colSpan={isSuperAdmin ? 5 : 4} className="px-3 py-3">
                  <EmptyState text="No attendance logs found." />
                </td>
              </tr>
            ) : (
              (logs ?? []).map((l) => (
                <tr key={l.id} className="border-t border-slate-100">
                  <td className="px-3 py-3">
                    <span className="font-semibold text-slate-900">{l.employee_name}</span>
                    {l.employee_code && <span className="block text-xs text-slate-500">{l.employee_code}</span>}
                  </td>
                  <td className="px-3 py-3">{l.device_name || "—"}</td>
                  <td className="px-3 py-3">
                    <Pill tone={l.status === "clock-in" ? "green" : "amber"}>
                      {l.status === "clock-in" ? "Clock In" : "Clock Out"}
                    </Pill>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">{fmtDateTime(l.punched_at)}</td>
                  {isSuperAdmin && (
                    <td className="px-3 py-3">
                      <form action={deleteLog}>
                        <input type="hidden" name="id" value={l.id} />
                        <button type="submit" className="text-sm font-semibold text-red-600 hover:text-red-800">Delete</button>
                      </form>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </DataTableShell>

      <p className="text-xs text-slate-500">
        Showing {(logs ?? []).length} log(s). Status values in DataBrandix: Clock In / Clock Out.
      </p>
    </div>
  );
}
