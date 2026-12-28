import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState } from "@/components/ui";
import { SOURCE_LABELS } from "@/lib/constants";
import {
  CAMPUS_EN,
  WALKIN_STATUS_LABELS,
  WALKIN_STATUS_TONES,
  walkinStatus,
  fmtDateTime,
  dhakaDateOf,
  dhakaToday,
  buildHref,
  Pill,
  Pagination,
  btnBlue,
  btnWhite,
  type WalkinStatus,
} from "../walk-in/helpers";
import type { Visit } from "@/lib/types";
import { programShortCode } from "@/lib/programs";

export const dynamic = "force-dynamic";

interface AdminLeadInfo {
  program: string;
  source: string;
}

const STATUS_FILTERS = [
  { value: "", label: "All Status" },
  { value: "waiting", label: "Waiting" },
  { value: "admitted", label: "Admitted" },
  { value: "visited", label: "Visited" },
  { value: "booked", label: "Booked" },
  { value: "no_show", label: "No Show" },
  { value: "scheduled", label: "Scheduled" },
] as const;

const SOURCE_FILTERS = [
  { value: "", label: "All Sources" },
  { value: "walk_in", label: "Walk-in" },
  { value: "web", label: "Web" },
  { value: "facebook", label: "Facebook" },
  { value: "referral", label: "Referral" },
  { value: "phone", label: "Phone" },
] as const;

export default async function WalkInAdminPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const isAdmin =
    session.profile?.role === "super_admin" || session.profile?.role === "coordinator";
  const supabase = await createServerSupabase();

  if (!isAdmin) {
    return (
      <div className="space-y-4">
        <PageTitle title="Walk-in Admin" />
        <Card>
          <h2 className="font-bold mb-2">Not authorised</h2>
          <p className="text-sm text-slate-600">
            Only Super Admin and Coordinator can view Walk-in Admin. If you need
            access, please ask your Coordinator.
          </p>
          <div className="mt-4">
            <Link href="/walk-in-worklist" className={btnBlue}>
              Go to My Walk-in Worklist
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  const q = (params.q ?? "").trim();
  const campus = params.campus ?? "";
  const statusParam = params.status ?? "";
  const pill = params.pill ?? "";
  const officer = params.officer ?? "";
  const source = params.source ?? "walk_in";
  const from = params.from ?? "";
  const to = params.to ?? "";
  const page = Math.max(1, Number(params.page ?? "1") || 1);
  const perPage = [10, 25, 50, 100].includes(Number(params.per_page))
    ? Number(params.per_page)
    : 10;

  // --- Leads for the selected source (default: walk-in) ---
  let leadQuery = supabase
    .from("leads")
    .select("id, program, source")
    .limit(1000);
  if (source) leadQuery = leadQuery.eq("source", source);
  const { data: leadRows } = await leadQuery;
  const leadMap = new Map<string, AdminLeadInfo>();
  for (const l of leadRows ?? []) {
    leadMap.set(l.id, { program: l.program ?? "", source: l.source });
  }
  const leadIds = [...leadMap.keys()];

  let scoped: Visit[] = [];
  if (leadIds.length > 0) {
    const { data: visits } = await supabase
      .from("visits")
      .select("*")
      .in("lead_id", leadIds)
      .order("scheduled_for", { ascending: false })
      .limit(1000);
    scoped = (visits ?? []) as Visit[];
  }

  const { data: bookingRows } = await supabase
    .from("seat_bookings")
    .select("lead_id")
    .limit(1000);
  const bookedLeadIds = new Set((bookingRows ?? []).map((b) => b.lead_id));

  const withStatus = scoped.map((v) => ({
    visit: v,
    status: walkinStatus(v.status, bookedLeadIds.has(v.lead_id)) as WalkinStatus,
  }));

  // --- Summary pills (same definitions as the worklist; Handed Back = 0,
  // no matching status exists in the database) ---
  const now = new Date();
  const today = dhakaToday();
  const isOpen = (v: Visit) => v.status === "upcoming" || v.status === "due";
  const countStatus = (s: WalkinStatus) => withStatus.filter((w) => w.status === s).length;
  const counts = {
    all: withStatus.length,
    waiting: countStatus("waiting"),
    admitted: countStatus("admitted"),
    visited: countStatus("visited"),
    booked: countStatus("booked"),
    no_show: countStatus("no_show"),
    scheduled: countStatus("scheduled"),
    handed_back: 0,
    overdue: withStatus.filter((w) => isOpen(w.visit) && new Date(w.visit.scheduled_for) < now).length,
    today: withStatus.filter((w) => dhakaDateOf(w.visit.scheduled_for) === today).length,
  };

  const { data: officers } = await supabase
    .from("profiles")
    .select("id, full_name, role")
    .in("role", ["officer", "coordinator", "super_admin"])
    .order("full_name")
    .limit(100);

  // --- Table filters ---
  const qLower = q.toLowerCase();
  const filtered = withStatus.filter(({ visit: v, status }) => {
    if (campus && v.campus !== campus) return false;
    if (officer && v.assigned_officer_id !== officer) return false;
    if (statusParam && status !== statusParam) return false;
    if (pill) {
      if (pill === "overdue") {
        if (!(isOpen(v) && new Date(v.scheduled_for) < now)) return false;
      } else if (pill === "today") {
        if (dhakaDateOf(v.scheduled_for) !== today) return false;
      } else if (pill === "handed_back") {
        return false; // No "handed back" status exists in the database.
      } else if (status !== pill) {
        return false;
      }
    }
    const d = dhakaDateOf(v.scheduled_for);
    if (from && d < from) return false;
    if (to && d > to) return false;
    if (q) {
      const info = leadMap.get(v.lead_id);
      const hay = `${v.lead_name} ${info?.program ?? ""} ${v.assigned_officer_name}`.toLowerCase();
      if (!hay.includes(qLower)) return false;
    }
    return true;
  });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const safePage = Math.min(page, totalPages);
  const rows = filtered.slice((safePage - 1) * perPage, safePage * perPage);

  const pillHref = (p: string) =>
    buildHref("/walk-in-admin", { ...params, pill: p || undefined, page: "1" });
  const refreshHref = buildHref("/walk-in-admin", { ...params });
  const selectCls = "rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm";

  return (
    <div className="space-y-4">
      <PageTitle title="Walk-in Admin" subtitle="All walk-in visits across officers and campuses." />

      <Card>
        <div className="flex flex-wrap gap-2">
          <Pill href={pillHref("")} active={!pill} label="All" count={counts.all} />
          <Pill href={pillHref("waiting")} active={pill === "waiting"} label="Waiting" count={counts.waiting} />
          <Pill href={pillHref("admitted")} active={pill === "admitted"} label="Admitted" count={counts.admitted} />
          <Pill href={pillHref("visited")} active={pill === "visited"} label="Visited" count={counts.visited} />
          <Pill href={pillHref("booked")} active={pill === "booked"} label="Booked" count={counts.booked} />
          <Pill href={pillHref("no_show")} active={pill === "no_show"} label="No Show" count={counts.no_show} />
          <Pill href={pillHref("scheduled")} active={pill === "scheduled"} label="Scheduled" count={counts.scheduled} />
          <Pill href={pillHref("handed_back")} active={pill === "handed_back"} label="Handed Back" count={counts.handed_back} />
          <Pill href={pillHref("overdue")} active={pill === "overdue"} label="Overdue" count={counts.overdue} />
          <Pill href={pillHref("today")} active={pill === "today"} label="Today" count={counts.today} />
        </div>
        <p className="text-xs text-slate-500 mt-2">
          Overdue = open visit whose scheduled time has passed. Today = scheduled today.
          Handed Back always shows 0 — the visits table has no handed-back status.
        </p>
      </Card>

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div className="flex-1 min-w-48">
            <input
              name="q"
              defaultValue={q}
              placeholder="Search by name, program or officer"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <select name="campus" defaultValue={campus} className={selectCls}>
            <option value="">All Campuses</option>
            {Object.entries(CAMPUS_EN).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <select name="status" defaultValue={statusParam} className={selectCls}>
            {STATUS_FILTERS.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
          <select name="officer" defaultValue={officer} className={selectCls}>
            <option value="">All Officers</option>
            {(officers ?? []).map((o) => (
              <option key={o.id} value={o.id}>{o.full_name}</option>
            ))}
          </select>
          <select name="source" defaultValue={source} className={selectCls}>
            {SOURCE_FILTERS.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
          <div className="flex items-center gap-1">
            <label htmlFor="from" className="text-sm text-slate-600">From Date</label>
            <input id="from" name="from" type="date" defaultValue={from} className={selectCls} />
          </div>
          <div className="flex items-center gap-1">
            <label htmlFor="to" className="text-sm text-slate-600">To Date</label>
            <input id="to" name="to" type="date" defaultValue={to} className={selectCls} />
          </div>
          <button type="submit" className={btnBlue}>Filter</button>
          <Link href={refreshHref} className={btnWhite}>Refresh</Link>
        </form>
      </Card>

      <Card>
        {rows.length === 0 ? (
          <EmptyState text="No walk-in visits found." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-500 border-b">
                  <th className="py-2 pr-2 font-semibold">Student Name</th>
                  <th className="py-2 pr-2 font-semibold">Program</th>
                  <th className="py-2 pr-2 font-semibold">Campus</th>
                  <th className="py-2 pr-2 font-semibold">Visit Date &amp; Time</th>
                  <th className="py-2 pr-2 font-semibold">Officer</th>
                  <th className="py-2 pr-2 font-semibold">Status</th>
                  <th className="py-2 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ visit: v, status }) => (
                  <tr key={v.id} className="border-b last:border-0">
                    <td className="py-2.5 pr-2 font-semibold">
                      {v.lead_id ? (
                        <Link href={`/leads/${v.lead_id}`} className="text-blue-600 hover:underline">
                          {v.lead_name}
                        </Link>
                      ) : (
                        v.lead_name
                      )}
                    </td>
                    <td className="py-2.5 pr-2">{programShortCode(leadMap.get(v.lead_id)?.program ?? "") || "—"}</td>
                    <td className="py-2.5 pr-2">{CAMPUS_EN[v.campus] ?? v.campus}</td>
                    <td className="py-2.5 pr-2 whitespace-nowrap">{fmtDateTime(v.scheduled_for)}</td>
                    <td className="py-2.5 pr-2">{v.assigned_officer_name || "—"}</td>
                    <td className="py-2.5 pr-2">
                      <Badge tone={WALKIN_STATUS_TONES[status]}>{WALKIN_STATUS_LABELS[status]}</Badge>
                    </td>
                    <td className="py-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {v.lead_id && (
                          <Link href={`/leads/${v.lead_id}`} className="text-blue-600 font-semibold hover:underline">
                            View
                          </Link>
                        )}
                        {v.lead_id ? (
                          <Link href={`/leads/${v.lead_id}`} className={btnBlue}>Call</Link>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="mt-4">
          <Pagination base="/walk-in-admin" params={params} page={safePage} perPage={perPage} total={total} />
        </div>
        {source && source !== "walk_in" && (
          <p className="text-xs text-slate-500 mt-3">
            Showing visits for leads from source: {SOURCE_LABELS[source as keyof typeof SOURCE_LABELS] ?? source}.
          </p>
        )}
      </Card>

      {/* Live Monitor Boards */}
      <Card>
        <h2 className="font-bold mb-2">Live Monitor Boards</h2>
        <p className="text-sm text-slate-600 mb-3">
          Walk-in live monitor boards are only accessible from authorized IPs. The admin can add
          new devices by clicking the link.
        </p>
        <div className="flex flex-wrap gap-2">
          <a href="https://admission.su.edu.bd" target="_blank" rel="noopener noreferrer" className={btnBlue}>
            Panthapath Monitor
          </a>
          <a href="https://admission.su.edu.bd" target="_blank" rel="noopener noreferrer" className={btnBlue}>
            Mohakhali Monitor
          </a>
        </div>
      </Card>
    </div>
  );
}
