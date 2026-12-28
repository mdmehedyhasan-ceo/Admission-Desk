import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canSeeAllLeads } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState } from "@/components/ui";
import {
  CAMPUS_EN,
  walkinStatus,
  fmtDateTime,
  dhakaDateOf,
  dhakaToday,
  followupStatus,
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

interface WalkinLeadInfo {
  program: string;
  source: string;
  next_followup_at: string | null;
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

export default async function WalkInWorklistPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const isAdmin = canSeeAllLeads(session);
  const supabase = await createServerSupabase();

  const q = (params.q ?? "").trim();
  const campus = params.campus ?? "";
  const statusParam = params.status ?? "";
  const pill = params.pill ?? "";
  const officer = params.officer ?? "";
  const from = params.from ?? "";
  const to = params.to ?? "";
  const page = Math.max(1, Number(params.page ?? "1") || 1);
  const perPage = [10, 25, 50, 100].includes(Number(params.per_page))
    ? Number(params.per_page)
    : 10;

  // --- Walk-in visits: visits whose lead source is walk_in ---
  const { data: walkinLeads } = await supabase
    .from("leads")
    .select("id, program, source, next_followup_at")
    .eq("source", "walk_in")
    .limit(1000);
  const leadMap = new Map<string, WalkinLeadInfo>();
  for (const l of walkinLeads ?? []) {
    leadMap.set(l.id, {
      program: l.program ?? "",
      source: l.source,
      next_followup_at: l.next_followup_at ?? null,
    });
  }
  const leadIds = [...leadMap.keys()];

  let scoped: Visit[] = [];
  if (leadIds.length > 0) {
    let vquery = supabase
      .from("visits")
      .select("*")
      .in("lead_id", leadIds)
      .order("scheduled_for", { ascending: false })
      .limit(1000);
    if (!isAdmin) {
      // Officers see their own walk-ins (+ unassigned).
      vquery = vquery.or(
        `assigned_officer_id.eq.${session.authId},assigned_officer_id.is.null`
      );
    }
    const { data: visits } = await vquery;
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

  // --- Summary pills (signed-in officer's walk-ins; admins see all) ---
  // All = all walk-in visits in scope. Waiting/Admitted/Visited/Booked/
  // No Show/Scheduled = by derived status. Handed Back = 0 (no matching
  // status in the database). Overdue = open visit whose time has passed.
  // Today = scheduled today.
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

  // Officers for the filter dropdown (admins only; officers are forced to
  // their own rows, so the dropdown is hidden for them).
  const { data: officers } = isAdmin
    ? await supabase
        .from("profiles")
        .select("id, full_name, role")
        .in("role", ["officer", "coordinator", "super_admin"])
        .order("full_name")
        .limit(100)
    : { data: [] as { id: string; full_name: string; role: string }[] };

  // --- Table filters ---
  const qLower = q.toLowerCase();
  const filtered = withStatus.filter(({ visit: v, status }) => {
    if (campus && v.campus !== campus) return false;
    if (isAdmin && officer && v.assigned_officer_id !== officer) return false;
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
    buildHref("/walk-in-worklist", { ...params, pill: p || undefined, page: "1" });
  const refreshHref = buildHref("/walk-in-worklist", { ...params });
  const selectCls = "rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm";

  return (
    <div className="space-y-4">
      <PageTitle title="My Walk-in Worklist" subtitle="Your walk-in visits, with follow-up status." />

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
          {isAdmin && (
            <select name="officer" defaultValue={officer} className={selectCls}>
              <option value="">All Officers</option>
              {(officers ?? []).map((o) => (
                <option key={o.id} value={o.id}>{o.full_name}</option>
              ))}
            </select>
          )}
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
                  <th className="py-2 pr-2 font-semibold">Follow-up Status</th>
                  <th className="py-2 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ visit: v, status }) => {
                  const info = leadMap.get(v.lead_id);
                  const fu = followupStatus(info?.next_followup_at);
                  return (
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
                      <td className="py-2.5 pr-2">{programShortCode(info?.program ?? "") || "—"}</td>
                      <td className="py-2.5 pr-2">{CAMPUS_EN[v.campus] ?? v.campus}</td>
                      <td className="py-2.5 pr-2 whitespace-nowrap">{fmtDateTime(v.scheduled_for)}</td>
                      <td className="py-2.5 pr-2">{v.assigned_officer_name || "—"}</td>
                      <td className="py-2.5 pr-2">
                        <Badge tone={fu.tone}>{fu.label}</Badge>
                      </td>
                      <td className="py-2.5">
                        {v.lead_id ? (
                          <Link href={`/leads/${v.lead_id}`} className={btnBlue}>Call</Link>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="mt-4">
          <Pagination base="/walk-in-worklist" params={params} page={safePage} perPage={perPage} total={total} />
        </div>
      </Card>
    </div>
  );
}
