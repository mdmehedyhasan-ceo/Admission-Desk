import { requireUser } from "@/lib/auth";
import { PageHeader, Card, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";

export const dynamic = "force-dynamic";

/**
 * OKR Score — DataBrandix parity layout.
 * No objectives/key-results tables exist in this CRM yet, so there is no
 * table to show and nothing to download.
 */
export default async function OkrScorePage({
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
      <PageHeader
        title="OKR Score"
        breadcrumb="Performance • OKR Score"
        actions={<button type="button" className={btnPrimary}>Download Sheet</button>}
      />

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
          The Excel sheet covers the objectives and key results scores for the selected date range.
        </p>
      </Card>

      <Card>
        <EmptyState text="No objectives found for the selected date range." />
        <p className="text-xs text-slate-500 mt-2 text-center">
          No objectives or key results are stored in this CRM yet — there is no objectives table.
        </p>
      </Card>
    </div>
  );
}
