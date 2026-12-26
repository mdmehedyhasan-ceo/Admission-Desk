import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, EmptyState, inputCls, labelCls, btnPrimary, btnGhost } from "@/components/ui";

export const dynamic = "force-dynamic";

/**
 * Monitor Reports — DataBrandix parity layout.
 * No monitoring tables exist in this CRM yet, so every day in the week shows
 * "—" and every tab is an honest empty state.
 */
export default async function MonitorReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const week = params.week ?? "2026-12-21";
  const tab = params.tab === "app" ? "app" : params.tab === "website" ? "website" : params.tab === "idle" ? "idle" : params.tab === "screenshots" ? "screenshots" : "summary";

  const tabHref = (t: string) => {
    const sp = new URLSearchParams();
    sp.set("week", week);
    sp.set("tab", t);
    return `/monitor/reports?${sp.toString()}`;
  };

  const days = ["Mon 21", "Tue 22", "Wed 23", "Thu 24", "Fri 25"];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Monitor Reports"
        breadcrumb="Monitor Center • Monitor Reports"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btnGhost}>Export CSV</button>
            <button type="button" className={btnPrimary}>Export PDF</button>
          </div>
        }
      />

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div>
            <label className={labelCls} htmlFor="week">Week starting</label>
            <input id="week" name="week" type="date" defaultValue={week} className={inputCls} />
          </div>
          <input type="hidden" name="tab" value={tab} />
          <button type="submit" className={btnPrimary}>Show</button>
        </form>
      </Card>

      <Card>
        <h2 className="font-bold text-slate-900 mb-2">Productivity Summary — week of 21–25 Dec 2026</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-3 font-semibold">Metric</th>
                {days.map((d) => (
                  <th key={d} className="px-3 py-3 font-semibold">{d}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-slate-100">
                <td className="px-3 py-3">Productivity</td>
                {days.map((d) => (
                  <td key={d} className="px-3 py-3 text-slate-500">—</td>
                ))}
              </tr>
              <tr className="border-t border-slate-100">
                <td className="px-3 py-3">Active time</td>
                {days.map((d) => (
                  <td key={d} className="px-3 py-3 text-slate-500">—</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["summary", "Productivity Summary"],
              ["app", "App Usage"],
              ["website", "Website usage"],
              ["idle", "Idle Analysis"],
              ["screenshots", "Screenshots Summary"],
            ] as const
          ).map(([t, label]) => (
            <Link
              key={t}
              href={tabHref(t)}
              className={`text-sm font-semibold rounded-full px-3 py-1.5 ${tab === t ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700"}`}
            >
              {label}
            </Link>
          ))}
        </div>
        <div className="mt-4">
          <EmptyState text="No data for this report yet." />
          <p className="text-xs text-slate-500 mt-2 text-center">
            No monitoring data is stored in this CRM yet — there are no monitor tables.
          </p>
        </div>
      </Card>
    </div>
  );
}
