import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { Card, Badge, EmptyState } from "@/components/ui";
import { isContactLogRow } from "@/components/leads/log-contact-format";
import { STAGE_FILTER_OPTIONS } from "@/components/leads/StagePill";
import type { LeadStage } from "@/lib/types";
import {
  parseDeskRange,
  parseDeskFilters,
  firstParam,
  deskHref,
  distinctOptions,
  capitalize,
  fmtPct,
  fmtRate,
  fmtDelta,
  fmtDeltaPts,
  fmtDeltaDays,
  median,
  wholeDaysBetween,
  dhakaDayIndex,
  dhakaDayStartTs,
  type DeskProps,
} from "./deskShared";
import { programShortCode } from "@/lib/programs";

/**
 * §5 — Conversion & admissions funnel + Key rates.
 *
 * COHORT: leads created in the selected range (created_at is the proxy
 * for the assignment date — there is no assigned_at column), scoped to
 * the viewer (officers/counselors see only their own leads; Super Admin
 * / Coordinator see the team), with the dsource / dprogram / dlevel /
 * dstage / dcampus filters applied, and walk-in leads excluded (the
 * DataBrandix note: "Walk-ins are not counted here"). Every step is
 * "how far each cohort lead has got BY NOW" (current state), not as of
 * the end of the range.
 *
 * FUNNEL STEPS (each step's rule):
 *   Assigned        cohort size.
 *   Contacted       ≥1 contact-log lead_notes row on the lead
 *                   (isContactLogRow: kind=call, or kind=note with a
 *                   "[Channel] Prospects: …" header). For a non-team
 *                   viewer only logs the viewer authored count, matching
 *                   home/page.tsx.
 *   Qualified / Hot current stage is hot_call, OR temperature is hot
 *                   (the My Calls "Hot" chip rule), OR the lead has
 *                   already reached a later step (a visit, a seat
 *                   booking, an admission) — a lead that went straight
 *                   to a visit was qualified in practice. There is no
 *                   stage-change history table, so "ever reached Hot"
 *                   cannot be read from a timestamp; the current-stage
 *                   + downstream-evidence rule is what is used.
 *   Visit scheduled has a visits row, OR current stage is
 *                   visit_scheduled / visited / admitted.
 *   Visited         a visit with status visited (or admitted), OR
 *                   current stage visited / admitted, OR has a seat
 *                   booking or an admission (booking/admission imply
 *                   the student came).
 *   Seat booked     has a seat_bookings row (status other than
 *                   cancelled), OR is admitted.
 *   Admitted        has an admissions row, OR current stage is admitted.
 * The downstream-evidence clauses keep the funnel monotonic in the
 * normal flow; a step can still exceed the one before it when the
 * underlying rows disagree (e.g. a visit with no contact log) — the
 * real numbers are shown, with a negative drop rendered as a gain.
 *
 * SPARKLINES: a daily series is drawn ONLY where a real date exists:
 *   Assigned        leads created_at per day.
 *   Contacted       earliest contact-log created_at per lead, per day.
 *   Qualified / Hot NO date is recorded for reaching Hot — omitted.
 *   Visit scheduled earliest visits.created_at per lead, per day.
 *   Visited         scheduled_for date of visited/admitted visits.
 *   Seat booked     earliest seat_bookings.booked_at (fallback
 *                   created_at) per lead, per day.
 *   Admitted        admissions.admitted_on per day (leads admitted by
 *                   stage alone, with no admissions row, have no date
 *                   and are left out of the line).
 * A series counts only days inside the range, so a prev-period series
 * can sum to less than its step total when the step was reached after
 * the range ended. No line is ever invented.
 *
 * PREVIOUS PERIOD: the same number of days immediately before the
 * selected range, same tables, same rules. Deltas are current − prev.
 *
 * KEY RATES: Lead to admission = admitted / assigned; Visit to
 * admission = admitted / visited; Median days to admission = median of
 * (admitted_on − lead created_at) in whole days over admissions in the
 * range whose lead could be found. Rate deltas are in percentage
 * points; the median delta is in days.
 *
 * FETCH CAPS: leads 10,000 / notes 20,000 / visits 10,000 / bookings
 * 10,000 / admissions 5,000 rows. Past a cap the figures silently cover
 * only the fetched rows — a known limit, not a silent filter.
 */

const STAGE_RANK: Record<string, number> = {
  new_lead: 0,
  in_contact: 1,
  hot_call: 2,
  visit_scheduled: 3,
  visited: 4,
  admitted: 5,
  rejected_lost: -1,
};

const FUNNEL_COLORS = [
  "#2563eb", // Assigned
  "#475569", // Contacted
  "#7c3aed", // Qualified / Hot
  "#4f46e5", // Visit scheduled
  "#0891b2", // Visited
  "#d97706", // Seat booked
  "#059669", // Admitted
];

interface FunnelLead {
  id: string;
  stage: LeadStage;
  source: string;
  program: string;
  program_level: string;
  campus: string | null;
  temperature: string;
  created_at: string;
}

interface FunnelNote {
  id: string;
  lead_id: string;
  kind: string;
  body: string;
  author_id: string | null;
  created_at: string;
}

interface FunnelVisit {
  id: string;
  lead_id: string;
  status: string;
  scheduled_for: string;
  created_at: string;
}

interface FunnelBooking {
  id: string;
  lead_id: string;
  status: string;
  booked_at: string;
  created_at: string;
}

interface FunnelAdmission {
  id: string;
  lead_id: string | null;
  admitted_on: string;
  followup_by: string;
  created_at: string;
}

interface FunnelResult {
  counts: number[];
  /** Daily series per step (index matches counts); null = not computable. */
  series: (number[] | null)[];
}

/** Whole-day index of a timestamp's Dhaka date relative to the range
    start (Dhaka-midnight instant); -1 when unparseable. */
function dayIndex(iso: string, rangeStart: Date): number {
  return dhakaDayIndex(iso, rangeStart);
}

function computeFunnel(
  leads: FunnelLead[],
  notes: FunnelNote[],
  visits: FunnelVisit[],
  bookings: FunnelBooking[],
  admissions: FunnelAdmission[],
  rangeStart: Date,
  days: number
): FunnelResult {
  const leadIds = new Set(leads.map((l) => l.id));
  const byId = new Map(leads.map((l) => [l.id, l]));

  // Contact logs per lead (earliest first-contact date kept for the line).
  const contacted = new Set<string>();
  const firstContactDay = new Map<string, number>();
  for (const n of notes) {
    if (!leadIds.has(n.lead_id)) continue;
    if (!isContactLogRow(n.kind, n.body)) continue;
    contacted.add(n.lead_id);
    const idx = dayIndex(n.created_at, rangeStart);
    if (idx >= 0 && idx < days) {
      const prev = firstContactDay.get(n.lead_id);
      if (prev === undefined || idx < prev) firstContactDay.set(n.lead_id, idx);
    }
  }

  const visitsByLead = new Map<string, FunnelVisit[]>();
  for (const v of visits) {
    if (!leadIds.has(v.lead_id)) continue;
    const list = visitsByLead.get(v.lead_id);
    if (list) list.push(v);
    else visitsByLead.set(v.lead_id, [v]);
  }
  const bookingsByLead = new Map<string, FunnelBooking[]>();
  for (const b of bookings) {
    if (!leadIds.has(b.lead_id)) continue;
    if (b.status === "cancelled") continue;
    const list = bookingsByLead.get(b.lead_id);
    if (list) list.push(b);
    else bookingsByLead.set(b.lead_id, [b]);
  }
  const admittedByLead = new Map<string, FunnelAdmission>();
  for (const a of admissions) {
    if (!a.lead_id || !leadIds.has(a.lead_id)) continue;
    if (!admittedByLead.has(a.lead_id)) admittedByLead.set(a.lead_id, a);
  }

  const series: (number[] | null)[] = [
    new Array<number>(days).fill(0), // Assigned
    new Array<number>(days).fill(0), // Contacted
    null, // Qualified / Hot — no reaching-Hot date is recorded
    new Array<number>(days).fill(0), // Visit scheduled
    new Array<number>(days).fill(0), // Visited
    new Array<number>(days).fill(0), // Seat booked
    new Array<number>(days).fill(0), // Admitted
  ];
  const counts = [0, 0, 0, 0, 0, 0, 0];

  for (const lead of leads) {
    const rank = STAGE_RANK[lead.stage] ?? 0;
    const hasVisit = (visitsByLead.get(lead.id) ?? []).length > 0;
    const hasBooking = (bookingsByLead.get(lead.id) ?? []).length > 0;
    const admission = admittedByLead.get(lead.id);
    const isAdmitted = !!admission || lead.stage === "admitted";

    const reached = [
      true,
      contacted.has(lead.id),
      rank >= 2 || lead.temperature === "hot" || hasVisit || hasBooking || isAdmitted,
      hasVisit || rank >= 3,
      (visitsByLead.get(lead.id) ?? []).some(
        (v) => v.status === "visited" || v.status === "admitted"
      ) || rank >= 4 || hasBooking || isAdmitted,
      hasBooking || isAdmitted,
      isAdmitted,
    ];
    reached.forEach((r, i) => {
      if (r) counts[i] += 1;
    });

    // Daily series (only days inside the range count).
    const createdIdx = dayIndex(lead.created_at, rangeStart);
    if (createdIdx >= 0 && createdIdx < days) (series[0] as number[])[createdIdx] += 1;
    const fc = firstContactDay.get(lead.id);
    if (fc !== undefined) (series[1] as number[])[fc] += 1;
    if (hasVisit) {
      const firstVisit = [...(visitsByLead.get(lead.id) ?? [])].sort((a, b) =>
        a.created_at < b.created_at ? -1 : 1
      )[0];
      const vi = dayIndex(firstVisit.created_at, rangeStart);
      if (vi >= 0 && vi < days) (series[3] as number[])[vi] += 1;
      const visitedRow = (visitsByLead.get(lead.id) ?? []).find(
        (v) => v.status === "visited" || v.status === "admitted"
      );
      if (visitedRow) {
        const vd = dayIndex(visitedRow.scheduled_for, rangeStart);
        if (vd >= 0 && vd < days) (series[4] as number[])[vd] += 1;
      }
    }
    if (hasBooking) {
      const firstBooking = [...(bookingsByLead.get(lead.id) ?? [])].sort((a, b) =>
        (a.booked_at || a.created_at) < (b.booked_at || b.created_at) ? -1 : 1
      )[0];
      const bi = dayIndex(firstBooking.booked_at || firstBooking.created_at, rangeStart);
      if (bi >= 0 && bi < days) (series[5] as number[])[bi] += 1;
    }
    if (admission) {
      const ai = dayIndex(admission.admitted_on, rangeStart);
      if (ai >= 0 && ai < days) (series[6] as number[])[ai] += 1;
    }
  }
  return { counts, series };
}

/** Small inline SVG sparkline; null when there is nothing to draw. */
function Sparkline({ values, color }: { values: number[] | null; color: string }) {
  if (!values || values.length === 0) return null;
  const max = Math.max(...values, 0);
  if (max === 0) return null;
  const w = 120;
  const h = 36;
  if (values.length === 1) {
    return (
      <svg width={w} height={h} aria-hidden="true" className="shrink-0">
        <circle cx={w / 2} cy={h / 2} r="3" fill={color} />
      </svg>
    );
  }
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - 4 - (v / max) * (h - 8);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg width={w} height={h} aria-hidden="true" className="shrink-0">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

const STEP_LABELS = [
  "Assigned",
  "Contacted",
  "Qualified / Hot",
  "Visit scheduled",
  "Visited",
  "Seat booked",
  "Admitted",
];

export default async function DeskFunnel({ session, teamScope, sp, member }: DeskProps) {
  const range = parseDeskRange(sp);
  const filters = parseDeskFilters(sp);
  const supabase = await createServerSupabase();
  const officerName = member?.name ?? session.profile?.full_name ?? "";
  // Member scope (TL Desk ?show=) overrides the team / session rules.
  const memberScoped = !!member;

  // Leads created across [prevStart .. end] so the current and the
  // previous period come from one query; walk-ins excluded throughout.
  const { data: leadsRaw } = await supabase
    .from("leads")
    .select("id, stage, source, program, program_level, campus, temperature, created_at, owner_id")
    .neq("source", "walk_in")
    .gte("created_at", dhakaDayStartTs(range.prevStartISO))
    .lte("created_at", range.endTs)
    .order("created_at")
    .limit(10000);
  let scopedLeads = (leadsRaw ?? []) as (FunnelLead & { owner_id: string | null })[];
  if (memberScoped) scopedLeads = scopedLeads.filter((l) => l.owner_id === member.id);
  else if (!teamScope) scopedLeads = scopedLeads.filter((l) => l.owner_id === session.authId);

  // Filter dropdown options come from the range+scope set, before the
  // dsource/dprogram/dlevel/dstage/dcampus filters are applied.
  const sourceOptions = distinctOptions(scopedLeads.map((l) => l.source));
  const programOptions = distinctOptions(scopedLeads.map((l) => l.program));
  const levelOptions = distinctOptions(scopedLeads.map((l) => l.program_level));
  const campusOptions = distinctOptions(scopedLeads.map((l) => l.campus));

  const inFilters = (l: FunnelLead) =>
    (!filters.dsource || l.source === filters.dsource) &&
    (!filters.dprogram || l.program === filters.dprogram) &&
    (!filters.dlevel || l.program_level === filters.dlevel) &&
    (!filters.dstage || l.stage === filters.dstage) &&
    (!filters.dcampus || (l.campus ?? "") === filters.dcampus);

  // Numeric window checks: range bounds are Dhaka-midnight UTC
  // instants, so string comparison against "+00:00" timestamps would
  // misplace the 6 hours after UTC midnight.
  const createdMs = (iso: string) => new Date(iso).getTime();
  const inMs = (iso: string, s: number, e: number) => {
    const t = createdMs(iso);
    return t >= s && t <= e;
  };
  const curStartMs = range.start.getTime();
  const curEndMs = range.end.getTime() + 86400000 - 1;
  const prevStartMs = range.prevStart.getTime();
  const prevEndMs = range.prevEnd.getTime() + 86400000 - 1;

  const cohort = scopedLeads.filter(
    (l) => inMs(l.created_at, curStartMs, curEndMs) && inFilters(l)
  );
  const prevCohort = scopedLeads.filter(
    (l) => inMs(l.created_at, prevStartMs, prevEndMs) && inFilters(l)
  );

  const cohortIds = new Set([...cohort, ...prevCohort].map((l) => l.id));
  const leadCreatedAt = new Map(scopedLeads.map((l) => [l.id, l.created_at]));

  // Supporting rows for both periods (contact logs, visits, bookings,
  // admissions). Notes are capped at 20,000, latest first is NOT used
  // here — earliest contact per lead matters, so oldest first.
  const { data: notesRaw } = await supabase
    .from("lead_notes")
    .select("id, lead_id, kind, body, author_id, created_at")
    .gte("created_at", dhakaDayStartTs(range.prevStartISO))
    .order("created_at", { ascending: true })
    .limit(20000);
  let notes = (notesRaw ?? []) as FunnelNote[];
  // Non-team viewers see only logs they authored; a member view sees
  // only logs that member authored (home/page.tsx rule).
  if (memberScoped) notes = notes.filter((n) => n.author_id === member.id);
  else if (!teamScope) notes = notes.filter((n) => n.author_id === session.authId);

  const { data: visitsRaw } = await supabase
    .from("visits")
    .select("id, lead_id, status, scheduled_for, created_at")
    .limit(10000);
  const visits = ((visitsRaw ?? []) as FunnelVisit[]).filter((v) => cohortIds.has(v.lead_id));

  const { data: bookingsRaw } = await supabase
    .from("seat_bookings")
    .select("id, lead_id, status, booked_at, created_at")
    .limit(10000);
  const bookings = ((bookingsRaw ?? []) as FunnelBooking[]).filter((b) =>
    cohortIds.has(b.lead_id)
  );

  const { data: admissionsRaw } = await supabase
    .from("admissions")
    .select("id, lead_id, admitted_on, followup_by, created_at")
    .limit(5000);
  const admissionsAll = (admissionsRaw ?? []) as FunnelAdmission[];
  // An admission belongs to the funnel when its lead is in the cohort;
  // a lead-less row still counts for a non-team viewer when the officer
  // name matches (same fallback as home/page.tsx).
  const admissions = admissionsAll.filter(
    (a) =>
      (a.lead_id && cohortIds.has(a.lead_id)) ||
      (!a.lead_id && (memberScoped || !teamScope) && a.followup_by === officerName)
  );

  const current = computeFunnel(cohort, notes, visits, bookings, admissions, range.start, range.days);
  const prevDays = range.days;
  const prev = computeFunnel(
    prevCohort,
    notes,
    visits,
    bookings,
    admissions,
    range.prevStart,
    prevDays
  );

  // Largest drop (in count) between consecutive steps, current period.
  let largestDropIdx = -1;
  let largestDrop = 0;
  for (let i = 1; i < 7; i++) {
    const drop = current.counts[i - 1] - current.counts[i];
    if (drop > largestDrop) {
      largestDrop = drop;
      largestDropIdx = i;
    }
  }

  // Median days to admission, current vs previous period. An admission
  // counts only when its lead's created_at is known.
  const medianDays = (fromISO: string, toISO: string) => {
    const ds: number[] = [];
    let counted = 0;
    const scopedIds = new Set(scopedLeads.map((l) => l.id));
    for (const a of admissionsAll) {
      if (a.admitted_on < fromISO || a.admitted_on > toISO) continue;
      if ((memberScoped || !teamScope) && a.lead_id && !scopedIds.has(a.lead_id)) continue;
      if ((memberScoped || !teamScope) && !a.lead_id && a.followup_by !== officerName) continue;
      const created = a.lead_id ? leadCreatedAt.get(a.lead_id) : undefined;
      if (!created) continue;
      ds.push(wholeDaysBetween(created, a.admitted_on));
      counted += 1;
    }
    return { value: median(ds), counted };
  };
  const medNow = medianDays(range.startISO, range.endISO);
  const medPrev = medianDays(range.prevStartISO, range.prevEndISO);

  const assigned = current.counts[0];
  const visited = current.counts[4];
  const admitted = current.counts[6];
  const prevAssigned = prev.counts[0];
  const prevVisited = prev.counts[4];
  const prevAdmitted = prev.counts[6];

  const leadRate = fmtRate(admitted, assigned);
  const leadRatePrev = fmtRate(prevAdmitted, prevAssigned);
  const visitRate = fmtRate(admitted, visited);
  const visitRatePrev = fmtRate(prevAdmitted, prevVisited);

  const rangeTabs: { key: string; label: string }[] = [
    { key: "today", label: "Today" },
    { key: "period", label: "Period" },
    { key: "dates", label: "Dates" },
  ];
  const stageOptions = [
    ...STAGE_FILTER_OPTIONS,
    { value: "visited" as LeadStage, label: "Visited" },
  ];

  return (
    <Card>
      <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
        This month so far · Leads assigned to you
      </p>
      <h2 className="text-lg font-bold text-slate-900 mt-1">Conversion &amp; admissions</h2>
      <p className="text-sm text-slate-500 mt-0.5">
        The leads assigned to you in these dates, and how far each one has got by now.
        Walk-ins are not counted here.
      </p>

      {/* Range tabs + filter form (GET, so all filters submit together). */}
      <form method="get" className="mt-4 flex flex-wrap items-center gap-2">
        <div className="flex gap-1 bg-slate-900 rounded-full p-1">
          {rangeTabs.map((t) => (
            <Link
              key={t.key}
              href={deskHref(sp, { drange: t.key })}
              className={
                range.drange === t.key
                  ? "px-3 py-1.5 rounded-full text-sm font-semibold bg-blue-600 text-white"
                  : "px-3 py-1.5 rounded-full text-sm font-semibold text-slate-300 hover:text-white"
              }
            >
              {t.label}
            </Link>
          ))}
        </div>

        {range.drange === "dates" ? (
          <span className="flex items-center gap-1 text-sm">
            <input
              type="text"
              name="dfrom"
              defaultValue={range.dfrom}
              placeholder="DD-MM-YYYY"
              pattern="\d{2}-\d{2}-\d{4}"
              title="DD-MM-YYYY"
              className="w-32 rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
            />
            <span className="text-slate-400">–</span>
            <input
              type="text"
              name="dto"
              defaultValue={range.dto}
              placeholder="DD-MM-YYYY"
              pattern="\d{2}-\d{2}-\d{4}"
              title="DD-MM-YYYY"
              className="w-32 rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
            />
            <span className="text-xs text-slate-500">({range.dayLabel})</span>
          </span>
        ) : (
          <span className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700">
            {range.label} <span className="text-blue-600 font-normal">· {range.dayLabel}</span>
          </span>
        )}

        <input type="hidden" name="drange" value={range.drange} />
        <input type="hidden" name="dsrctab" value={firstParam(sp, "dsrctab")} />
        <input type="hidden" name="dtrend" value={firstParam(sp, "dtrend")} />
        {firstParam(sp, "range") ? (
          <input type="hidden" name="range" value={firstParam(sp, "range")} />
        ) : null}
        {firstParam(sp, "tab") ? (
          <input type="hidden" name="tab" value={firstParam(sp, "tab")} />
        ) : null}

        <select
          name="dsource"
          defaultValue={filters.dsource || "all"}
          aria-label="Lead source"
          className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm bg-white"
        >
          <option value="all">Lead Source · All</option>
          {sourceOptions.map((o) => (
            <option key={o} value={o}>
              {capitalize(o.replace("_", " "))}
            </option>
          ))}
        </select>
        <select
          name="dprogram"
          defaultValue={filters.dprogram || "all"}
          aria-label="Program"
          className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm bg-white"
        >
          <option value="all">Program · All</option>
          {programOptions.map((o) => (
            <option key={o} value={o}>
              {programShortCode(o)}
            </option>
          ))}
        </select>
        <select
          name="dlevel"
          defaultValue={filters.dlevel || "all"}
          aria-label="Program level"
          className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm bg-white"
        >
          <option value="all">Program Level · All</option>
          {levelOptions.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
        <select
          name="dstage"
          defaultValue={filters.dstage || "all"}
          aria-label="Stage"
          className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm bg-white"
        >
          <option value="all">Stage · All</option>
          {stageOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <select
          name="dcampus"
          defaultValue={filters.dcampus || "all"}
          aria-label="Campus"
          className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm bg-white"
        >
          <option value="all">Campus · All</option>
          {campusOptions.map((o) => (
            <option key={o} value={o}>
              {capitalize(o)}
            </option>
          ))}
        </select>

        <button
          type="submit"
          className="rounded-lg bg-blue-600 text-white text-sm font-semibold px-3 py-1.5 hover:bg-blue-700"
        >
          Apply filters
        </button>
        <Link href="?drange=period" className="text-sm font-semibold text-blue-600">
          Clear
        </Link>
      </form>

      {/* Funnel */}
      <h3 className="font-bold text-slate-900 mt-5 mb-2">Funnel</h3>
      {assigned === 0 ? (
        <EmptyState text="No leads assigned in this range." />
      ) : null}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {STEP_LABELS.map((label, i) => {
          const count = current.counts[i];
          const prevCount = i === 0 ? 0 : current.counts[i - 1];
          const share = i === 0 ? null : fmtPct(count, prevCount);
          const drop = i === 0 ? null : prevCount - count;
          const delta = count - prev.counts[i];
          const spark = current.series[i];
          return (
            <div
              key={label}
              className="rounded-xl border border-slate-200 bg-slate-50 p-4"
            >
              <p className="text-3xl font-bold leading-tight text-slate-900">{count}</p>
              <p className="text-sm font-semibold text-slate-700">{label}</p>
              {share !== null && (
                <p className="text-xs text-slate-500 mt-1">{share} of the step before</p>
              )}
              {drop !== null && (
                <p className="mt-1">
                  <Badge tone={drop > 0 ? "amber" : "green"}>
                    {drop >= 0
                      ? `Drop ${drop} (${fmtPct(drop, prevCount)})`
                      : `+${-drop} more than the step before`}
                    {largestDropIdx === i ? " · largest drop" : ""}
                  </Badge>
                </p>
              )}
              <div className="flex items-end justify-between gap-2 mt-2">
                <p className="text-xs text-slate-500">
                  <span className={delta < 0 ? "text-amber-600 font-semibold" : "text-slate-600 font-semibold"}>
                    {delta < 0 ? "↓" : delta > 0 ? "↑" : "·"} {fmtDelta(delta)}
                  </span>{" "}
                  vs previous period
                </p>
                <Sparkline values={spark} color={FUNNEL_COLORS[i]} />
              </div>
              {i === 2 && (
                <p className="text-xs text-slate-400 mt-1">
                  No daily line: no date is recorded for reaching Hot.
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Key rates */}
      <h3 className="font-bold text-slate-900 mt-6 mb-2">Key rates</h3>
      <div className="grid sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-3xl font-bold leading-tight text-slate-900">
            {assigned > 0 ? `${leadRate.toFixed(1)}%` : "—"}
          </p>
          <p className="text-sm font-semibold text-slate-700">Lead to admission</p>
          <p className="text-xs text-slate-500 mt-1">
            {admitted} / {assigned} admitted / assigned
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {fmtDeltaPts(leadRate - leadRatePrev)} vs previous period
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-3xl font-bold leading-tight text-slate-900">
            {visited > 0 ? `${visitRate.toFixed(1)}%` : "—"}
          </p>
          <p className="text-sm font-semibold text-slate-700">Visit to admission</p>
          <p className="text-xs text-slate-500 mt-1">
            {admitted} / {visited} admitted / visited
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {fmtDeltaPts(visitRate - visitRatePrev)} vs previous period
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-3xl font-bold leading-tight text-slate-900">
            {medNow.value !== null ? `${medNow.value.toFixed(1)} days` : "—"}
          </p>
          <p className="text-sm font-semibold text-slate-700">Median days to admission</p>
          <p className="text-xs text-slate-500 mt-1">
            {medNow.counted} admission{medNow.counted === 1 ? "" : "s"} counted
            {medNow.counted === 0 ? " — no admissions with a known lead in this range" : ""}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {medNow.value !== null && medPrev.value !== null
              ? `${fmtDeltaDays(medNow.value - medPrev.value)} vs previous period`
              : "No previous-period median to compare with"}
          </p>
        </div>
      </div>
      <p className="text-xs text-slate-500 mt-3">
        Compared with the same number of days just before: {range.prevLabel} ({range.dayLabel}).
        The stage filter, when set, filters the cohort by the lead&apos;s current stage.
        Filter options list only values present in this range.
      </p>
    </Card>
  );
}
