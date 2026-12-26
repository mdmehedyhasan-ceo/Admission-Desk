import { PageHeader, Card, DataTableShell, EmptyState, inputCls, btnPrimary } from "@/components/ui";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * Proposals (DataBrandix /account/proposals).
 * There is NO proposals table in the schema, so this page is an honest empty
 * state. The columns and filters below mirror DataBrandix; they become live
 * once a proposals table exists.
 */
export default async function ProposalsPage() {
  await requireUser();

  return (
    <div className="space-y-4">
      <PageHeader title="Proposals" breadcrumb="Leads • Proposals" />

      <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
        Proposals are for Leads. A proposal is created from a lead and tracked
        here until it is accepted, waiting or declined.
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        No proposal records yet. There is no proposals table in the database, so
        proposals cannot be added or listed from this page.
      </div>

      <Card>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Duration
            <input type="date" name="from" className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Lead
            <input type="text" name="lead" placeholder="Search lead" className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Status
            <select name="status" className={inputCls} defaultValue="">
              <option value="">All Status</option>
              <option value="accepted">Accepted</option>
              <option value="waiting">Waiting</option>
              <option value="declined">Declined</option>
            </select>
          </label>
          <button type="submit" className={btnPrimary}>Filter</button>
        </form>
        <p className="mt-2 text-xs text-slate-400">
          Filters will apply once proposal records exist.
        </p>
      </Card>

      <DataTableShell>
        <table className="w-full min-w-[900px] text-left text-[13px]">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">Proposal</th>
              <th className="px-3 py-3 font-semibold">Deals</th>
              <th className="px-3 py-3 font-semibold">Contact Name</th>
              <th className="px-3 py-3 font-semibold">Total</th>
              <th className="px-3 py-3 font-semibold">Date</th>
              <th className="px-3 py-3 font-semibold">Valid Till</th>
              <th className="px-3 py-3 font-semibold">Status</th>
              <th className="px-3 py-3 font-semibold">Action</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td colSpan={8} className="px-3 py-3">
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
