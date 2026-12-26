import { requireUser } from "@/lib/auth";
import { PageHeader, Card, DataTableShell, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

/**
 * Expense Report — DataBrandix parity layout.
 * NO expenses table exists in this CRM, so this is an honest empty state
 * with the spec's columns and a ৳0.00 total.
 */
export default async function ExpenseReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const from = params.from ?? "2026-12-01";
  const to = params.to ?? "2026-12-25";

  return (
    <div className="space-y-4">
      <PageHeader title="Expense Report" breadcrumb="Reports • Expense Report" />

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
          {formatDate(from)} to {formatDate(to)}
        </p>
        <p className="text-lg font-bold text-slate-900 mt-2">Total Expenses ৳0.00</p>
        <p className="text-sm text-slate-600 mt-1">
          No expenses are stored in this CRM — there is no expenses table.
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
            <tr>
              <td colSpan={9} className="px-3 py-3">
                <EmptyState text="No expenses found for the selected period." />
              </td>
            </tr>
          </tbody>
        </table>
      </DataTableShell>

      <p className="text-xs text-slate-500">Showing 0 to 0 of 0 entries.</p>
    </div>
  );
}
