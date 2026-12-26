import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canSeeAllLeads } from "@/lib/auth";
import Link from "next/link";
import { PageTitle, Card, EmptyState, inputCls, labelCls, btnPrimary, btnGhost } from "@/components/ui";

export const dynamic = "force-dynamic";

/* ------------------------------------------------------------------ */
/* KPI Incidents — DataBrandix spec section 8. English only.           */
/*                                                                     */
/* SCHEMA GAP: there is NO kpi_incidents table in supabase/schema.sql, */
/* so no incident can be stored. The page therefore shows the honest   */
/* "0 Incidents Found" empty state, and the New Incident form is       */
/* rendered disabled with a note that reporting is not connected to    */
/* a database table yet. No table is invented.                         */
/* ------------------------------------------------------------------ */

const TYPES = [
  "Missed Follow-up",
  "False Data",
  "Late Arrival",
  "Unprofessional Behaviour",
  "Other",
];
const STATUSES = ["Pending", "Approved", "Rejected", "Resolved"];
const SEVERITIES = ["Low", "Medium", "High", "Critical"];
/* KPI areas from the DataBrandix second pass — all 0 incidents. */
const AREAS = [
  "All",
  "Communication",
  "Student Handling",
  "Compliance",
  "Knowledge",
] as const;

export default async function KpiIncidentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    officer?: string;
    type?: string;
    status?: string;
    severity?: string;
    from?: string;
    to?: string;
    area?: string;
  }>;
}) {
  const session = await requireUser();
  const supabase = await createServerSupabase();
  const params = await searchParams;
  const area = AREAS.includes(params.area as (typeof AREAS)[number])
    ? (params.area as (typeof AREAS)[number])
    : "All";

  const isAdmin = canSeeAllLeads(session);
  if (!isAdmin) {
    return (
      <div className="space-y-4">
        <PageTitle title="KPI Incidents" subtitle="Conduct and performance incidents" />
        <Card>
          <h2 className="font-bold mb-2">Not authorised</h2>
          <p className="text-sm text-slate-600">
            KPI Incidents are available to Super Admin and Coordinator roles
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

  const { data: officers } = await supabase
    .from("profiles")
    .select("id, full_name")
    .in("role", ["officer", "coordinator", "super_admin"])
    .order("full_name");
  const officerList = officers ?? [];

  return (
    <div className="space-y-4">
      <PageTitle
        title="KPI Incidents"
        subtitle="Conduct and performance incidents"
        action={
          <details className="relative">
            <summary className={`${btnPrimary} cursor-pointer list-none`}>
              + Log Incident
            </summary>
            <div className="absolute right-0 top-full mt-2 w-[320px] max-w-[90vw] bg-white rounded-2xl shadow-card border border-slate-200 p-4 z-10">
              <h2 className="font-bold mb-1">New Incident</h2>
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2 mb-3">
                Incident reporting is not connected to a database table yet.
                This form is disabled until a KPI incidents table is added.
              </p>
              <form>
                <label htmlFor="inc-title" className={labelCls}>
                  Title
                </label>
                <input
                  id="inc-title"
                  type="text"
                  className={inputCls}
                  placeholder="Incident title"
                  disabled
                />
                <div className="mt-3">
                  <label htmlFor="inc-officer" className={labelCls}>
                    Officer
                  </label>
                  <select id="inc-officer" className={inputCls} disabled>
                    <option>Select officer</option>
                    {officerList.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.full_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="mt-3">
                  <label htmlFor="inc-type" className={labelCls}>
                    Type
                  </label>
                  <select id="inc-type" className={inputCls} disabled>
                    {TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="mt-3">
                  <label htmlFor="inc-desc" className={labelCls}>
                    Description
                  </label>
                  <textarea
                    id="inc-desc"
                    className={inputCls}
                    rows={3}
                    placeholder="Describe the incident"
                    disabled
                  />
                </div>
                <button type="submit" className={`${btnPrimary} w-full mt-4`} disabled>
                  Submit Incident
                </button>
              </form>
            </div>
          </details>
        }
      />

      {/* Summary — 0 incidents, 0.00 points deducted (DataBrandix second pass). */}
      <div className="grid grid-cols-2 gap-3">
        <Card>
          <p className="text-xs font-semibold text-slate-500">Incidents</p>
          <p className="text-2xl font-bold mt-1">0</p>
          <p className="text-xs text-slate-500 mt-1">No incidents logged yet</p>
        </Card>
        <Card>
          <p className="text-xs font-semibold text-slate-500">Points Deducted</p>
          <p className="text-2xl font-bold mt-1">0.00</p>
          <p className="text-xs text-slate-500 mt-1">Reference — DataBrandix</p>
        </Card>
      </div>

      {/* KPI area tabs — all 0. */}
      <div className="flex flex-wrap gap-2">
        {AREAS.map((a) => (
          <Link
            key={a}
            href={`/kpi-incidents?area=${encodeURIComponent(a)}`}
            className={`text-sm font-semibold rounded-full px-3 py-1.5 ${area === a ? "bg-blue-600 text-white" : "bg-white border border-slate-300"}`}
          >
            {a} (0)
          </Link>
        ))}
      </div>

      {/* Filters */}
      <Card>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <div className="min-w-[200px] flex-1">
            <label htmlFor="q" className={labelCls}>
              Search by title or description
            </label>
            <input
              id="q"
              name="q"
              type="text"
              defaultValue={params.q ?? ""}
              placeholder="Search by title or description"
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="officer" className={labelCls}>
              Officer
            </label>
            <select
              id="officer"
              name="officer"
              defaultValue={params.officer ?? "all"}
              className={inputCls}
            >
              <option value="all">All Officers</option>
              {officerList.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.full_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="type" className={labelCls}>
              Type
            </label>
            <select
              id="type"
              name="type"
              defaultValue={params.type ?? "all"}
              className={inputCls}
            >
              <option value="all">All Types</option>
              {TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="status" className={labelCls}>
              Status
            </label>
            <select
              id="status"
              name="status"
              defaultValue={params.status ?? "all"}
              className={inputCls}
            >
              <option value="all">All Status</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="severity" className={labelCls}>
              Severity
            </label>
            <select
              id="severity"
              name="severity"
              defaultValue={params.severity ?? "all"}
              className={inputCls}
            >
              <option value="all">All Severity</option>
              {SEVERITIES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="from" className={labelCls}>
              From Date
            </label>
            <input
              id="from"
              name="from"
              type="date"
              defaultValue={params.from ?? ""}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="to" className={labelCls}>
              To Date
            </label>
            <input
              id="to"
              name="to"
              type="date"
              defaultValue={params.to ?? ""}
              className={inputCls}
            />
          </div>
          <button type="submit" className={btnGhost}>
            Apply
          </button>
        </form>
      </Card>

      {/* Empty state — no incidents table exists, so the count is honestly 0. */}
      <Card>
        <h2 className="font-bold text-lg">0 Incidents Found</h2>
        <div className="overflow-x-auto mt-2">
          <table className="w-full text-sm min-w-[720px]">
            <thead>
              <tr className="text-left text-slate-500 border-b">
                <th className="py-2 pr-2">Officer</th>
                <th className="py-2 pr-2">KPI Area</th>
                <th className="py-2 pr-2">Occurred On</th>
                <th className="py-2 pr-2">Deduction Points</th>
                <th className="py-2 pr-2">Description</th>
                <th className="py-2 pr-2">Logged By</th>
                <th className="py-2">Action</th>
              </tr>
            </thead>
          </table>
        </div>
        <EmptyState text="No incidents logged yet. There is no KPI incidents table in the database yet, so incidents cannot be stored or listed." />
      </Card>
    </div>
  );
}
