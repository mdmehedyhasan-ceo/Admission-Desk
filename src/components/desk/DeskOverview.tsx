import { createServerSupabase } from "@/lib/supabase/server";
import { Card, StatCard } from "@/components/ui";
import { MONTHLY_ADMISSION_TARGET as TEAM_MONTHLY_ADMISSION_TARGET } from "@/lib/constants";
import { parseDeskRange, fmtDeltaPts, dhakaDateISO, type DeskProps } from "./deskShared";
import { PERIOD_ADMISSION_TARGET } from "./DeskProgress";

/* ------------------------------------------------------------------ */
/* §11 — Performance overview (at a glance).                           */
/*                                                                     */
/* Range: the current month, 1st until today (the funnel default),     */
/* shown as "01-12-2026 – 26-12-2026". Deltas compare with the         */
/* previous period of the same length immediately before (the          */
/* deskShared range helper computes it).                               */
/*                                                                     */
/* Rules:                                                              */
/* - Assigned leads: leads created in the period (the leads table has  */
/*   no assigned_at column, so created_at is the assignment proxy, as  */
/*   in the desk range helper). Owned by you (whole team for Super     */
/*   Admin / Coordinator).                                             */
/* - Overdue follow-ups: active leads whose next_followup_at is before */
/*   the start of today. A snapshot "right now" — no delta.            */
/* - Visits: visits with scheduled_for in the period. Visited: the     */
/*   same visits with status visited / admitted (completed visits).    */
/* - Admissions: admissions in the period from leads created in the    */
/*   same period ("Leads from this month") — this is why the number    */
/*   differs from the "This month: N admissions" line on the target    */
/*   card, which counts every admission in the period.                 */
/* - Conversion rate: admissions (from this month's leads) / assigned  */
/*   leads. Delta in percentage points.                                */
/* - Target achievement: every admission in the period / the           */
/*   individual monthly target (40 — the My Performance rule, see      */
/*   DeskProgress; no per-officer target is stored). "Behind" below    */
/*   100%, "Achieved" at 100%+.                                        */
/* - Pending actions: overdue calls (overdue follow-ups right now) +   */
/*   visits to act on (open visits — upcoming / due — whose scheduled  */
/*   time has passed).                                                 */
/* ------------------------------------------------------------------ */

/** Dhaka date ("YYYY-MM-DD") of a timestamp. */
function localISO(value: string): string {
  return dhakaDateISO(new Date(value));
}

function inWindow(iso: string, startISO: string, endISO: string): boolean {
  return iso >= startISO && iso <= endISO;
}

/** Percentage-change delta vs the previous period. */
function deltaLabel(cur: number, prev: number): { label: string; up: boolean | null } {
  if (prev === 0) return cur === 0 ? { label: "—", up: null } : { label: "new", up: true };
  const pct = ((cur - prev) / prev) * 100;
  if (pct === 0) return { label: "±0.0%", up: null };
  const sign = pct > 0 ? "+" : "−";
  return { label: `${sign}${Math.abs(pct).toFixed(1)}%`, up: pct > 0 };
}

function DeltaPill({ cur, prev }: { cur: number; prev: number }) {
  const { label, up } = deltaLabel(cur, prev);
  if (up === null) {
    return (
      <span className="inline-block rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">
        {label}
      </span>
    );
  }
  return (
    <span
      className={`inline-block rounded-full px-2 py-0.5 text-xs font-bold ${
        up ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"
      }`}
    >
      {up ? "↑" : "↓"} {label}
    </span>
  );
}

export default async function DeskOverview({ session, teamScope, sp, member }: DeskProps) {
  const range = parseDeskRange(sp);
  const officerName = member?.name ?? session.profile?.full_name ?? "";
  const memberScoped = !!member;
  const now = new Date();
  const supabase = await createServerSupabase();

  const curStart = range.startISO;
  const curEnd = range.endISO;
  const prevStart = range.prevStartISO;
  const prevEnd = range.prevEndISO;

  // Leads created across both windows (assignment proxy: created_at).
  let leadsQ = supabase
    .from("leads")
    .select("id, owner_id, created_at")
    .gte("created_at", `${prevStart}T00:00:00`)
    .lte("created_at", `${curEnd}T23:59:59`)
    .limit(10000);
  if (memberScoped) leadsQ = leadsQ.eq("owner_id", member.id);
  else if (!teamScope) leadsQ = leadsQ.eq("owner_id", session.authId);
  const { data: leadsRaw } = await leadsQ;
  const leads = (leadsRaw ?? []) as { id: string; owner_id: string | null; created_at: string }[];
  const leadCreatedISO = new Map(leads.map((l) => [l.id, localISO(l.created_at)]));
  const assignedCur = leads.filter((l) => inWindow(localISO(l.created_at), curStart, curEnd)).length;
  const assignedPrev = leads.filter((l) => inWindow(localISO(l.created_at), prevStart, prevEnd)).length;

  // Admissions across both windows.
  const { data: admissionsRaw } = await supabase
    .from("admissions")
    .select("*")
    .gte("admitted_on", prevStart)
    .lte("admitted_on", curEnd)
    .limit(2000);
  let admissions = (admissionsRaw ?? []) as {
    id: string;
    lead_id: string | null;
    admitted_on: string;
    followup_by: string;
  }[];
  if (memberScoped || !teamScope) admissions = admissions.filter((a) => a.followup_by === officerName);
  // Admissions from leads created in the same window ("Leads from this month").
  const admissionsFromLeads = (startISO: string, endISO: string) =>
    admissions.filter(
      (a) =>
        inWindow(a.admitted_on, startISO, endISO) &&
        a.lead_id !== null &&
        leadCreatedISO.has(a.lead_id) &&
        inWindow(leadCreatedISO.get(a.lead_id)!, startISO, endISO)
    ).length;
  const admissionsCur = admissionsFromLeads(curStart, curEnd);
  const admissionsPrev = admissionsFromLeads(prevStart, prevEnd);
  // Every admission in the current period (for the target card).
  const admissionsAllCur = admissions.filter((a) => inWindow(a.admitted_on, curStart, curEnd)).length;

  const conversionCur = assignedCur > 0 ? (admissionsCur / assignedCur) * 100 : 0;
  const conversionPrev = assignedPrev > 0 ? (admissionsPrev / assignedPrev) * 100 : 0;

  // Overdue follow-ups right now.
  let overdueQ = supabase
    .from("leads")
    .select("id", { count: "exact", head: true })
    .not("next_followup_at", "is", null)
    .lt("next_followup_at", `${curEnd}T00:00:00+06:00`)
    .not("stage", "in", '("admitted","rejected_lost")');
  if (memberScoped) overdueQ = overdueQ.eq("owner_id", member.id);
  else if (!teamScope) overdueQ = overdueQ.eq("owner_id", session.authId);
  const { count: overdueNow } = await overdueQ;

  // Visits across both windows.
  let visitsQ = supabase
    .from("visits")
    .select("id, lead_id, scheduled_for, status, assigned_officer_id")
    .gte("scheduled_for", `${prevStart}T00:00:00`)
    .lte("scheduled_for", `${curEnd}T23:59:59`)
    .limit(10000);
  if (memberScoped) visitsQ = visitsQ.eq("assigned_officer_id", member.id);
  else if (!teamScope) visitsQ = visitsQ.eq("assigned_officer_id", session.authId);
  const { data: visitsRaw } = await visitsQ;
  const visits = (visitsRaw ?? []) as {
    id: string;
    lead_id: string;
    scheduled_for: string;
    status: string;
    assigned_officer_id: string | null;
  }[];
  const visitsIn = (startISO: string, endISO: string) =>
    visits.filter((v) => inWindow(localISO(v.scheduled_for), startISO, endISO));
  const visitedIn = (startISO: string, endISO: string) =>
    visitsIn(startISO, endISO).filter((v) => v.status === "visited" || v.status === "admitted");
  const visitsCur = visitsIn(curStart, curEnd).length;
  const visitsPrev = visitsIn(prevStart, prevEnd).length;
  const visitedCur = visitedIn(curStart, curEnd).length;
  const visitedPrev = visitedIn(prevStart, prevEnd).length;

  // Visits to act on: open visits whose scheduled time has passed.
  const visitsToAct = visits.filter(
    (v) =>
      (v.status === "upcoming" || v.status === "due") &&
      new Date(v.scheduled_for).getTime() <= now.getTime()
  ).length;
  const pendingTotal = (overdueNow ?? 0) + visitsToAct;

  // Target achievement. Whole-team view tracks against the stored TEAM
  // target (64); a single member (or the own view) tracks against the
  // individual My Performance target (40) — same rule as DeskProgress.
  const target =
    memberScoped || !teamScope ? PERIOD_ADMISSION_TARGET : TEAM_MONTHLY_ADMISSION_TARGET;
  const achievementPct = target > 0 ? Math.round((admissionsAllCur / target) * 100) : 0;

  return (
    <Card>
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <p className="text-xs font-bold tracking-widest text-blue-600">AT A GLANCE</p>
          <h2 className="text-lg font-bold leading-tight mt-0.5">Performance overview</h2>
          <p className="text-sm text-slate-500 mt-0.5">Your results and workload this month.</p>
        </div>
        <span className="shrink-0 text-sm font-semibold text-blue-600">{range.label}</span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          label="Assigned leads"
          value={String(assignedCur)}
          sub="Owned by you"
          tone="blue"
        />
        <StatCard
          label="Overdue follow-ups"
          value={String(overdueNow ?? 0)}
          sub="Right now"
          tone="amber"
        />
        <StatCard
          label="Visits"
          value={String(visitsCur)}
          sub="Scheduled"
          tone="purple"
        />
        <StatCard
          label="Visited"
          value={String(visitedCur)}
          sub="Completed visits"
          tone="green"
        />
        <StatCard
          label="Admissions"
          value={String(admissionsCur)}
          sub="Leads from this month"
          tone="green"
        />
        <StatCard
          label="Conversion rate"
          value={`${conversionCur.toFixed(1)}%`}
          sub="Lead to admission (stage ratio)"
          tone="purple"
        />
        <StatCard
          label="Target achievement"
          value={`${achievementPct}%`}
          sub={`${admissionsAllCur} of ${target} · This month: ${admissionsAllCur} admissions`}
          tone="amber"
        />
        <StatCard
          label="Pending actions"
          value={String(pendingTotal)}
          sub="Across your workflow"
          tone="amber"
        />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-3 text-xs">
        <div className="flex items-center gap-2">
          <DeltaPill cur={assignedCur} prev={assignedPrev} />
          <span className="text-slate-500">vs previous period</span>
        </div>
        <div className="text-slate-500">
          <span className="inline-block rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-800">
            {overdueNow ?? 0} calls overdue
          </span>
        </div>
        <div className="flex items-center gap-2">
          <DeltaPill cur={visitsCur} prev={visitsPrev} />
          <span className="text-slate-500">vs previous period</span>
        </div>
        <div className="flex items-center gap-2">
          <DeltaPill cur={visitedCur} prev={visitedPrev} />
          <span className="text-slate-500">vs previous period</span>
        </div>
        <div className="flex items-center gap-2">
          <DeltaPill cur={admissionsCur} prev={admissionsPrev} />
          <span className="text-slate-500">vs previous period</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-block rounded-full bg-green-100 px-2 py-0.5 font-bold text-green-800">
            {fmtDeltaPts(conversionCur - conversionPrev)}
          </span>
          <span className="text-slate-500">vs previous period</span>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-block rounded-full px-2 py-0.5 font-bold ${
              achievementPct >= 100
                ? "bg-green-100 text-green-800"
                : "bg-amber-100 text-amber-800"
            }`}
          >
            {achievementPct >= 100 ? "Achieved" : "Behind"}
          </span>
          <span className="text-slate-500">
            {admissionsAllCur} of {target}
          </span>
        </div>
        <div className="text-slate-500">
          <span className="inline-block rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-800">
            {visitsToAct} visits to act on
          </span>
        </div>
      </div>

      <p className="text-xs text-slate-500 mt-3">
        Deltas compare with the previous {range.days} days ({range.prevLabel}).
        Admissions counts only admissions from leads created this month; the
        target card counts every admission this month ({admissionsAllCur}).
        Target is the individual monthly target shown on My Performance — no
        per-officer target is stored in the database.
      </p>
    </Card>
  );
}
