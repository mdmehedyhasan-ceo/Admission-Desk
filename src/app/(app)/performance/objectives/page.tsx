import { requireUser } from "@/lib/auth";
import { PageHeader, Card, DataTableShell, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";

export const dynamic = "force-dynamic";

/**
 * Objectives — DataBrandix parity layout.
 * No objectives table exists in this CRM yet, so the list is an honest empty state.
 */
export default async function ObjectivesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const owner = params.owner ?? "";
  const department = params.department ?? "";
  const project = params.project ?? "";
  const status = params.status ?? "";

  return (
    <div className="space-y-4">
      <PageHeader
        title="Objectives"
        breadcrumb="Performance • Objectives"
        actions={<button type="button" className={btnPrimary}>Add Objective</button>}
      />

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div>
            <label className={labelCls} htmlFor="owner">Owner</label>
            <input id="owner" name="owner" defaultValue={owner} placeholder="All owners" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="department">Department</label>
            <input id="department" name="department" defaultValue={department} placeholder="All departments" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="project">Project</label>
            <input id="project" name="project" defaultValue={project} placeholder="All projects" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="status">Status</label>
            <select id="status" name="status" defaultValue={status} className={inputCls}>
              <option value="">All</option>
              <option value="on_track">On Track</option>
              <option value="at_risk">At Risk</option>
              <option value="off_track">Off Track</option>
              <option value="completed">Completed</option>
            </select>
          </div>
          <button type="submit" className={btnPrimary}>Filter</button>
        </form>
      </Card>

      <DataTableShell>
        <table className="w-full min-w-[1000px] text-left text-[13px]">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">Objective</th>
              <th className="px-3 py-3 font-semibold">Owner</th>
              <th className="px-3 py-3 font-semibold">Department</th>
              <th className="px-3 py-3 font-semibold">Start Date</th>
              <th className="px-3 py-3 font-semibold">End Date</th>
              <th className="px-3 py-3 font-semibold">Progress &amp; Status</th>
              <th className="px-3 py-3 font-semibold">Action</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td colSpan={7} className="px-3 py-3">
                <EmptyState text="No objective found." />
              </td>
            </tr>
          </tbody>
        </table>
      </DataTableShell>

      <p className="text-xs text-slate-500">
        Showing 0 to 0 of 0 entries. No objectives are stored in this CRM yet — there is no objectives table.
      </p>
    </div>
  );
}
