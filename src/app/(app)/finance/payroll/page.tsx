import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { formatMoney, formatDate } from "@/lib/format";
import {
  PageHeader,
  Card,
  DataTableShell,
  EmptyState,
  Pill,
  inputCls,
  labelCls,
  btnPrimary,
  btnGhost,
} from "@/components/ui";
import {
  loadFinanceTable,
  isFinanceAdmin,
  statusTone,
  statusLabel,
  monthLabel,
  type PayrollRow,
} from "../shared";
import { createPayroll, updatePayroll, setPayrollStatus, deletePayroll } from "./actions";

export const dynamic = "force-dynamic";

/**
 * Payroll — 403 in DataBrandix for the audited role, so no column list was
 * observable. Records only (no salary computation engine): one row per
 * employee per period with salary components and a paid/pending status.
 * Reads/writes the `payroll_records` table (P1 migration, proposal-only).
 */
export default async function PayrollPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const employee = (params.employee ?? "").trim().toLowerCase();
  const period = params.period ?? "";
  const status = params.status ?? "";
  const editId = params.edit ?? "";
  const admin = isFinanceAdmin(session);

  const supabase = await createServerSupabase();
  const { rows: all, missing } = await loadFinanceTable<PayrollRow>(supabase, "payroll_records");
  const periods = [...new Set(all.map((r) => r.period).filter(Boolean))].sort().reverse();
  const filtered = all.filter((r) => {
    if (employee && !r.employee.toLowerCase().includes(employee)) return false;
    if (period && r.period !== period) return false;
    if (status && r.status !== status) return false;
    return true;
  });
  const editRow = editId ? all.find((r) => r.id === editId) : undefined;
  const totalNet = filtered.reduce((s, r) => s + Number(r.net_salary || 0), 0);
  const pendingCount = filtered.filter((r) => r.status === "pending").length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Payroll"
        breadcrumb="Finance • Payroll"
        actions={
          admin && !missing ? (
            <a href="/finance/payroll?new=1" className={btnPrimary}>
              Add Payroll Record
            </a>
          ) : undefined
        }
      />

      {missing && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          No payroll records yet. The finance tables are not set up in the
          database — the proposal migration
          (20261226-fullaccess-finance.sql) has not been run — so payroll
          cannot be added or listed from this page yet.
        </div>
      )}
      {!admin && !missing && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          You can view payroll records. Only the Super Admin can add, edit or
          delete them.
        </div>
      )}

      <Card>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Employee
            <input type="text" name="employee" defaultValue={params.employee ?? ""} placeholder="Search employee" className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Period
            <select name="period" className={inputCls} defaultValue={period}>
              <option value="">All Periods</option>
              {periods.map((p) => (
                <option key={p} value={p}>
                  {monthLabel(p)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Status
            <select name="status" className={inputCls} defaultValue={status}>
              <option value="">All Status</option>
              <option value="pending">Pending</option>
              <option value="paid">Paid</option>
            </select>
          </label>
          <button type="submit" className={btnPrimary}>
            Filter
          </button>
        </form>
        <p className="mt-3 text-sm text-slate-600">
          Total net pay (filtered): <strong className="text-slate-900">{formatMoney(totalNet)}</strong>
          {" • "}Pending: <strong className="text-slate-900">{pendingCount}</strong>
        </p>
      </Card>

      {admin && !missing && (params.new === "1" || editRow) && (
        <Card>
          <h2 className="text-sm font-bold text-slate-900 mb-3">
            {editRow ? "Edit Payroll Record" : "Add Payroll Record"}
          </h2>
          <form action={editRow ? updatePayroll : createPayroll} className="grid gap-3 sm:grid-cols-3">
            {editRow && <input type="hidden" name="id" value={editRow.id} />}
            <label className={labelCls}>
              Employee *
              <input name="employee" required defaultValue={editRow?.employee ?? ""} className={inputCls} />
            </label>
            <label className={labelCls}>
              Period (YYYY-MM) *
              <input name="period" required pattern="\d{4}-\d{2}" placeholder="2026-12" defaultValue={editRow?.period ?? ""} className={inputCls} />
            </label>
            <label className={labelCls}>
              Status
              <select name="status" defaultValue={editRow?.status ?? "pending"} className={inputCls}>
                <option value="pending">Pending</option>
                <option value="paid">Paid</option>
              </select>
            </label>
            <label className={labelCls}>
              Basic Salary (৳) *
              <input name="basic_salary" type="number" min="0" step="0.01" required defaultValue={editRow?.basic_salary ?? ""} className={inputCls} />
            </label>
            <label className={labelCls}>
              Allowances (৳)
              <input name="allowances" type="number" min="0" step="0.01" defaultValue={editRow?.allowances ?? 0} className={inputCls} />
            </label>
            <label className={labelCls}>
              Deductions (৳)
              <input name="deductions" type="number" min="0" step="0.01" defaultValue={editRow?.deductions ?? 0} className={inputCls} />
            </label>
            <label className={labelCls}>
              Net Salary (৳) — blank = basic + allowances − deductions
              <input name="net_salary" type="number" min="0" step="0.01" defaultValue={editRow?.net_salary ?? ""} className={inputCls} />
            </label>
            <label className={labelCls}>
              Paid On
              <input name="paid_on" type="date" defaultValue={editRow?.paid_on ?? ""} className={inputCls} />
            </label>
            <label className={`${labelCls} sm:col-span-2`}>
              Notes
              <input name="notes" defaultValue={editRow?.notes ?? ""} className={inputCls} />
            </label>
            <div className="sm:col-span-3 flex gap-2">
              <button type="submit" className={btnPrimary}>
                {editRow ? "Save Changes" : "Add Payroll Record"}
              </button>
              <a href="/finance/payroll" className={btnGhost}>
                Cancel
              </a>
            </div>
          </form>
        </Card>
      )}

      <DataTableShell>
        <table className="w-full min-w-[900px] text-left text-[13px]">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">Id</th>
              <th className="px-3 py-3 font-semibold">Employee</th>
              <th className="px-3 py-3 font-semibold">Period</th>
              <th className="px-3 py-3 font-semibold">Basic Salary</th>
              <th className="px-3 py-3 font-semibold">Allowances</th>
              <th className="px-3 py-3 font-semibold">Deductions</th>
              <th className="px-3 py-3 font-semibold">Net Salary</th>
              <th className="px-3 py-3 font-semibold">Status</th>
              <th className="px-3 py-3 font-semibold">Paid On</th>
              <th className="px-3 py-3 font-semibold">Action</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-3 py-3">
                  <EmptyState text="No data available in table" />
                </td>
              </tr>
            ) : (
              filtered.map((r, i) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="px-3 py-2.5 text-slate-500">{i + 1}</td>
                  <td className="px-3 py-2.5 font-semibold">{r.employee}</td>
                  <td className="px-3 py-2.5">{monthLabel(r.period)}</td>
                  <td className="px-3 py-2.5">{formatMoney(Number(r.basic_salary || 0))}</td>
                  <td className="px-3 py-2.5">{formatMoney(Number(r.allowances || 0))}</td>
                  <td className="px-3 py-2.5">{formatMoney(Number(r.deductions || 0))}</td>
                  <td className="px-3 py-2.5 font-semibold">{formatMoney(Number(r.net_salary || 0))}</td>
                  <td className="px-3 py-2.5">
                    <Pill tone={statusTone(r.status)}>{statusLabel(r.status)}</Pill>
                  </td>
                  <td className="px-3 py-2.5">{r.paid_on ? formatDate(r.paid_on) : "—"}</td>
                  <td className="px-3 py-2.5">
                    {admin && (
                      <span className="flex flex-wrap items-center gap-2">
                        <a href={`/finance/payroll?edit=${r.id}`} className="text-blue-600 font-semibold">
                          Edit
                        </a>
                        {r.status === "pending" && (
                          <form action={setPayrollStatus} className="inline">
                            <input type="hidden" name="id" value={r.id} />
                            <input type="hidden" name="status" value="paid" />
                            <button type="submit" className="text-green-700 font-semibold">
                              Mark Paid
                            </button>
                          </form>
                        )}
                        <form action={deletePayroll} className="inline">
                          <input type="hidden" name="id" value={r.id} />
                          <button type="submit" className="text-red-600 font-semibold">
                            Delete
                          </button>
                        </form>
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </DataTableShell>

      <p className="text-sm text-slate-500">
        Showing {filtered.length} of {all.length} entries
      </p>
    </div>
  );
}
