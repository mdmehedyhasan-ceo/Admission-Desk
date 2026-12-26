import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { Card, EmptyState } from "@/components/ui";
import {
  parseDeskRange,
  parseDeskFilters,
  firstParam,
  deskHref,
  fmtDMY,
  fmtRate,
  dhakaParts,
  dhakaMidnightUTC,
  dhakaStartOfDay,
  type DeskProps,
} from "./deskShared";

/**
 * §7 — Trend.
 *
 * Same range and same filters as the funnel (drange / dfrom / dto /
 * dsource / dprogram / dlevel / dstage / dcampus), same cohort rules:
 * leads created in the range, viewer-scoped, walk-in leads excluded.
 *
 * PER PERIOD:
 *   LEADS      leads assigned (created) in that sub-period.
 *   ADMISSIONS admissions with admitted_on in that sub-period, scoped
 *              to the viewer (team scope: all; otherwise the admission's
 *              lead belongs to the viewer, or the lead-less row's
 *              followup_by is the viewer — same fallback as
 *              home/page.tsx). Note the two columns count different
 *              cohorts on purpose: an admission in a week usually
 *              belongs to a lead assigned in an earlier week, so
 *              CONVERSION here is admissions ÷ leads assigned in the
 *              same sub-period, and it can exceed 100%.
 *   CONVERSION admissions / leads for that sub-period.
 * The bar width is the conversion, capped at 100% for display.
 *
 * BUCKETS: weekly = Monday–Sunday weeks inside the selected range,
 * clipped to the range at both ends; monthly = calendar months inside
 * the range, clipped the same way.
 */

type TrendKey = "weekly" | "monthly";

interface TrendLead {
  id: string;
  stage: string;
  source: string;
  program: string;
  program_level: string;
  campus: string | null;
  created_at: string;
  owner_id: string | null;
}

interface Bucket {
  label: string;
  start: Date;
  end: Date; // inclusive, local
}

/** Dhaka start-of-day of an instant (see deskShared). */
function startOfDay(d: Date): Date {
  return dhakaStartOfDay(d);
}

/** Whole days later; exact — Dhaka-midnight instants are 24h apart. */
function addDays(d: Date, n: number): Date {
  return new Date(d.getTime() + n * 86400000);
}

function weekBuckets(start: Date, end: Date): Bucket[] {
  const out: Bucket[] = [];
  // Monday of the week containing start (weekday of the Dhaka date).
  const { y, m, day } = dhakaParts(start);
  const dayOfWeek = new Date(Date.UTC(y, m - 1, day)).getUTCDay(); // 0 = Sunday
  let monday = addDays(start, -((dayOfWeek + 6) % 7));
  while (monday.getTime() <= end.getTime()) {
    const sunday = addDays(monday, 6);
    const bs = monday.getTime() < start.getTime() ? start : monday;
    const be = sunday.getTime() > end.getTime() ? end : sunday;
    out.push({
      label: `${fmtDMY(bs)} – ${fmtDMY(be)}`,
      start: startOfDay(bs),
      end: startOfDay(be),
    });
    monday = addDays(monday, 7);
  }
  return out;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function monthBuckets(start: Date, end: Date): Bucket[] {
  const out: Bucket[] = [];
  const sp = dhakaParts(start);
  let cur = dhakaMidnightUTC(sp.y, sp.m, 1);
  while (cur.getTime() <= end.getTime()) {
    const cp = dhakaParts(cur);
    const monthEnd = dhakaMidnightUTC(cp.y, cp.m + 1, 1);
    const lastDay = new Date(monthEnd.getTime() - 86400000);
    const bs = cur.getTime() < start.getTime() ? start : cur;
    const be = lastDay.getTime() > end.getTime() ? end : lastDay;
    out.push({
      label: `${MONTH_NAMES[cp.m - 1]} ${cp.y}`,
      start: startOfDay(bs),
      end: startOfDay(be),
    });
    cur = monthEnd;
  }
  return out;
}

export default async function DeskTrend({ session, teamScope, sp, member }: DeskProps) {
  const range = parseDeskRange(sp);
  const filters = parseDeskFilters(sp);
  const trendRaw = firstParam(sp, "dtrend");
  const trend: TrendKey = trendRaw === "monthly" ? "monthly" : "weekly";
  const supabase = await createServerSupabase();
  const officerName = member?.name ?? session.profile?.full_name ?? "";
  const memberScoped = !!member;

  const { data: leadsRaw } = await supabase
    .from("leads")
    .select("id, stage, source, program, program_level, campus, created_at, owner_id")
    .neq("source", "walk_in")
    .gte("created_at", range.startTs)
    .lte("created_at", range.endTs)
    .order("created_at")
    .limit(10000);
  let leads = (leadsRaw ?? []) as TrendLead[];
  if (memberScoped) leads = leads.filter((l) => l.owner_id === member.id);
  else if (!teamScope) leads = leads.filter((l) => l.owner_id === session.authId);
  leads = leads.filter(
    (l) =>
      (!filters.dsource || l.source === filters.dsource) &&
      (!filters.dprogram || l.program === filters.dprogram) &&
      (!filters.dlevel || l.program_level === filters.dlevel) &&
      (!filters.dstage || l.stage === filters.dstage) &&
      (!filters.dcampus || (l.campus ?? "") === filters.dcampus)
  );

  // Admissions in the range. For a non-team viewer, scope them to the
  // viewer's own leads (ids fetched separately, since the admission's
  // lead may have been assigned before this range).
  let ownLeadIds: Set<string> | null = null;
  if (memberScoped || !teamScope) {
    const { data: idsRaw } = await supabase
      .from("leads")
      .select("id")
      .eq("owner_id", memberScoped ? member.id : session.authId)
      .limit(10000);
    ownLeadIds = new Set((idsRaw ?? []).map((r) => r.id as string));
  }
  const { data: admissionsRaw } = await supabase
    .from("admissions")
    .select("id, lead_id, admitted_on, followup_by")
    .gte("admitted_on", range.startISO)
    .lte("admitted_on", range.endISO)
    .limit(5000);
  const admissions = (admissionsRaw ?? []).filter((a) => {
    if (!memberScoped && teamScope) return true;
    if (a.lead_id) return ownLeadIds?.has(a.lead_id) ?? false;
    return a.followup_by === officerName;
  });

  const buckets =
    trend === "weekly"
      ? weekBuckets(range.start, range.end)
      : monthBuckets(range.start, range.end);

  const rows = buckets.map((b) => {
    const bStart = b.start.getTime();
    const bEnd = b.end.getTime() + 86400000 - 1;
    const bucketLeads = leads.filter((l) => {
      const t = new Date(l.created_at).getTime();
      return t >= bStart && t <= bEnd;
    }).length;
    const bucketAdmissions = admissions.filter((a) => {
      const t = startOfDay(new Date(a.admitted_on)).getTime();
      return t >= bStart && t <= b.end.getTime();
    }).length;
    return {
      label: b.label,
      leads: bucketLeads,
      admissions: bucketAdmissions,
      rate: fmtRate(bucketAdmissions, bucketLeads),
    };
  });

  const totalLeads = leads.length;
  const totalAdmissions = admissions.length;
  const totalRate = fmtRate(totalAdmissions, totalLeads);

  return (
    <Card>
      <h2 className="text-lg font-bold text-slate-900">Trend</h2>
      <p className="text-sm text-slate-500 mt-0.5">
        {range.label} · {range.dayLabel} · same leads and filters as the funnel above
        (walk-ins excluded).
      </p>

      <div className="flex gap-1 mt-3">
        <Link
          href={deskHref(sp, { dtrend: "weekly" })}
          className={
            trend === "weekly"
              ? "px-3 py-1.5 rounded-full text-sm font-semibold bg-blue-600 text-white"
              : "px-3 py-1.5 rounded-full text-sm font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200"
          }
        >
          Weekly
        </Link>
        <Link
          href={deskHref(sp, { dtrend: "monthly" })}
          className={
            trend === "monthly"
              ? "px-3 py-1.5 rounded-full text-sm font-semibold bg-blue-600 text-white"
              : "px-3 py-1.5 rounded-full text-sm font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200"
          }
        >
          Monthly
        </Link>
      </div>

      {rows.length === 0 ? (
        <EmptyState text="No periods in this range." />
      ) : (
        <table className="w-full text-sm mt-3">
          <thead>
            <tr className="text-left text-slate-500 border-b">
              <th className="py-2 font-semibold">Period</th>
              <th className="py-2 font-semibold text-right">Leads</th>
              <th className="py-2 font-semibold text-right">Admissions</th>
              <th className="py-2 font-semibold text-right">Conversion</th>
              <th className="py-2 font-semibold" aria-label="Conversion bar" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="border-b last:border-0 align-middle">
                <td className="py-2 font-semibold text-slate-900">{r.label}</td>
                <td className="py-2 text-right">{r.leads}</td>
                <td className="py-2 text-right">{r.admissions}</td>
                <td className="py-2 text-right">
                  {r.leads > 0 ? `${r.rate.toFixed(1)}%` : "—"}
                </td>
                <td className="py-2 pl-3 w-40">
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-2 rounded-full bg-green-600"
                      style={{ width: `${Math.min(r.rate, 100)}%` }}
                    />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-bold text-slate-900">
              <td className="py-2">Total</td>
              <td className="py-2 text-right">{totalLeads}</td>
              <td className="py-2 text-right">{totalAdmissions}</td>
              <td className="py-2 text-right">
                {totalLeads > 0 ? `${totalRate.toFixed(1)}%` : "—"}
              </td>
              <td />
            </tr>
          </tfoot>
        </table>
      )}
      <p className="text-xs text-slate-500 mt-2">
        Leads are counted by the date they were assigned; admissions by the
        admitted date. An admission usually belongs to a lead assigned in
        an earlier period, so a period&apos;s conversion can exceed 100%.
      </p>
    </Card>
  );
}
