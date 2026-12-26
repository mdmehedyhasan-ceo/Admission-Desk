import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite, canSeeAllLeads } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, inputCls, labelCls } from "@/components/ui";
import { scheduleVisitForLead, updateVisitStatus } from "./actions";
import {
  CAMPUS_EN,
  VISIT_STATUS_LABELS,
  VISIT_STATUS_TONES,
  fmtDateTime,
  dhakaDateOf,
  dhakaToday,
  buildHref,
  Pill,
  Pagination,
  btnBlue,
  btnWhite,
  btnGreen,
} from "../walk-in/helpers";
import type { Visit } from "@/lib/types";

export const dynamic = "force-dynamic";

interface LeadInfo {
  email: string;
  mobile: string;
  next_followup_at: string | null;
}

const STATUS_FILTERS = [
  { value: "", label: "All Status" },
  { value: "scheduled", label: "Scheduled" },
  { value: "visited", label: "Visited" },
  { value: "no_show", label: "No Show" },
  { value: "rescheduled", label: "Rescheduled" },
  { value: "admitted", label: "Admitted" },
] as const;

export default async function VisitsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const isAdmin = canSeeAllLeads(session);
  const writable = canWrite(session);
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
  const leadParam = params.lead ?? "";

  // --- Scoped set (role scoping applied in code; RLS on visits allows any
  // logged-in read, so officers must only see their own + unassigned). ---
  let vquery = supabase
    .from("visits")
    .select("*")
    .order("scheduled_for", { ascending: false })
    .limit(1000);
  if (!isAdmin) {
    vquery = vquery.or(
      `assigned_officer_id.eq.${session.authId},assigned_officer_id.is.null`
    );
  }
  const { data: scopedRaw } = await vquery;
  const scoped = (scopedRaw ?? []) as Visit[];

  // --- Summary pill counts (each pill counts by its own rule) ---
  // Upcoming: open (upcoming/due) and scheduled in the future.
  // Due Today: open and scheduled today. Overdue: open and scheduled in the
  // past. Needs Action: open and scheduled today or earlier.
  // Missed Today: No Show and scheduled today.
  // Handed Back: no matching status exists in the visits table (see note
  // below the pills), so this is always 0.
  const now = new Date();
  const today = dhakaToday();
  const isOpen = (v: Visit) => v.status === "upcoming" || v.status === "due";
  const counts = {
    all: scoped.length,
    admitted: scoped.filter((v) => v.status === "admitted").length,
    visited: scoped.filter((v) => v.status === "visited").length,
    no_show: scoped.filter((v) => v.status === "no_show").length,
    rescheduled: scoped.filter((v) => v.status === "rescheduled").length,
    upcoming: scoped.filter((v) => isOpen(v) && new Date(v.scheduled_for) >= now).length,
    due_today: scoped.filter((v) => isOpen(v) && dhakaDateOf(v.scheduled_for) === today).length,
    overdue: scoped.filter((v) => isOpen(v) && new Date(v.scheduled_for) < now).length,
    missed_today: scoped.filter(
      (v) => v.status === "no_show" && dhakaDateOf(v.scheduled_for) === today
    ).length,
    needs_action: scoped.filter((v) => isOpen(v) && dhakaDateOf(v.scheduled_for) <= today).length,
    handed_back: 0,
  };

  // --- Lead details for search / next follow-up ---
  const leadIds = [...new Set(scoped.map((v) => v.lead_id).filter(Boolean))];
  const leadMap = new Map<string, LeadInfo>();
  if (leadIds.length > 0) {
    const { data: leadRows } = await supabase
      .from("leads")
      .select("id, email, mobile, next_followup_at")
      .in("id", leadIds);
    for (const l of leadRows ?? []) {
      leadMap.set(l.id, {
        email: l.email ?? "",
        mobile: l.mobile ?? "",
        next_followup_at: l.next_followup_at ?? null,
      });
    }
  }

  // --- Officers for the filter dropdown ---
  const { data: officers } = await supabase
    .from("profiles")
    .select("id, full_name, role")
    .in("role", ["officer", "coordinator", "super_admin"])
    .order("full_name")
    .limit(100);

  // --- Lead for the ?lead=<id> schedule form ---
  let scheduleLead: { id: string; name: string; campus: string | null } | null = null;
  if (leadParam) {
    const { data: lead } = await supabase
      .from("leads")
      .select("id, name, campus")
      .eq("id", leadParam)
      .single();
    if (lead) scheduleLead = lead;
  }

  // --- Table filters (applied in memory so pill counts stay overall) ---
  const qLower = q.toLowerCase();
  const filtered = scoped.filter((v) => {
    if (campus && v.campus !== campus) return false;
    if (officer && v.assigned_officer_id !== officer) return false;
    if (statusParam === "scheduled" && !isOpen(v)) return false;
    if (
      statusParam &&
      statusParam !== "scheduled" &&
      v.status !== statusParam
    )
      return false;
    if (pill) {
      if (pill === "admitted" || pill === "visited" || pill === "no_show" || pill === "rescheduled") {
        if (v.status !== pill) return false;
      } else if (pill === "upcoming") {
        if (!(isOpen(v) && new Date(v.scheduled_for) >= now)) return false;
      } else if (pill === "due_today") {
        if (!(isOpen(v) && dhakaDateOf(v.scheduled_for) === today)) return false;
      } else if (pill === "overdue") {
        if (!(isOpen(v) && new Date(v.scheduled_for) < now)) return false;
      } else if (pill === "missed_today") {
        if (!(v.status === "no_show" && dhakaDateOf(v.scheduled_for) === today)) return false;
      } else if (pill === "needs_action") {
        if (!(isOpen(v) && dhakaDateOf(v.scheduled_for) <= today)) return false;
      } else if (pill === "handed_back") {
        return false; // No "handed back" status exists in the database.
      }
    }
    const d = dhakaDateOf(v.scheduled_for);
    if (from && d < from) return false;
    if (to && d > to) return false;
    if (q) {
      const info = leadMap.get(v.lead_id);
      const hay = `${v.lead_name} ${info?.email ?? ""} ${info?.mobile ?? ""}`.toLowerCase();
      if (!hay.includes(qLower)) return false;
    }
    return true;
  });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const safePage = Math.min(page, totalPages);
  const rows = filtered.slice((safePage - 1) * perPage, safePage * perPage);

  const pillHref = (p: string) =>
    buildHref("/visits", { ...params, pill: p || undefined, page: "1" });
  const refreshHref = buildHref("/visits", { ...params });
  const selectCls = "rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm";

  return (
    <div className="space-y-4">
      <PageTitle title="Visit Management" subtitle={`${counts.all} visits in total`} />

      {/* Summary pills */}
      <Card>
        <div className="flex flex-wrap gap-2">
          <Pill href={pillHref("")} active={!pill} label="All" count={counts.all} />
          <Pill href={pillHref("admitted")} active={pill === "admitted"} label="Admitted" count={counts.admitted} />
          <Pill href={pillHref("visited")} active={pill === "visited"} label="Visited" count={counts.visited} />
          <Pill href={pillHref("no_show")} active={pill === "no_show"} label="No Show" count={counts.no_show} />
          <Pill href={pillHref("rescheduled")} active={pill === "rescheduled"} label="Rescheduled" count={counts.rescheduled} />
          <Pill href={pillHref("upcoming")} active={pill === "upcoming"} label="Upcoming" count={counts.upcoming} />
          <Pill href={pillHref("due_today")} active={pill === "due_today"} label="Due Today" count={counts.due_today} />
          <Pill href={pillHref("overdue")} active={pill === "overdue"} label="Overdue" count={counts.overdue} />
          <Pill href={pillHref("missed_today")} active={pill === "missed_today"} label="Missed Today" count={counts.missed_today} />
          <Pill href={pillHref("needs_action")} active={pill === "needs_action"} label="Needs Action" count={counts.needs_action} />
          <Pill href={pillHref("handed_back")} active={pill === "handed_back"} label="Handed Back" count={counts.handed_back} />
        </div>
        <p className="text-xs text-slate-500 mt-2">
          Pill definitions: Upcoming = open visit scheduled in the future; Due Today = open visit
          scheduled today; Overdue = open visit whose time has passed; Needs Action = open visit
          scheduled today or earlier; Missed Today = No Show scheduled today. Handed Back always
          shows 0 — the visits table has no handed-back status (see the note below the table).
        </p>
      </Card>

      {/* Schedule Visit form (?lead=<id>) */}
      {leadParam && writable && (
        <Card>
          <h2 className="font-bold mb-3">Schedule Visit</h2>
          {scheduleLead ? (
            <form action={scheduleVisitForLead} className="flex flex-wrap gap-2 items-end">
              <input type="hidden" name="lead_id" value={scheduleLead.id} />
              <div className="flex-1 min-w-48">
                <label className={labelCls} htmlFor="lead_name">Lead Name</label>
                <input id="lead_name" value={scheduleLead.name} readOnly className={inputCls + " bg-slate-100"} />
              </div>
              <div>
                <label className={labelCls} htmlFor="campus">Campus</label>
                <select id="campus" name="campus" defaultValue={scheduleLead.campus ?? "mohakhali"} className={inputCls}>
                  {Object.entries(CAMPUS_EN).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls} htmlFor="date">Date *</label>
                <input id="date" name="date" type="date" required className={inputCls} />
              </div>
              <div>
                <label className={labelCls} htmlFor="time">Time *</label>
                <input id="time" name="time" type="time" required className={inputCls} />
              </div>
              <div className="flex-1 min-w-48">
                <label className={labelCls} htmlFor="notes">Notes</label>
                <input id="notes" name="notes" placeholder="Visit notes" className={inputCls} />
              </div>
              <button type="submit" className={btnBlue}>Schedule Visit</button>
            </form>
          ) : (
            <p className="text-sm text-slate-500">Lead not found.</p>
          )}
        </Card>
      )}

      {/* Filters */}
      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div className="flex-1 min-w-48">
            <input
              name="q"
              defaultValue={q}
              placeholder="Search by name, email or mobile"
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
          <div className="flex items-center gap-1">
            <label htmlFor="from" className="text-sm text-slate-600">From Date</label>
            <input id="from" name="from" type="date" defaultValue={from} className={selectCls} />
          </div>
          <div className="flex items-center gap-1">
            <label htmlFor="to" className="text-sm text-slate-600">To Date</label>
            <input id="to" name="to" type="date" defaultValue={to} className={selectCls} />
          </div>
          {leadParam && <input type="hidden" name="lead" value={leadParam} />}
          <button type="submit" className={btnBlue}>Filter</button>
          <Link href={refreshHref} className={btnWhite}>Refresh</Link>
        </form>
      </Card>

      {/* Table */}
      <Card>
        {rows.length === 0 ? (
          <EmptyState text="No visits found." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-500 border-b">
                  <th className="py-2 pr-2 font-semibold">Lead Name</th>
                  <th className="py-2 pr-2 font-semibold">Campus</th>
                  <th className="py-2 pr-2 font-semibold">Scheduled For</th>
                  <th className="py-2 pr-2 font-semibold">Next Follow-up</th>
                  <th className="py-2 pr-2 font-semibold">Assigned Officer</th>
                  <th className="py-2 pr-2 font-semibold">Follow-up Responsible</th>
                  <th className="py-2 pr-2 font-semibold">Status</th>
                  <th className="py-2 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((v) => {
                  const info = leadMap.get(v.lead_id);
                  const canAct =
                    writable &&
                    (isAdmin || v.assigned_officer_id === session.authId) &&
                    v.status !== "visited" &&
                    v.status !== "admitted";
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
                      <td className="py-2.5 pr-2">{CAMPUS_EN[v.campus] ?? v.campus}</td>
                      <td className="py-2.5 pr-2 whitespace-nowrap">{fmtDateTime(v.scheduled_for)}</td>
                      <td className="py-2.5 pr-2 whitespace-nowrap">
                        {info?.next_followup_at ? fmtDateTime(info.next_followup_at) : "—"}
                      </td>
                      <td className="py-2.5 pr-2">{v.assigned_officer_name || "—"}</td>
                      <td className="py-2.5 pr-2">{v.followup_responsible || "—"}</td>
                      <td className="py-2.5 pr-2">
                        <Badge tone={VISIT_STATUS_TONES[v.status] ?? "slate"}>
                          {VISIT_STATUS_LABELS[v.status] ?? v.status}
                        </Badge>
                      </td>
                      <td className="py-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {v.lead_id && (
                            <Link href={`/leads/${v.lead_id}`} className="text-blue-600 font-semibold hover:underline">
                              View
                            </Link>
                          )}
                          {canAct && (
                            <form action={updateVisitStatus} className="flex gap-1.5">
                              <input type="hidden" name="id" value={v.id} />
                              <button type="submit" name="status" value="visited" className={btnGreen}>
                                Mark Visited
                              </button>
                              <button type="submit" name="status" value="no_show" className={btnWhite}>
                                No Show
                              </button>
                            </form>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="mt-4">
          <Pagination base="/visits" params={params} page={safePage} perPage={perPage} total={total} />
        </div>
        <p className="text-xs text-slate-500 mt-3">
          Note: the visits table only stores these statuses — upcoming, due, visited, admitted,
          no_show, rescheduled. “Scheduled” in the filters means upcoming or due. “Cancelled” and
          “Handed Back” from the DataBrandix screen have no matching status in the database, so
          they are not offered as filters and Handed Back always counts 0.
        </p>
      </Card>
    </div>
  );
}
