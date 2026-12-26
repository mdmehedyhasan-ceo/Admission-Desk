import { createServerSupabase } from "@/lib/supabase/server";
import { Card, StatCard } from "@/components/ui";
import { isContactLogRow } from "@/components/leads/log-contact-format";
import { MONTHLY_ADMISSION_TARGET as TEAM_MONTHLY_ADMISSION_TARGET } from "@/lib/constants";
import { parseDeskRange, type DeskProps } from "./deskShared";

/* ------------------------------------------------------------------ */
/* §9 — Progress: how your period is going.                            */
/*                                                                     */
/* Period = the current month's admission period (1st of the month     */
/* until today), the same period definition the My Performance page    */
/* uses (its "this-month" range).                                      */
/*                                                                     */
/* Target rule — read before changing:                                 */
/* - TEAM target: 64. It is the stored team target —                  */
/*   desk_stats() in schema.sql returns 'month_target': 64, and the   */
/*   same 64 is MONTHLY_ADMISSION_TARGET in src/lib/constants.ts.      */
/*   The whole-team view (teamScope, no member) uses it.               */
/* - INDIVIDUAL target: 40. There is NO stored per-officer target in  */
/*   the database (no targets table, no target column), so a single    */
/*   member's view — and the own view — use the 40 the My Performance  */
/*   page already shows its users (40 admissions for the current       */
/*   month, 30 for last month). It is that page's existing rule,       */
/*   reused here so the desk and My Performance agree — not a new      */
/*   number.                                                           */
/*   NOTE: desk_stats() returns 64 for ANY user (it is a per-user      */
/*   function with a hardcoded 64), and the admissions page calls 64   */
/*   "the per-person target" — so the 64-vs-40 split is a convention   */
/*   agreed for this desk, not a settled fact. If BOSS says the        */
/*   individual target is 64, change PERIOD_ADMISSION_TARGET to 64.    */
/* - Estimated incentive uses the app's only money rule: ৳500 per      */
/*   admission (home page / admissions page).                          */
/*                                                                     */
/* KPI rules:                                                          */
/* - Officer KPI Conversion Rate = admissions this period / (owned     */
/*   leads created this period minus dead numbers). A "dead number"    */
/*   is a lead whose lost_reason is "Bad Contact", or whose latest     */
/*   contact outcome is Wrong number / Switched off / Unreachable      */
/*   (the Bad Contacts worklist's definition).                         */
/* - Visit conversion = admissions this period from students who       */
/*   visited / completed visits this period.                           */
/* - Follow-up timeliness CANNOT be computed: the CRM stores only the  */
/*   lead's current next_followup_at — there is no follow-up history   */
/*   to tell whether a past follow-up was handled on time or missed.   */
/*   The card says so and shows the computable context instead.        */
/* ------------------------------------------------------------------ */

/** Individual monthly admission target, per the My Performance page. */
export const PERIOD_ADMISSION_TARGET = 40;

export const INCENTIVE_PER_ADMISSION = 500;

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const BAD_CONTACT_OUTCOMES = ["Wrong number", "Switched off", "Unreachable"];

function formatTaka(amount: number): string {
  return "৳" + Math.round(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export default async function DeskProgress({ session, teamScope, sp, member }: DeskProps) {
  const range = parseDeskRange(sp);
  const monthLabel = `${MONTH_NAMES[Number(range.startISO.slice(5, 7)) - 1]} ${range.startISO.slice(0, 4)}`;
  const officerName = member?.name ?? session.profile?.full_name ?? "";
  const memberScoped = !!member;
  const nowIso = new Date().toISOString();
  const supabase = await createServerSupabase();

  // Admissions this period (own: matched on followup_by name, as elsewhere).
  const { data: admissionsRaw } = await supabase
    .from("admissions")
    .select("*")
    .gte("admitted_on", range.startISO)
    .lte("admitted_on", range.endISO)
    .limit(1000);
  let admissions = (admissionsRaw ?? []) as {
    id: string;
    lead_id: string | null;
    admitted_on: string;
    followup_by: string;
  }[];
  if (memberScoped || !teamScope) admissions = admissions.filter((a) => a.followup_by === officerName);
  const achieved = admissions.length;
  // Whole-team view tracks against the stored TEAM target (64); a
  // single member (or the own view) tracks against the individual
  // My Performance target (40) — see the header note.
  const target = memberScoped || !teamScope ? PERIOD_ADMISSION_TARGET : TEAM_MONTHLY_ADMISSION_TARGET;
  const toGo = Math.max(0, target - achieved);
  const estimated = achieved * INCENTIVE_PER_ADMISSION;
  const progressPct = target > 0 ? Math.min(100, Math.round((achieved / target) * 100)) : 0;

  // Owned leads created this period (assignment proxy: created_at, as in
  // the desk range helper — the leads table has no assigned_at column).
  let leadsQ = supabase
    .from("leads")
    .select("id, created_at, lost_reason")
    .gte("created_at", range.startTs)
    .lte("created_at", range.endTs)
    .limit(5000);
  if (memberScoped) leadsQ = leadsQ.eq("owner_id", member.id);
  else if (!teamScope) leadsQ = leadsQ.eq("owner_id", session.authId);
  const { data: leadsRaw } = await leadsQ;
  const periodLeads = (leadsRaw ?? []) as {
    id: string;
    created_at: string;
    lost_reason: string | null;
  }[];
  const periodLeadIds = periodLeads.map((l) => l.id);

  // Dead numbers: lost_reason "Bad Contact", or latest contact outcome
  // Wrong number / Switched off / Unreachable.
  const deadIds = new Set<string>();
  for (const l of periodLeads) {
    if ((l.lost_reason ?? "").trim().toLowerCase() === "bad contact") deadIds.add(l.id);
  }
  if (periodLeadIds.length > 0) {
    const { data: notesRaw } = await supabase
      .from("lead_notes")
      .select("id, lead_id, kind, body, outcome, created_at")
      .in("lead_id", periodLeadIds)
      .order("created_at", { ascending: false })
      .limit(20000);
    const seen = new Set<string>();
    for (const n of (notesRaw ?? []) as {
      id: string;
      lead_id: string;
      kind: string;
      body: string;
      outcome: string;
      created_at: string;
    }[]) {
      if (seen.has(n.lead_id)) continue; // notes are newest-first: first is latest
      if (!isContactLogRow(n.kind, n.body)) continue;
      seen.add(n.lead_id);
      if (BAD_CONTACT_OUTCOMES.includes(n.outcome)) deadIds.add(n.lead_id);
    }
  }
  const deadCount = deadIds.size;
  const denominator = Math.max(0, periodLeads.length - deadCount);
  const kpiRate = denominator > 0 ? (achieved / denominator) * 100 : 0;

  // Visits this period, and admissions from students who visited.
  let visitsQ = supabase
    .from("visits")
    .select("id, lead_id, scheduled_for, status")
    .gte("scheduled_for", range.startTs)
    .lte("scheduled_for", range.endTs)
    .limit(10000);
  if (memberScoped) visitsQ = visitsQ.eq("assigned_officer_id", member.id);
  else if (!teamScope) visitsQ = visitsQ.eq("assigned_officer_id", session.authId);
  const { data: visitsRaw } = await visitsQ;
  const periodVisits = (visitsRaw ?? []) as {
    id: string;
    lead_id: string;
    scheduled_for: string;
    status: string;
  }[];
  const completedVisits = periodVisits.filter(
    (v) => v.status === "visited" || v.status === "admitted"
  ).length;
  const admLeadIds = [...new Set(admissions.map((a) => a.lead_id).filter((x): x is string => !!x))];
  let visitedLeadIds = new Set<string>();
  if (admLeadIds.length > 0) {
    const { data: admVisitsRaw } = await supabase
      .from("visits")
      .select("lead_id, status")
      .in("lead_id", admLeadIds)
      .in("status", ["visited", "admitted"])
      .limit(5000);
    visitedLeadIds = new Set(
      ((admVisitsRaw ?? []) as { lead_id: string }[]).map((v) => v.lead_id)
    );
  }
  const admissionsFromVisited = admissions.filter(
    (a) => a.lead_id && visitedLeadIds.has(a.lead_id)
  ).length;
  const visitConversion =
    completedVisits > 0 ? (admissionsFromVisited / completedVisits) * 100 : null;

  // Follow-up timeliness context (the rate itself is not computable — see
  // the header note). Due this period = leads whose current follow-up date
  // falls in the period; overdue now = active leads past their follow-up.
  let dueQ = supabase
    .from("leads")
    .select("id", { count: "exact", head: true })
    .not("next_followup_at", "is", null)
    .gte("next_followup_at", range.startTs)
    .lte("next_followup_at", nowIso)
    .not("stage", "in", '("admitted","rejected_lost")');
  if (memberScoped) dueQ = dueQ.eq("owner_id", member.id);
  else if (!teamScope) dueQ = dueQ.eq("owner_id", session.authId);
  const { count: dueThisPeriod } = await dueQ;
  let overdueQ = supabase
    .from("leads")
    .select("id", { count: "exact", head: true })
    .not("next_followup_at", "is", null)
    .lt("next_followup_at", `${range.endISO}T00:00:00+06:00`)
    .not("stage", "in", '("admitted","rejected_lost")');
  if (memberScoped) overdueQ = overdueQ.eq("owner_id", member.id);
  else if (!teamScope) overdueQ = overdueQ.eq("owner_id", session.authId);
  const { count: overdueNow } = await overdueQ;

  return (
    <div className="space-y-3">
      <div>
        <p className="text-xs font-bold tracking-widest text-blue-600">PROGRESS</p>
        <h2 className="text-lg font-bold leading-tight mt-0.5">How your period is going</h2>
        <p className="text-sm text-slate-500 mt-0.5">
          {monthLabel} · bound to the admission period, not to this month — the
          period runs from the 1st until today ({range.label}).
        </p>
      </div>

      {/* This period */}
      <Card>
        <h3 className="font-bold">This period</h3>
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 mt-3">
          <StatCard
            label="My Admissions"
            value={String(achieved)}
            sub="This admission period"
            tone="green"
          />
          <StatCard
            label="Target tracked"
            value={`${target}`}
            sub={`${toGo} to go`}
            tone="blue"
          />
          <StatCard
            label="Estimated this period"
            value={formatTaka(estimated)}
            sub={`Estimated at ${formatTaka(INCENTIVE_PER_ADMISSION)} per admission`}
            tone="green"
          />
        </div>
      </Card>

      {/* Period KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Admissions vs target
          </p>
          <p className="text-2xl font-bold leading-tight mt-1 text-slate-900">
            {progressPct}%
          </p>
          <div className="mt-2 h-3 rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full bg-blue-600 rounded-full"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {achieved} of {target} admissions. Progress against the target set
            for this period.{" "}
            {memberScoped || !teamScope
              ? "Target is the individual monthly target shown on My Performance — no per-officer target is stored in the database."
              : "Target is the stored team target (64, from desk_stats / MONTHLY_ADMISSION_TARGET)."}
          </p>
        </Card>
        <Card>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Officer KPI Conversion Rate
          </p>
          <p className="text-2xl font-bold leading-tight mt-1 text-slate-900">
            {denominator > 0 ? `${kpiRate.toFixed(1)}%` : "—"}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            {achieved} admissions / {denominator} owned leads created this
            period minus {deadCount} dead numbers.
          </p>
          <p className="text-xs text-slate-500 mt-1">
            The incentive formula: your owned leads created this period, minus
            dead numbers (lost as Bad Contact, or latest call Wrong number /
            Switched off / Unreachable).
          </p>
        </Card>
        <Card>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Follow-up timeliness
          </p>
          <p className="text-2xl font-bold leading-tight mt-1 text-slate-900">—</p>
          <p className="text-xs text-slate-500 mt-0.5">
            Share of follow-ups handled on time.
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Not measurable yet: the CRM stores only each lead&apos;s current
            next follow-up date, so past follow-ups cannot be rated on time
            or missed. {dueThisPeriod ?? 0} follow-ups came due this period;{" "}
            {overdueNow ?? 0} are overdue right now.
          </p>
        </Card>
        <Card>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Visit conversion
          </p>
          <p className="text-2xl font-bold leading-tight mt-1 text-slate-900">
            {visitConversion === null ? "—" : `${visitConversion.toFixed(1)}%`}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            Admissions from students who visited.
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {admissionsFromVisited} of {completedVisits} completed visits this
            period led to an admission
            {visitConversion === null ? " (no completed visits yet)" : ""}.
          </p>
        </Card>
      </div>
    </div>
  );
}
