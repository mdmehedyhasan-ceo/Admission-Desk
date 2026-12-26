import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canSeeAllLeads } from "@/lib/auth";
import { PageTitle, Card, StatCard, EmptyState, Badge, inputCls, labelCls, btnPrimary, btnGhost } from "@/components/ui";
import { saveRating, lockRating } from "./actions";

export const dynamic = "force-dynamic";

/* ------------------------------------------------------------------ */
/* KPI Ratings — DataBrandix spec, first + second pass (25 Dec 2026).   */
/* English only. Reads/writes the kpi_ratings table                    */
/* (supabase/migrations/20261226-fullaccess-kpi-fees.sql — proposal    */
/* only, not run yet, so the table may not exist in the live database  */
/* and the page then shows an honest empty state).                     */
/* Lock rule: once the CEO review is done and the rating is locked,    */
/* it cannot be edited.                                                */
/* ------------------------------------------------------------------ */

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function monthLabel(y: number, m: number): string {
  return `${MONTH_NAMES[m]} ${y}`;
}

function stars(rating: number | null): string {
  if (rating === null) return "—";
  const full = Math.round(rating);
  return "★".repeat(full) + "☆".repeat(5 - full);
}

interface RatingRow {
  id: string;
  officer_id: string | null;
  officer_name: string;
  month: string;
  tl_score: number | null;
  hr_score: number | null;
  ceo_score: number | null;
  final_rating: number | null;
  kpi_score: number | null;
  tl_done: boolean;
  hr_done: boolean;
  ceo_done: boolean;
  status: string;
  locked: boolean;
}

const STATUS_LABEL: Record<string, { label: string; tone: "slate" | "amber" | "blue" | "green" }> = {
  not_started: { label: "Not started", tone: "slate" },
  one_side_done: { label: "One side done", tone: "amber" },
  ready_for_ceo: { label: "Ready for CEO review", tone: "blue" },
  ceo_reviewed: { label: "CEO reviewed", tone: "green" },
};

export default async function KpiRatingsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; tl?: string; hr?: string; error?: string }>;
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
  const monthDate = `${monthParam}-01`;
  const tlFilter = params.tl ?? "all";
  const hrFilter = params.hr ?? "all";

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
  const officerList = (officers ?? []) as { id: string; full_name: string }[];

  const { data: ratingsData, error: ratingsError } = await supabase
    .from("kpi_ratings")
    .select("*")
    .eq("month", monthDate)
    .order("officer_name");
  const ratings = (ratingsData ?? []) as RatingRow[];
  const tableMissing = !!ratingsError;

  // One row per officer: a stored rating, or an unrated placeholder.
  const byOfficer = new Map<string, RatingRow>();
  for (const r of ratings) {
    if (r.officer_id) byOfficer.set(r.officer_id, r);
  }
  const rows = officerList.map((o) => ({
    officer: o,
    rating: byOfficer.get(o.id) ?? null,
  }));

  const filtered = rows.filter(({ rating }) => {
    const tlDone = rating?.tl_done ?? false;
    const hrDone = rating?.hr_done ?? false;
    if (tlFilter === "pending" && tlDone) return false;
    if (tlFilter === "done" && !tlDone) return false;
    if (hrFilter === "pending" && hrDone) return false;
    if (hrFilter === "done" && !hrDone) return false;
    return true;
  });

  const total = officerList.length;
  const notStarted = rows.filter((r) => !r.rating || r.rating.status === "not_started").length;
  const oneSide = rows.filter((r) => r.rating?.status === "one_side_done").length;
  const readyCeo = rows.filter((r) => r.rating?.status === "ready_for_ceo").length;
  const ceoReviewed = rows.filter((r) => r.rating?.status === "ceo_reviewed").length;
  const tlComplete = rows.filter((r) => r.rating?.tl_done).length;
  const hrComplete = rows.filter((r) => r.rating?.hr_done).length;
  const ceoPending = total - ceoReviewed;

  return (
    <div className="space-y-4">
      <PageTitle
        title="KPI Ratings"
        subtitle={`Ratings for ${monthLabel(y, m - 1)}`}
      />

      {tableMissing && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm p-4">
          The KPI ratings table has not been set up in the database yet
          (migration 20261226-fullaccess-kpi-fees.sql is proposal-only and not
          run). Ratings below are empty until the migration runs — no figures
          are invented.
        </div>
      )}
      {!tableMissing && ceoPending > 0 && (
        <div className="rounded-2xl bg-blue-50 border border-blue-200 text-blue-900 text-sm p-4">
          TL and HR ratings are complete for {tlComplete}/{total} and{" "}
          {hrComplete}/{total} officers. CEO review is pending for{" "}
          {ceoPending} {ceoPending === 1 ? "officer" : "officers"}. Once the CEO
          completes the review, the ratings will be locked.
        </div>
      )}
      {!tableMissing && ceoPending === 0 && total > 0 && (
        <div className="rounded-2xl bg-green-50 border border-green-200 text-green-900 text-sm p-4">
          CEO review is complete for all {total} officers. Ratings are locked.
        </div>
      )}

      {/* Filters */}
      <Card>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="month" className={labelCls}>
              Month
            </label>
            <select id="month" name="month" defaultValue={monthParam} className={inputCls}>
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
              <option value="all">All</option>
              <option value="pending">Pending</option>
              <option value="done">Done</option>
            </select>
          </div>
          <div>
            <label htmlFor="hr" className={labelCls}>
              HR Rating
            </label>
            <select id="hr" name="hr" defaultValue={hrFilter} className={inputCls}>
              <option value="all">All</option>
              <option value="pending">Pending</option>
              <option value="done">Done</option>
            </select>
          </div>
          <button type="submit" className={btnGhost}>
            Apply
          </button>
        </form>
      </Card>

      {/* Summary strip — live counts for the selected month */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <StatCard label="All" value={String(total)} />
        <StatCard label="Not started" value={String(notStarted)} tone="slate" />
        <StatCard label="One side done" value={String(oneSide)} tone="amber" />
        <StatCard label="Ready for CEO review" value={String(readyCeo)} tone="blue" />
        <StatCard label="CEO reviewed" value={String(ceoReviewed)} tone="green" />
      </div>

      {/* Rate / update form */}
      <Card>
        <h2 className="font-bold mb-2">Record or update a rating — {monthLabel(y, m - 1)}</h2>
        <p className="text-xs text-slate-500 mb-3">
          Scores are out of 5. The final rating is the mean of the scores
          entered; the KPI score is out of 100. A locked rating cannot be
          changed.
        </p>
        <form action={saveRating} className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="month" value={monthParam} />
          <div>
            <label htmlFor="officer_id" className={labelCls}>
              Officer
            </label>
            <select id="officer_id" name="officer_id" className={inputCls} required>
              <option value="">Select officer</option>
              {officerList.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.full_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="tl_score" className={labelCls}>
              TL Score (0–5)
            </label>
            <input id="tl_score" name="tl_score" type="number" min="0" max="5" step="0.1" placeholder="—" className={inputCls} />
          </div>
          <div>
            <label htmlFor="hr_score" className={labelCls}>
              HR Score (0–5)
            </label>
            <input id="hr_score" name="hr_score" type="number" min="0" max="5" step="0.1" placeholder="—" className={inputCls} />
          </div>
          <div>
            <label htmlFor="ceo_score" className={labelCls}>
              CEO Score (0–5)
            </label>
            <input id="ceo_score" name="ceo_score" type="number" min="0" max="5" step="0.1" placeholder="—" className={inputCls} />
          </div>
          <div>
            <label htmlFor="kpi_score" className={labelCls}>
              KPI Score (0–100)
            </label>
            <input id="kpi_score" name="kpi_score" type="number" min="0" max="100" step="0.1" placeholder="—" className={inputCls} />
          </div>
          <button type="submit" className={btnPrimary}>
            Save Rating
          </button>
        </form>
        <p className="text-xs text-slate-500 mt-2">
          The officer name is saved with the rating. To update a row, select
          the same officer and month and save again.
        </p>
      </Card>

      {/* Ratings table */}
      <Card>
        <h2 className="font-bold mb-2">
          KPI Ratings — {monthLabel(y, m - 1)}
        </h2>
        {filtered.length === 0 ? (
          <EmptyState
            text={
              tableMissing
                ? "No KPI ratings table exists yet, so no ratings can be shown."
                : "No officers match the selected filters."
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[860px]">
              <thead>
                <tr className="text-left text-slate-500 border-b">
                  <th className="py-2 pr-2">#</th>
                  <th className="py-2 pr-2">Officer</th>
                  <th className="py-2 pr-2">TL Score</th>
                  <th className="py-2 pr-2">HR Score</th>
                  <th className="py-2 pr-2">CEO Score</th>
                  <th className="py-2 pr-2">Final Rating</th>
                  <th className="py-2 pr-2">KPI Score</th>
                  <th className="py-2 pr-2">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(({ officer, rating }, i) => {
                  const st = STATUS_LABEL[rating?.status ?? "not_started"];
                  return (
                    <tr key={officer.id} className="border-b last:border-0">
                      <td className="py-2 pr-2">{i + 1}</td>
                      <td className="py-2 pr-2 font-semibold">
                        {officer.full_name}
                        {rating?.locked && (
                          <span className="ml-2 text-xs font-semibold text-slate-500">Locked</span>
                        )}
                      </td>
                      <td className="py-2 pr-2">{rating?.tl_score ?? "—"}</td>
                      <td className="py-2 pr-2">{rating?.hr_score ?? "—"}</td>
                      <td className="py-2 pr-2">{rating?.ceo_score ?? "—"}</td>
                      <td className="py-2 pr-2">
                        {rating?.final_rating != null ? (
                          <span>
                            <span className="text-amber-500">{stars(rating.final_rating)}</span>{" "}
                            {rating.final_rating.toFixed(1)}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-2 pr-2">{rating?.kpi_score ?? "—"}</td>
                      <td className="py-2 pr-2">
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </td>
                      <td className="py-2 text-right whitespace-nowrap">
                        <Link
                          href={`/officer-performance?month=${monthParam}`}
                          className="text-blue-600 font-semibold mr-3"
                        >
                          View
                        </Link>
                        {rating && rating.ceo_done && !rating.locked && (
                          <form action={lockRating} className="inline">
                            <input type="hidden" name="rating_id" value={rating.id} />
                            <button type="submit" className="text-blue-600 font-semibold">
                              Lock
                            </button>
                          </form>
                        )}
                        {rating?.locked && (
                          <span className="text-slate-400 font-semibold">Locked</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-slate-500 mt-3">
          TL and HR scores are recorded first; once the CEO score is entered
          the row is ready to lock. Locked ratings cannot be edited.
        </p>
      </Card>
    </div>
  );
}
