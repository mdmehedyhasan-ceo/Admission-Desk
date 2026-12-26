import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canSeeAllLeads } from "@/lib/auth";
import Link from "next/link";
import { PageTitle, Card, EmptyState, Badge, inputCls, labelCls, btnPrimary, btnGhost } from "@/components/ui";
import { logIncident, setIncidentStatus } from "./actions";

export const dynamic = "force-dynamic";

/* ------------------------------------------------------------------ */
/* KPI Incidents — DataBrandix spec section 8 + second pass.           */
/* English only. Reads/writes the kpi_incidents table                 */
/* (supabase/migrations/20261226-fullaccess-kpi-fees.sql — proposal    */
/* only, not run yet, so the table may not exist in the live database  */
/* and the page then shows an honest empty state).                     */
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
const AREAS = [
  "All",
  "Communication",
  "Student Handling",
  "Compliance",
  "Knowledge",
] as const;

const SEVERITY_TONE: Record<string, "slate" | "amber" | "blue" | "green" | "red"> = {
  Low: "slate",
  Medium: "blue",
  High: "amber",
  Critical: "red",
};
const STATUS_TONE: Record<string, "slate" | "amber" | "blue" | "green"> = {
  Pending: "amber",
  Approved: "green",
  Rejected: "slate",
  Resolved: "blue",
};

interface IncidentRow {
  id: string;
  officer_id: string | null;
  officer_name: string;
  title: string;
  description: string;
  type: string;
  severity: string;
  status: string;
  kpi_area: string | null;
  deduction_points: number;
  occurred_on: string;
  logged_by_name: string;
  created_at: string;
}

function fmtDate(d: string): string {
  const dt = new Date(d.length === 10 ? `${d}T00:00:00` : d);
  if (Number.isNaN(dt.getTime())) return d;
  return dt.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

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
  const officerList = (officers ?? []) as { id: string; full_name: string }[];

  const q = (params.q ?? "").trim();
  const officerFilter = params.officer ?? "all";
  const typeFilter = params.type ?? "all";
  const statusFilter = params.status ?? "all";
  const severityFilter = params.severity ?? "all";
  const from = params.from ?? "";
  const to = params.to ?? "";

  let query = supabase.from("kpi_incidents").select("*").order("occurred_on", { ascending: false });
  if (officerFilter !== "all") query = query.eq("officer_id", officerFilter);
  if (typeFilter !== "all") query = query.eq("type", typeFilter);
  if (statusFilter !== "all") query = query.eq("status", statusFilter);
  if (severityFilter !== "all") query = query.eq("severity", severityFilter);
  if (area !== "All") query = query.eq("kpi_area", area);
  if (from) query = query.gte("occurred_on", from);
  if (to) query = query.lte("occurred_on", to);
  if (q) query = query.or(`title.ilike.%${q}%,description.ilike.%${q}%`);

  const { data: incidentsData, error: incidentsError } = await query;
  const incidents = (incidentsData ?? []) as IncidentRow[];
  const tableMissing = !!incidentsError;

  const totalPoints = incidents.reduce((sum, i) => sum + (Number(i.deduction_points) || 0), 0);
  const areaCounts = new Map<string, number>();
  for (const a of AREAS.slice(1)) areaCounts.set(a, 0);
  for (const i of incidents) {
    if (i.kpi_area && areaCounts.has(i.kpi_area)) {
      areaCounts.set(i.kpi_area, (areaCounts.get(i.kpi_area) ?? 0) + 1);
    }
  }

  const areaQs = (a: string) => {
    const sp = new URLSearchParams();
    if (a !== "All") sp.set("area", a);
    if (q) sp.set("q", q);
    if (officerFilter !== "all") sp.set("officer", officerFilter);
    if (typeFilter !== "all") sp.set("type", typeFilter);
    if (statusFilter !== "all") sp.set("status", statusFilter);
    if (severityFilter !== "all") sp.set("severity", severityFilter);
    if (from) sp.set("from", from);
    if (to) sp.set("to", to);
    const s = sp.toString();
    return s ? `/kpi-incidents?${s}` : "/kpi-incidents";
  };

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
            <div className="absolute right-0 top-full mt-2 w-[340px] max-w-[90vw] bg-white rounded-2xl shadow-card border border-slate-200 p-4 z-10">
              <h2 className="font-bold mb-3">Log Incident</h2>
              <form action={logIncident} className="space-y-3">
                <div>
                  <label htmlFor="inc-title" className={labelCls}>
                    Title
                  </label>
                  <input id="inc-title" name="title" type="text" className={inputCls} placeholder="Incident title" required />
                </div>
                <div>
                  <label htmlFor="inc-officer" className={labelCls}>
                    Officer
                  </label>
                  <select id="inc-officer" name="officer_id" className={inputCls} required>
                    <option value="">Select officer</option>
                    {officerList.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.full_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="inc-type" className={labelCls}>
                      Type
                    </label>
                    <select id="inc-type" name="type" className={inputCls}>
                      {TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="inc-severity" className={labelCls}>
                      Severity
                    </label>
                    <select id="inc-severity" name="severity" className={inputCls}>
                      {SEVERITIES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="inc-area" className={labelCls}>
                      KPI Area
                    </label>
                    <select id="inc-area" name="kpi_area" className={inputCls}>
                      <option value="">—</option>
                      {AREAS.slice(1).map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="inc-points" className={labelCls}>
                      Deduction Points
                    </label>
                    <input id="inc-points" name="deduction_points" type="number" min="0" step="0.5" defaultValue="0" className={inputCls} />
                  </div>
                </div>
                <div>
                  <label htmlFor="inc-date" className={labelCls}>
                    Occurred On
                  </label>
                  <input id="inc-date" name="occurred_on" type="date" className={inputCls} />
                </div>
                <div>
                  <label htmlFor="inc-desc" className={labelCls}>
                    Description
                  </label>
                  <textarea id="inc-desc" name="description" className={inputCls} rows={3} placeholder="Describe the incident" />
                </div>
                <button type="submit" className={`${btnPrimary} w-full`}>
                  Submit Incident
                </button>
              </form>
            </div>
          </details>
        }
      />

      {tableMissing && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm p-4">
          The KPI incidents table has not been set up in the database yet
          (migration 20261226-fullaccess-kpi-fees.sql is proposal-only and not
          run). No incidents can be stored or listed until the migration runs.
        </div>
      )}

      {/* Summary */}
      <div className="grid grid-cols-2 gap-3">
        <Card>
          <p className="text-xs font-semibold text-slate-500">Incidents</p>
          <p className="text-2xl font-bold mt-1">{incidents.length}</p>
          <p className="text-xs text-slate-500 mt-1">
            {tableMissing ? "Table not set up yet" : "Matching the selected filters"}
          </p>
        </Card>
        <Card>
          <p className="text-xs font-semibold text-slate-500">Points Deducted</p>
          <p className="text-2xl font-bold mt-1">{totalPoints.toFixed(2)}</p>
          <p className="text-xs text-slate-500 mt-1">Sum of deduction points</p>
        </Card>
      </div>

      {/* KPI area tabs */}
      <div className="flex flex-wrap gap-2">
        {AREAS.map((a) => (
          <Link
            key={a}
            href={areaQs(a)}
            className={`text-sm font-semibold rounded-full px-3 py-1.5 ${area === a ? "bg-blue-600 text-white" : "bg-white border border-slate-300"}`}
          >
            {a} ({a === "All" ? incidents.length : (areaCounts.get(a) ?? 0)})
          </Link>
        ))}
      </div>

      {/* Filters */}
      <Card>
        <form method="get" className="flex flex-wrap items-end gap-3">
          {area !== "All" && <input type="hidden" name="area" value={area} />}
          <div className="min-w-[200px] flex-1">
            <label htmlFor="q" className={labelCls}>
              Search by title or description
            </label>
            <input id="q" name="q" type="text" defaultValue={q} placeholder="Search by title or description" className={inputCls} />
          </div>
          <div>
            <label htmlFor="officer" className={labelCls}>
              Officer
            </label>
            <select id="officer" name="officer" defaultValue={officerFilter} className={inputCls}>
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
            <select id="type" name="type" defaultValue={typeFilter} className={inputCls}>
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
            <select id="status" name="status" defaultValue={statusFilter} className={inputCls}>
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
            <select id="severity" name="severity" defaultValue={severityFilter} className={inputCls}>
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
            <input id="from" name="from" type="date" defaultValue={from} className={inputCls} />
          </div>
          <div>
            <label htmlFor="to" className={labelCls}>
              To Date
            </label>
            <input id="to" name="to" type="date" defaultValue={to} className={inputCls} />
          </div>
          <button type="submit" className={btnGhost}>
            Apply
          </button>
        </form>
      </Card>

      {/* Incidents table */}
      <Card>
        <h2 className="font-bold text-lg">{incidents.length} Incidents Found</h2>
        {incidents.length === 0 ? (
          <EmptyState
            text={
              tableMissing
                ? "No incidents logged yet. There is no KPI incidents table in the database yet, so incidents cannot be stored or listed."
                : "No incidents logged yet."
            }
          />
        ) : (
          <div className="overflow-x-auto mt-2">
            <table className="w-full text-sm min-w-[860px]">
              <thead>
                <tr className="text-left text-slate-500 border-b">
                  <th className="py-2 pr-2">Officer</th>
                  <th className="py-2 pr-2">Title</th>
                  <th className="py-2 pr-2">Type</th>
                  <th className="py-2 pr-2">KPI Area</th>
                  <th className="py-2 pr-2">Severity</th>
                  <th className="py-2 pr-2">Occurred On</th>
                  <th className="py-2 pr-2">Deduction Points</th>
                  <th className="py-2 pr-2">Description</th>
                  <th className="py-2 pr-2">Logged By</th>
                  <th className="py-2 pr-2">Status</th>
                  <th className="py-2">Action</th>
                </tr>
              </thead>
              <tbody>
                {incidents.map((i) => (
                  <tr key={i.id} className="border-b last:border-0 align-top">
                    <td className="py-2 pr-2 font-semibold">{i.officer_name || "—"}</td>
                    <td className="py-2 pr-2">{i.title}</td>
                    <td className="py-2 pr-2">{i.type}</td>
                    <td className="py-2 pr-2">{i.kpi_area ?? "—"}</td>
                    <td className="py-2 pr-2">
                      <Badge tone={SEVERITY_TONE[i.severity] ?? "slate"}>{i.severity}</Badge>
                    </td>
                    <td className="py-2 pr-2 whitespace-nowrap">{fmtDate(i.occurred_on)}</td>
                    <td className="py-2 pr-2">{Number(i.deduction_points).toFixed(2)}</td>
                    <td className="py-2 pr-2 max-w-[220px]">{i.description || "—"}</td>
                    <td className="py-2 pr-2">{i.logged_by_name || "—"}</td>
                    <td className="py-2 pr-2">
                      <Badge tone={STATUS_TONE[i.status] ?? "slate"}>{i.status}</Badge>
                    </td>
                    <td className="py-2 whitespace-nowrap">
                      {i.status === "Pending" && (
                        <form action={setIncidentStatus} className="inline">
                          <input type="hidden" name="incident_id" value={i.id} />
                          <input type="hidden" name="status" value="Approved" />
                          <button type="submit" className="text-blue-600 font-semibold mr-2">
                            Approve
                          </button>
                        </form>
                      )}
                      {i.status === "Pending" && (
                        <form action={setIncidentStatus} className="inline">
                          <input type="hidden" name="incident_id" value={i.id} />
                          <input type="hidden" name="status" value="Rejected" />
                          <button type="submit" className="text-blue-600 font-semibold mr-2">
                            Reject
                          </button>
                        </form>
                      )}
                      {i.status === "Approved" && (
                        <form action={setIncidentStatus} className="inline">
                          <input type="hidden" name="incident_id" value={i.id} />
                          <input type="hidden" name="status" value="Resolved" />
                          <button type="submit" className="text-blue-600 font-semibold">
                            Resolve
                          </button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
