import { PageHeader, Card, DataTableShell, EmptyState, inputCls, btnPrimary, btnGhost } from "@/components/ui";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * Payments (DataBrandix /account/payments).
 * There is NO payments table in the schema, so this page is an honest empty
 * state. The columns, buttons and filters below mirror DataBrandix; they
 * become live once a payments table exists.
 */
export default async function PaymentsPage() {
  await requireUser();

  return (
    <div className="space-y-4">
      <PageHeader
        title="Payments"
        breadcrumb="Finance • Payments"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btnGhost} disabled title="Adding a payment needs a payments table, which does not exist yet.">
              Add Payment
            </button>
            <button type="button" className={btnGhost} disabled title="Bulk payments need a payments table, which does not exist yet.">
              Add Bulk Payment
            </button>
          </div>
        }
      />

      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        No payment records yet. There is no payments table in the database, so
        payments cannot be added or listed from this page.
      </div>

      <Card>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Duration
            <input type="date" name="from" className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Client
            <input type="text" name="client" placeholder="Search client" className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Project
            <input type="text" name="project" placeholder="Search project" className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Status
            <select name="status" className={inputCls} defaultValue="">
              <option value="">All Status</option>
              <option value="pending">Pending</option>
              <option value="complete">Complete</option>
              <option value="failed">Failed</option>
            </select>
          </label>
          <button type="submit" className={btnPrimary}>Filter</button>
        </form>
        <p className="mt-2 text-xs text-slate-400">
          Filters will apply once payment records exist.
        </p>
      </Card>

      <DataTableShell>
        <table className="w-full min-w-[1000px] text-left text-[13px]">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">Id</th>
              <th className="px-3 py-3 font-semibold">Code</th>
              <th className="px-3 py-3 font-semibold">Project</th>
              <th className="px-3 py-3 font-semibold">Invoice#</th>
              <th className="px-3 py-3 font-semibold">Client</th>
              <th className="px-3 py-3 font-semibold">Order#</th>
              <th className="px-3 py-3 font-semibold">Amount</th>
              <th className="px-3 py-3 font-semibold">Paid On</th>
              <th className="px-3 py-3 font-semibold">Payment Gateway</th>
              <th className="px-3 py-3 font-semibold">Status</th>
              <th className="px-3 py-3 font-semibold">Action</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td colSpan={11} className="px-3 py-3">
                <EmptyState text="No data available in table" />
              </td>
            </tr>
          </tbody>
        </table>
      </DataTableShell>

      <p className="text-sm text-slate-500">Showing 0 to 0 of 0 entries</p>
    </div>
  );
}
