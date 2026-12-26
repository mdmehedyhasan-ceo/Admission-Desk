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
} from "@/components/ui";
import {
  loadFinanceTable,
  statusTone,
  statusLabel,
  toISODate,
  type ExpenseRow,
} from "../../finance/shared";

export const dynamic = "force-dynamic";

/**
 * Expense Report — DataBrandix parity layout (01–25 Dec 2026 in the deep
 * dive, Total Expenses ৳0.00, 0 entries).
 * Columns: Item Name, Price, Price (TK), Employees, Purchased From, Bank
 * Account, Purchase Date, Bill, Status. Now reads the live `expenses`
 * table (P1 migration, proposal-only); totals are computed from real rows.
 */
export default async function ExpenseReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const now = new Date();
  const defaultFrom = toISODate(new Date(now.getFullYear(), now.getMonth(), 1));
  const defaultTo = toISODate(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  const from = params.from ?? defaultFrom;
  const to = params.to ?? defaultTo;
  const status = params.status ?? "";

  const supabase = await createServerSupabase();
  const { rows: all, missing } = await loadFinanceTable<ExpenseRow>(supabase, "expenses");
  const filtered = all.filter((r) => {
    if (!r.purchase_date) return false;
    if (r.purchase_date < from || r.purchase_date > to) return false;
    if (status && r.status !== status) return false;
    return true;
  });
  const total = filtered.reduce((s, r) => s + Number(r.price || 0), 0);
  const approved = filtered
    .filter((r) => r.status === "approved")
    .reduce((s, r) => s + Number(r.price || 0), 0);

  return (
    <div className="space-y-4">
      <PageHeader title="Expense Report" breadcrumb="Reports • Expense Report" />

      {missing && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          No expense records yet. The finance tables are not set up in the
          database — the proposal migration
          (20261226-fullaccess-finance.sql) has not been run — so this report
          shows no figures.
        </div>
      )}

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
          <div>
            <label className={labelCls} htmlFor="status">Status</label>
            <select id="status" name="status" className={inputCls} defaultValue={status}>
              <option value="">All Status</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>
          <button type="submit" className={btnPrimary}>Show</button>
        </form>
        <p className="text-sm text-slate-600 mt-3">
          {formatDate(from)} to {formatDate(to)}
        </p>
        <p className="text-lg font-bold text-slate-900 mt-2">
          Total Expenses {formatMoney(total)}
        </p>
        <p className="text-sm text-slate-600 mt-1">
          Approved: {formatMoney(approved)} • {filtered.length} expense(s) in
          the selected period.
        </p>
      </Card>

      <DataTableShell>
        <table className="w-full min-w-[1100px] text-left text-[13px]">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">Item Name</th>
              <th className="px-3 py-3 font-semibold">Price</th>
              <th className="px-3 py-3 font-semibold">Price (TK)</th>
              <th className="px-3 py-3 font-semibold">Employees</th>
              <th className="px-3 py-3 font-semibold">Purchased From</th>
              <th className="px-3 py-3 font-semibold">Bank Account</th>
              <th className="px-3 py-3 font-semibold">Purchase Date</th>
              <th className="px-3 py-3 font-semibold">Bill</th>
              <th className="px-3 py-3 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-3 py-3">
                  <EmptyState text="No expenses found for the selected period." />
                </td>
              </tr>
            ) : (
              filtered.map((r) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="px-3 py-2.5 font-semibold">{r.item_name}</td>
                  <td className="px-3 py-2.5">{formatMoney(Number(r.price || 0))}</td>
                  <td className="px-3 py-2.5">{formatMoney(Number(r.price || 0))}</td>
                  <td className="px-3 py-2.5">{r.employee || "—"}</td>
                  <td className="px-3 py-2.5">{r.purchased_from || "—"}</td>
                  <td className="px-3 py-2.5">{r.bank_account || "—"}</td>
                  <td className="px-3 py-2.5">{r.purchase_date ? formatDate(r.purchase_date) : "—"}</td>
                  <td className="px-3 py-2.5">{r.bill || "—"}</td>
                  <td className="px-3 py-2.5">
                    <Pill tone={statusTone(r.status)}>{statusLabel(r.status)}</Pill>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </DataTableShell>

      <p className="text-xs text-slate-500">
        Showing {filtered.length} of {all.length} entries.
      </p>
    </div>
  );
}
