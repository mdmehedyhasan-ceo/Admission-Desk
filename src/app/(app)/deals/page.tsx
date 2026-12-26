import { PageHeader, Card, DataTableShell, EmptyState, inputCls, btnPrimary, btnGhost } from "@/components/ui";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Deal stages as shown in DataBrandix (/account/deals). */
const DEAL_STAGES = [
  "Lead Generated",
  "Call Touch",
  "Initial Contact",
  "Schedule Appointment",
  "Proposal Sent",
  "Win",
  "Lost",
];

/**
 * Deals (DataBrandix /account/deals).
 * There is NO deals table in the schema, so this page is an honest empty
 * state. The columns and filters below mirror DataBrandix; they become live
 * once a deals table exists.
 */
export default async function DealsPage() {
  await requireUser();

  return (
    <div className="space-y-4">
      <PageHeader
        title="Deals"
        breadcrumb="Leads • Deals"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btnGhost} disabled title="Adding a deal needs a deals table, which does not exist yet.">
              Add Deal
            </button>
            <button type="button" className={btnGhost} disabled title="Import needs a deals table, which does not exist yet.">
              Import
            </button>
          </div>
        }
      />

      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        No deal records yet. There is no deals table in the database, so deals
        cannot be added or listed from this page.
      </div>

      <Card>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Duration
            <input type="date" name="from" className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Pipeline
            <select name="pipeline" className={inputCls} defaultValue="">
              <option value="">All Pipelines</option>
              <option value="sales">Sales Pipeline</option>
              <option value="call">Call Recive</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Category
            <select name="category" className={inputCls} defaultValue="">
              <option value="">All Categories</option>
              <option value="undergrad">Undergrad</option>
              <option value="postgraduate">Postgraduate</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Deal Stage
            <select name="stage" className={inputCls} defaultValue="">
              <option value="">All Stages</option>
              {DEAL_STAGES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          <button type="submit" className={btnPrimary}>Filter</button>
        </form>
        <p className="mt-2 text-xs text-slate-400">
          Filters will apply once deal records exist.
        </p>
      </Card>

      <DataTableShell>
        <table className="w-full min-w-[1100px] text-left text-[13px]">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">Id</th>
              <th className="px-3 py-3 font-semibold">Deal Name</th>
              <th className="px-3 py-3 font-semibold">Lead Name</th>
              <th className="px-3 py-3 font-semibold">Contact Details</th>
              <th className="px-3 py-3 font-semibold">Value</th>
              <th className="px-3 py-3 font-semibold">Close Date</th>
              <th className="px-3 py-3 font-semibold">Next Follow Up</th>
              <th className="px-3 py-3 font-semibold">Deal Agent</th>
              <th className="px-3 py-3 font-semibold">Deal Watcher</th>
              <th className="px-3 py-3 font-semibold">Stage</th>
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
