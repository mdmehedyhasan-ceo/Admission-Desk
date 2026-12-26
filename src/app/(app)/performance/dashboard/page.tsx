import { requireUser } from "@/lib/auth";
import { PageHeader, Card, KpiCard, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";

export const dynamic = "force-dynamic";

/**
 * Performance Dashboard — DataBrandix parity layout.
 * No objectives/OKR tables exist in this CRM yet (no objectives table),
 * so every count is honestly 0.
 */
export default async function PerformanceDashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const from = params.from ?? "2026-09-25";
  const to = params.to ?? "2026-12-25";

  return (
    <div className="space-y-4">
      <PageHeader title="Performance Dashboard" breadcrumb="Performance • Performance Dashboard" />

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
      </Card>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <KpiCard label="Total Objectives" value="0" accent="blue" />
        <KpiCard label="On Track" value="0" accent="green" />
        <KpiCard label="Off Track" value="0" accent="red" />
        <KpiCard label="At Risk" value="0" accent="amber" />
        <KpiCard label="Completed" value="0" accent="green" />
      </div>

      <Card>
        <h2 className="font-bold text-slate-900 mb-2">Objective Progress</h2>
        <EmptyState text="No record found." />
        <p className="text-xs text-slate-500 mt-2">
          No objectives are stored in this CRM yet — there is no objectives table. Add an objective to see
          progress here.
        </p>
      </Card>
    </div>
  );
}
