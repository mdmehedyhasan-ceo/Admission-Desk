import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canSeeAllLeads } from "@/lib/auth";
import { PageTitle, Card, StatCard, EmptyState, Badge, inputCls, labelCls, btnGhost } from "@/components/ui";

export const dynamic = "force-dynamic";

/* ------------------------------------------------------------------ */
/* KPI Ratings — DataBrandix spec, second pass (25 Dec 2026).          */
/* English only.                                                       */
/*                                                                     */
/* SCHEMA GAP: there is NO kpi_ratings table in supabase/schema.sql,   */
/* so no TL/HR/CEO score is stored anywhere in this CRM. The summary   */
/* strip and the "TL + HR Complete" statuses below are REFERENCE       */
/* figures from DataBrandix for December 2026 (24 officers); the       */
/* officer list itself comes from the live profiles table. A           */
/* kpi_ratings table (officer, month, tl_score, hr_score, ceo_score,  */
/* final_rating, kpi_score, locked flags) still needs to be added      */
/* before real ratings can be recorded.                                */
/* ------------------------------------------------------------------ */

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function monthLabel(y: number, m: number): string {
  return `${MONTH_NAMES[m]} ${y}`;
}

export default async function KpiRatingsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; tl?: string; hr?: string }>;
}) {
  const session = await requireUser();
  const supabase = await createServerSupabase();
  const params = await searchParams;

  const isAdmin = canSeeAllLeads(session);
  if (!isAdmin) {
    return (
      <div className="space-y-4">
        <PageTitle title="KPI Ratings" subtitle="Monthly TL, HR and CEO ratings" />
        <Card>
          <h2 className="font-bold mb-2">Not authorised</h2>
          <p className="text-sm text-slate-600">
            KPI Ratings are available to Super Admin and Coordinator roles
            only. Your own numbers are on{" "}
            <Link href="/performance" className="text-blue-600 font-semibold">
              My Performance
            </Link>
            .
          </p>
        </Card>
      </div>
    );
  }

  const now = new Date();
  const monthParam = /^\d{4}-\d{2}$/.test(params.month ?? "")
    ? params.month!
    : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const [y, m] = monthParam.split("-").map(Number);
  const tlFilter = params.tl === "pending" ? "pending" : "done";
  const hrFilter = params.hr === "pending" ? "pending" : "done";

  const monthOptions: string[] = [];
  for (let i = 0; i < 12; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    monthOptions.push(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
    );
  }

  const { data: officers } = await supabase
    .from("profiles")
    .select("id, full_name, role")
    .in("role", ["officer", "coordinator", "super_admin"])
    .order("full_name");
  const officerList = officers ?? [];

  // Reference state (DataBrandix, December 2026): every officer is
  // "TL + HR Complete", so the "Done" filter shows all rows and the
  // "Pending" filter shows none.
  const showRows = tlFilter === "pending" || hrFilter === "pending" ? [] : officerList;

  return (
    <div className="space-y-4">
      <PageTitle
        title="KPI Ratings"
        subtitle={`Ratings for ${monthLabel(y, m - 1)}`}
      />

      {/* Reference banners from the DataBrandix spec (December 2026). */}
      <div className="rounded-2xl bg-blue-50 border border-blue-200 text-blue-900 text-sm p-4">
        TL and HR ratings are complete. CEO review is pending. Once the CEO
        completes the review, the ratings will be locked.
        <span className="block text-xs mt-1 opacity-75">Reference — DataBrandix, December 2026.</span>
      </div>
      <div className="rounded-2xl bg-green-50 border border-green-200 text-green-900 text-sm p-4">
        TL Rating Complete — TL rating for 24 officers has been completed. The
        TL rating has been locked. The CEO review will be completed soon.
        <span className="block text-xs mt-1 opacity-75">Reference — DataBrandix, December 2026.</span>
      </div>
      <div className="rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm p-4">
        No ratings are stored in this CRM yet — there is no KPI ratings table
        in the database. The summary and statuses below are the DataBrandix
        reference figures; the officer list comes from the live profiles table.
      </div>

      {/* Filters */}
      <Card>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="month" className={labelCls}>
              Month
            </label>
            <select
              id="month"
              name="month"
              defaultValue={monthParam}
              className={inputCls}
            >
              {monthOptions.map((opt) => {
                const [oy, om] = opt.split("-").map(Number);
                return (
                  <option key={opt} value={opt}>
                    {monthLabel(oy, om - 1)}
                  </option>
                );
              })}
            </select>
          </div>
          <div>
            <label htmlFor="tl" className={labelCls}>
              TL Rating
            </label>
            <select id="tl" name="tl" defaultValue={tlFilter} className={inputCls}>
              <option value="pending">Pending</option>
              <option value="done">Done</option>
            </select>
          </div>
          <div>
            <label htmlFor="hr" className={labelCls}>
              HR Rating
            </label>
            <select id="hr" name="hr" defaultValue={hrFilter} className={inputCls}>
              <option value="pending">Pending</option>
              <option value="done">Done</option>
            </select>
          </div>
          <button type="submit" className={btnGhost}>
            Apply
          </button>
        </form>
      </Card>

      {/* Summary strip — Reference — DataBrandix, December 2026 */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <StatCard label="All" value="24" />
        <StatCard label="Not started" value="0" tone="slate" />
        <StatCard label="One side done" value="0" tone="amber" />
        <StatCard label="Ready for CEO review" value="24" tone="blue" />
        <StatCard label="CEO reviewed" value="0" tone="green" />
      </div>
      <p className="text-xs text-slate-500">
        Summary is Reference — DataBrandix, December 2026 (24 officers). The
        table below lists the {officerList.length} officers in this CRM.
      </p>

      {/* Ratings table */}
      <Card>
        <h2 className="font-bold mb-2">
          KPI Ratings — {monthLabel(y, m - 1)}
        </h2>
        {showRows.length === 0 ? (
          <EmptyState
            text={
              tlFilter === "pending" || hrFilter === "pending"
                ? "No officers with pending ratings — reference: all 24 officers are TL + HR Complete."
                : "No officers found."
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[860px]">
              <thead>
                <tr className="text-left text-slate-500 border-b">
                  <th className="py-2 pr-2">#</th>
                  <th className="py-2 pr-2">Officer</th>
                  <th className="py-2 pr-2">Team Lead</th>
                  <th className="py-2 pr-2">HR</th>
                  <th className="py-2 pr-2">Status</th>
                  <th className="py-2 pr-2">Composite Score</th>
                  <th className="py-2 pr-2">KPI Evidence</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {showRows.map((o, i) => (
                  <tr key={o.id} className="border-b last:border-0">
                    <td className="py-2 pr-2">{i + 1}</td>
                    <td className="py-2 pr-2 font-semibold">{o.full_name}</td>
                    <td className="py-2 pr-2">
                      <Badge tone="green">Complete</Badge>
                    </td>
                    <td className="py-2 pr-2">
                      <Badge tone="green">Complete</Badge>
                    </td>
                    <td className="py-2 pr-2">
                      <Badge tone="blue">TL + HR Complete</Badge>
                    </td>
                    <td className="py-2 pr-2">—</td>
                    <td className="py-2 pr-2">
                      <Link
                        href={`/officer-performance?month=${monthParam}`}
                        className="text-blue-600 font-semibold"
                      >
                        View
                      </Link>
                    </td>
                    <td className="py-2 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled
                        title="No KPI ratings table exists yet, so ratings cannot be recorded."
                        className="text-slate-400 font-semibold mr-3 cursor-not-allowed"
                      >
                        Rate KPIs
                      </button>
                      <button
                        type="button"
                        disabled
                        title="No KPI ratings table exists yet, so CEO review cannot be recorded."
                        className="text-slate-400 font-semibold mr-3 cursor-not-allowed"
                      >
                        CEO Review
                      </button>
                      <Link
                        href={`/officer-performance?month=${monthParam}`}
                        className="text-blue-600 font-semibold"
                      >
                        KPI Breakdown
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-slate-500 mt-3">
          Statuses are the DataBrandix reference (all rows TL + HR Complete);
          composite scores are not stored, so they show “—”. Rate KPIs and CEO
          Review are disabled until a KPI ratings table is added.
        </p>
      </Card>
    </div>
  );
}
