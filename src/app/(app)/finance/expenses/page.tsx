import { PageHeader, Card, DataTableShell, EmptyState, inputCls, btnPrimary, btnGhost } from "@/components/ui";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * Expenses (DataBrandix /account/expenses).
 * There is NO expenses table in the schema, so this page is an honest empty
 * state. The columns, buttons and filters below mirror DataBrandix; they
 * become live once an expenses table exists.
 */
export default async function ExpensesPage() {
  await requireUser();

  return (
    <div className="space-y-4">
      <PageHeader
        title="Expenses"
        breadcrumb="Finance • Expenses"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btnGhost} disabled title="Adding an expense needs an expenses table, which does not exist yet.">
              Add Expense
            </button>
            <button type="button" className={btnGhost} disabled title="Recurring expenses need an expenses table, which does not exist yet.">
              Recurring Expenses
            </button>
            <button type="button" className={btnGhost} disabled title="Import needs an expenses table, which does not exist yet.">
              Import
            </button>
          </div>
        }
      />

      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        No expense records yet. There is no expenses table in the database, so
        expenses cannot be added or listed from this page.
      </div>

      <Card>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Duration
            <input type="date" name="from" className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Status
            <select name="status" className={inputCls} defaultValue="">
              <option value="">All Status</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Employee
            <input type="text" name="employee" placeholder="Search employee" className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Project
            <input type="text" name="project" placeholder="Search project" className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Category
            <select name="category" className={inputCls} defaultValue="">
              <option value="">All Categories</option>
            </select>
          </label>
          <button type="submit" className={btnPrimary}>Filter</button>
        </form>
        <p className="mt-2 text-xs text-slate-400">
          Filters will apply once expense records exist.
        </p>
      </Card>

      <DataTableShell>
        <table className="w-full min-w-[1000px] text-left text-[13px]">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">Id</th>
              <th className="px-3 py-3 font-semibold">Item Name</th>
              <th className="px-3 py-3 font-semibold">Price</th>
              <th className="px-3 py-3 font-semibold">Employees</th>
              <th className="px-3 py-3 font-semibold">Purchased From</th>
              <th className="px-3 py-3 font-semibold">Purchase Date</th>
              <th className="px-3 py-3 font-semibold">Status</th>
              <th className="px-3 py-3 font-semibold">Phone Number / Mobile Banking</th>
              <th className="px-3 py-3 font-semibold">Action</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td colSpan={9} className="px-3 py-3">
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
