import { requireUser } from "@/lib/auth";
import { PageHeader, Card, DataTableShell, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";

export const dynamic = "force-dynamic";

/**
 * Attendance Logs — DataBrandix parity layout.
 * No biometric attendance table exists in this CRM yet
 * (no biometric_attendance_logs table), so the list is an honest empty state.
 */
export default async function BiometricLogsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const employee = params.employee ?? "";
  const month = params.month ?? "12";
  const year = params.year ?? "2026";
  const date = params.date ?? "";

  return (
    <div className="space-y-4">
      <PageHeader title="Attendance Logs" breadcrumb="Biometric • Attendance Logs" />

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div>
            <label className={labelCls} htmlFor="employee">Employee</label>
            <input id="employee" name="employee" defaultValue={employee} placeholder="Search employee" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="month">Month</label>
            <select id="month" name="month" defaultValue={month} className={inputCls}>
              {["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"].map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="year">Year</label>
            <select id="year" name="year" defaultValue={year} className={inputCls}>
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
        </form>
        <p className="text-sm text-slate-600 mt-3">
          No biometric attendance logs are stored in this CRM yet — there is no biometric_attendance_logs table.
          Once devices are connected, punches will appear here with Employee ID, Device Name, Status and Timestamp.
        </p>
      </Card>

      <DataTableShell>
        <table className="w-full min-w-[800px] text-left text-[13px]">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">Employee ID</th>
              <th className="px-3 py-3 font-semibold">Device Name</th>
              <th className="px-3 py-3 font-semibold">Status</th>
              <th className="px-3 py-3 font-semibold">Timestamp</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td colSpan={4} className="px-3 py-3">
                <EmptyState text="No attendance logs found." />
              </td>
            </tr>
          </tbody>
        </table>
      </DataTableShell>

      <p className="text-xs text-slate-500">Showing 0 to 0 of 0 entries. Status values in DataBrandix: Clock In / Clock Out.</p>
    </div>
  );
}
