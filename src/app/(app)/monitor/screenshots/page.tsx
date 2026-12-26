import { requireUser } from "@/lib/auth";
import { PageHeader, Card, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";

export const dynamic = "force-dynamic";

/**
 * Screenshots — DataBrandix parity layout.
 * No monitor screenshots table exists in this CRM yet, so the list is an
 * honest empty state.
 */
export default async function MonitorScreenshotsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const employee = params.employee ?? "";
  const date = params.date ?? "2026-12-25";
  const category = params.category ?? "all";
  const app = params.app ?? "";

  return (
    <div className="space-y-4">
      <PageHeader title="Screenshots" breadcrumb="Monitor Center • Screenshots" />

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div>
            <label className={labelCls} htmlFor="employee">Employee</label>
            <input id="employee" name="employee" defaultValue={employee} placeholder="All employees" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="date">Date</label>
            <input id="date" name="date" type="date" defaultValue={date} className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="category">Category</label>
            <select id="category" name="category" defaultValue={category} className={inputCls}>
              <option value="all">All</option>
              <option value="productive">Productive</option>
              <option value="neutral">Neutral</option>
              <option value="unproductive">Unproductive</option>
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="app">App</label>
            <input id="app" name="app" defaultValue={app} placeholder="All apps" className={inputCls} />
          </div>
          <button type="submit" className={btnPrimary}>Filter</button>
        </form>
      </Card>

      <Card>
        <EmptyState text="No screenshots for this date." />
        <p className="text-xs text-slate-500 mt-2 text-center">
          No screenshots are stored in this CRM yet — there is no monitor_screenshots table.
        </p>
      </Card>
    </div>
  );
}
