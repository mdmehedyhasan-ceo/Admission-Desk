import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canSeeAllLeads } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState } from "@/components/ui";
import DeskHero from "@/components/desk/DeskHero";
import DeskToday from "@/components/desk/DeskToday";
import DeskDutyTomorrow from "@/components/desk/DeskDutyTomorrow";
import DeskFunnel from "@/components/desk/DeskFunnel";
import DeskSources from "@/components/desk/DeskSources";
import DeskTrend from "@/components/desk/DeskTrend";
import DeskWalkIn from "@/components/desk/DeskWalkIn";
import DeskProgress from "@/components/desk/DeskProgress";
import DeskMonth from "@/components/desk/DeskMonth";
import DeskOverview from "@/components/desk/DeskOverview";
import DeskDetails from "@/components/desk/DeskDetails";
import type { Lead, Visit } from "@/lib/types";
import { programShortCode } from "@/lib/programs";

export const dynamic = "force-dynamic";

/* ------------------------------------------------------------------ */
/* Local helpers (English). The shared format.ts only has Bengali      */
/* formatters, so dates/times are formatted here in DD-MM-YYYY +      */
/* 12-hour form, matching the DataBrandix style.                       */
/* ------------------------------------------------------------------ */

const STAGE_LABELS_EN: Record<string, string> = {
  new_lead: "New Lead",
  in_contact: "Stay In Contact",
  hot_call: "Hot Call",
  visit_scheduled: "Schedule Visit",
  visited: "Visited",
  admitted: "Admission Confirmed",
  rejected_lost: "Lost",
};

function formatDate(value: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}-${mm}-${d.getFullYear()}`;
}

function formatDateTime(value: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  let h = d.getHours();
  const ampm = h < 12 ? "am" : "pm";
  h = h % 12 === 0 ? 12 : h % 12;
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${formatDate(value)}, ${h}:${mm} ${ampm}`;
}

function formatTaka(amount: number): string {
  return "৳" + Math.round(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function capitalize(value: string | null): string {
  if (!value) return "—";
  return value.charAt(0).toUpperCase() + value.slice(1);
}

type RangeKey = "today" | "week" | "month";

const RANGES: { key: RangeKey; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "week", label: "This Week" },
  { key: "month", label: "This Month" },
];

function rangeBounds(range: RangeKey): { startDate: string; endDate: string; endTs: string } {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const isoDate = (d: Date) =>
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  if (range === "today") {
    const today = isoDate(now);
    return { startDate: today, endDate: today, endTs: `${today}T23:59:59` };
  }
  if (range === "week") {
    // Calendar week, Monday to Sunday.
    const day = now.getDay(); // 0 = Sunday
    const monday = new Date(now);
    monday.setDate(now.getDate() - ((day + 6) % 7));
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    return {
      startDate: isoDate(monday),
      endDate: isoDate(sunday),
      endTs: `${isoDate(sunday)}T23:59:59`,
    };
  }
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return {
    startDate: isoDate(first),
    endDate: isoDate(last),
    endTs: `${isoDate(last)}T23:59:59`,
  };
}

/** White card with a coloured left edge, uppercase label, large number. */
function KpiCard({
  label,
  value,
  sub,
  edge,
}: {
  label: string;
  value: string;
  sub?: string;
  edge: "amber" | "green" | "blue";
}) {
  const edgeCls =
    edge === "amber"
      ? "border-l-amber-500"
      : edge === "green"
        ? "border-l-green-500"
        : "border-l-blue-500";
  return (
    <div className={`bg-white rounded-xl shadow-card border border-slate-200 border-l-4 ${edgeCls} p-4`}>
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
        {label}
      </p>
      <p className="text-3xl font-bold leading-tight mt-1 text-slate-900">{value}</p>
      {sub && <p className="text-xs text-slate-500 mt-1">{sub}</p>}
    </div>
  );
}

const INCENTIVE_PER_ADMISSION = 500;

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const range: RangeKey =
    params.range === "week" || params.range === "month" ? params.range : "today";
  const tab = params.tab === "reports" ? "reports" : "overview";

  const session = await requireUser();
  const supabase = await createServerSupabase();
  const teamScope = canSeeAllLeads(session); // super_admin / coordinator see the whole team
  const officerName = session.profile?.full_name ?? "";
  const firstName = officerName.split(" ")[0] || "there";
  const { startDate, endDate, endTs } = rangeBounds(range);
  const now = new Date();
  const nowIso = now.toISOString();

  /* ---------------- KPI queries (real Supabase data) ---------------- */
  // FOLLOW-UPS DUE: leads with a follow-up due on or before the end of the
  // selected range, excluding admitted / lost leads.
  let followupsQ = supabase
    .from("leads")
    .select("id", { count: "exact", head: true })
    .not("next_followup_at", "is", null)
    .lte("next_followup_at", endTs)
    .not("stage", "in", '("admitted","rejected_lost")');
  if (!teamScope) followupsQ = followupsQ.eq("owner_id", session.authId);
  const { count: followupsDue } = await followupsQ;

  // ADMISSIONS: admissions rows in the selected range. admissions.followup_by
  // stores the officer's full name (not an id) — see desk_stats in schema.sql.
  let admissionsQ = supabase
    .from("admissions")
    .select("id", { count: "exact", head: true })
    .gte("admitted_on", startDate)
    .lte("admitted_on", endDate);
  if (!teamScope) admissionsQ = admissionsQ.eq("followup_by", officerName);
  const { count: admissionsCount } = await admissionsQ;
  const admissions = admissionsCount ?? 0;

  // CONTACTED: distinct leads with a call logged in the selected range.
  let callsQ = supabase
    .from("lead_notes")
    .select("lead_id")
    .eq("kind", "call")
    .gte("created_at", `${startDate}T00:00:00`)
    .lte("created_at", endTs);
  if (!teamScope) callsQ = callsQ.eq("author_id", session.authId);
  const { data: callNotes } = await callsQ;
  const contacted = new Set((callNotes ?? []).map((n) => n.lead_id)).size;

  const conversion = contacted > 0 ? Math.round((admissions / contacted) * 100) : 0;
  const incentive = admissions * INCENTIVE_PER_ADMISSION;

  /* ---------------- Worklists ---------------- */
  // My Visit Worklist: upcoming / due visits (overdue ones included).
  let visitsQ = supabase
    .from("visits")
    .select("id, lead_id, lead_name, campus, scheduled_for, status")
    .in("status", ["upcoming", "due"])
    .order("scheduled_for")
    .limit(10);
  if (!teamScope) visitsQ = visitsQ.eq("assigned_officer_id", session.authId);
  const { data: visits } = await visitsQ;

  // My Calls: owned leads that need a call — follow-up passed, or none set.
  let callsListQ = supabase
    .from("leads")
    .select("id, name, mobile, program, stage, next_followup_at")
    .not("stage", "in", '("admitted","rejected_lost")')
    .or(`next_followup_at.is.null,next_followup_at.lte.${nowIso}`)
    .order("next_followup_at", { ascending: true, nullsFirst: false })
    .limit(10);
  if (!teamScope) callsListQ = callsListQ.eq("owner_id", session.authId);
  const { data: callLeads } = await callsListQ;

  // Follow-up queue: due follow-ups, soonest first, capped at 20.
  let queueQ = supabase
    .from("leads")
    .select("id, name, mobile, program, stage, next_followup_at")
    .not("next_followup_at", "is", null)
    .lte("next_followup_at", nowIso)
    .not("stage", "in", '("admitted","rejected_lost")')
    .order("next_followup_at")
    .limit(20);
  if (!teamScope) queueQ = queueQ.eq("owner_id", session.authId);
  const { data: followupQueue } = await queueQ;

  // My Reports tab: admissions in range, grouped by program.
  let reportRows: { program: string; count: number }[] = [];
  if (tab === "reports") {
    let admQ = supabase
      .from("admissions")
      .select("program")
      .gte("admitted_on", startDate)
      .lte("admitted_on", endDate)
      .limit(500);
    if (!teamScope) admQ = admQ.eq("followup_by", officerName);
    const { data: admRows } = await admQ;
    const byProgram = new Map<string, number>();
    for (const row of admRows ?? []) {
      const program = programShortCode(row.program || "Unknown");
      byProgram.set(program, (byProgram.get(program) ?? 0) + 1);
    }
    reportRows = [...byProgram.entries()]
      .map(([program, count]) => ({ program, count }))
      .sort((a, b) => b.count - a.count);
  }

  const rangeLabel =
    range === "today" ? "Today" : range === "week" ? "This Week" : "This Month";
  const pillHref = (r: RangeKey) => `/home?range=${r}&tab=${tab}`;
  const tabHref = (t: "overview" | "reports") => `/home?range=${range}&tab=${t}`;

  const kpis = (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <KpiCard
        label="Follow-ups Due"
        value={String(followupsDue ?? 0)}
        sub={`${rangeLabel} · due by ${formatDate(endDate)}`}
        edge="amber"
      />
      <KpiCard
        label="Admissions"
        value={String(admissions)}
        sub={rangeLabel}
        edge="green"
      />
      <KpiCard
        label="Conversion"
        value={`${conversion}%`}
        sub={`${admissions} of ${contacted} leads contacted · ${rangeLabel}`}
        edge="blue"
      />
      <KpiCard
        label="My Incentive (Estimated)"
        value={formatTaka(incentive)}
        sub={`Estimated at ${formatTaka(INCENTIVE_PER_ADMISSION)} per admission`}
        edge="green"
      />
    </div>
  );

  return (
    <div className="space-y-4">
      <PageTitle
        title={`Welcome back, ${firstName}`}
        subtitle="Your own admission work at a glance."
        action={
          <div className="flex gap-1 bg-white border border-slate-200 rounded-full p-1 shrink-0">
            {RANGES.map((r) => (
              <Link
                key={r.key}
                href={pillHref(r.key)}
                className={
                  range === r.key
                    ? "px-3 py-1.5 rounded-full text-sm font-semibold bg-blue-600 text-white"
                    : "px-3 py-1.5 rounded-full text-sm font-semibold text-slate-600 hover:bg-slate-100"
                }
              >
                {r.label}
              </Link>
            ))}
          </div>
        }
      />

      {/* Tabs */}
      <div className="flex gap-6 border-b border-slate-200">
        <Link
          href={tabHref("overview")}
          className={
            tab === "overview"
              ? "pb-2 text-sm font-semibold text-blue-600 border-b-2 border-blue-600 -mb-px"
              : "pb-2 text-sm font-semibold text-slate-500 hover:text-slate-700"
          }
        >
          Overview
        </Link>
        <Link
          href={tabHref("reports")}
          className={
            tab === "reports"
              ? "pb-2 text-sm font-semibold text-blue-600 border-b-2 border-blue-600 -mb-px"
              : "pb-2 text-sm font-semibold text-slate-500 hover:text-slate-700"
          }
        >
          My Reports
        </Link>
      </div>

      {tab === "reports" ? (
        <div className="space-y-4">
          {kpis}
          <Card>
            <h2 className="font-bold mb-1">Admissions by Program — {rangeLabel}</h2>
            <p className="text-xs text-slate-500 mb-3">
              {teamScope
                ? "Whole team"
                : "Your admissions"}{" "}
              from {formatDate(startDate)} to {formatDate(endDate)}. Incentive is
              estimated at {formatTaka(INCENTIVE_PER_ADMISSION)} per admission.
            </p>
            {reportRows.length === 0 ? (
              <EmptyState text="No admissions yet in this period." />
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-slate-500 border-b">
                    <th className="py-2 font-semibold">Program</th>
                    <th className="py-2 font-semibold text-right">Admissions</th>
                    <th className="py-2 font-semibold text-right">
                      Estimated Incentive
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {reportRows.map((row) => (
                    <tr key={row.program} className="border-b last:border-0">
                      <td className="py-2 font-semibold">{row.program}</td>
                      <td className="py-2 text-right">{row.count}</td>
                      <td className="py-2 text-right">
                        {formatTaka(row.count * INCENTIVE_PER_ADMISSION)}
                      </td>
                    </tr>
                  ))}
                  <tr className="font-bold">
                    <td className="py-2">Total</td>
                    <td className="py-2 text-right">{admissions}</td>
                    <td className="py-2 text-right">{formatTaka(incentive)}</td>
                  </tr>
                </tbody>
              </table>
            )}
          </Card>
        </div>
      ) : (
        <>
          {kpis}

          {/* My Admission Desk — rebuilt to the Admission Officer desk in
              DataBrandix (7 screenshots, 2026-12-26). Each section is a
              server component under src/components/desk/; every figure is
              computed live there. The old inline desk block was removed
              with its data fetching — see the components for the rules. */}
          <DeskHero session={session} teamScope={teamScope} sp={params} />
          <DeskToday session={session} teamScope={teamScope} sp={params} />
          <DeskDutyTomorrow session={session} teamScope={teamScope} sp={params} />
          <DeskFunnel session={session} teamScope={teamScope} sp={params} />
          <div className="grid lg:grid-cols-2 gap-4">
            <DeskSources session={session} teamScope={teamScope} sp={params} />
            <DeskTrend session={session} teamScope={teamScope} sp={params} />
          </div>
          <DeskWalkIn session={session} teamScope={teamScope} sp={params} />
          <DeskProgress session={session} teamScope={teamScope} sp={params} />
          <DeskMonth session={session} teamScope={teamScope} sp={params} />
          <DeskOverview session={session} teamScope={teamScope} sp={params} />
          <DeskDetails session={session} teamScope={teamScope} sp={params} />

          <div className="grid lg:grid-cols-2 gap-4">
            {/* My Visit Worklist */}
            <Card>
              <h2 className="font-bold mb-2">My Visit Worklist</h2>
              {(visits ?? []).length === 0 ? (
                <EmptyState text="No upcoming visits." />
              ) : (
                <ul className="divide-y">
                  {(visits as Visit[]).map((v) => {
                    const overdue = new Date(v.scheduled_for).getTime() < Date.now();
                    return (
                      <li key={v.id}>
                        <Link
                          href="/visits"
                          className="py-2.5 flex items-center justify-between gap-2"
                        >
                          <span className="min-w-0">
                            <span className="font-semibold text-sm block truncate">
                              {v.lead_name}
                            </span>
                            <span className="block text-xs text-slate-500">
                              {capitalize(v.campus)} • {formatDateTime(v.scheduled_for)}
                            </span>
                          </span>
                          {overdue && <Badge tone="red">OVERDUE</Badge>}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
              <Link href="/visits" className="text-sm text-su-purple font-semibold">
                All visits →
              </Link>
            </Card>

            {/* My Calls */}
            <Card>
              <h2 className="font-bold mb-2">My Calls</h2>
              {(callLeads ?? []).length === 0 ? (
                <EmptyState text="No calls pending." />
              ) : (
                <ul className="divide-y">
                  {(callLeads as Lead[]).map((l) => {
                    const overdue =
                      !!l.next_followup_at &&
                      new Date(l.next_followup_at).getTime() < Date.now();
                    return (
                      <li key={l.id}>
                        <Link
                          href={`/leads/${l.id}`}
                          className="py-2.5 flex items-center justify-between gap-2"
                        >
                          <span className="min-w-0">
                            <span className="font-semibold text-sm block truncate">
                              {l.name}
                            </span>
                            <span className="block text-xs text-slate-500">
                              {l.mobile}
                              {l.next_followup_at
                                ? ` • Follow-up: ${formatDate(l.next_followup_at)}`
                                : " • No follow-up set"}
                            </span>
                          </span>
                          {overdue && <Badge tone="red">OVERDUE</Badge>}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
              <Link href="/leads" className="text-sm text-su-purple font-semibold">
                All leads →
              </Link>
            </Card>
          </div>

          {/* Follow-up queue */}
          <Card>
            <h2 className="font-bold mb-2">Follow-ups</h2>
            {(followupQueue ?? []).length === 0 ? (
              <EmptyState text="No follow-ups due." />
            ) : (
              <ul className="divide-y">
                {(followupQueue as Lead[]).map((l) => {
                  const overdue =
                    !!l.next_followup_at &&
                    new Date(l.next_followup_at).getTime() < Date.now();
                  return (
                    <li key={l.id}>
                      <Link
                        href={`/leads/${l.id}`}
                        className="py-2.5 flex items-center justify-between gap-2"
                      >
                        <span className="min-w-0">
                          <span className="font-semibold text-sm block truncate">
                            {l.name}
                          </span>
                          <span className="block text-xs text-slate-500">
                            {l.program ? programShortCode(l.program) : "—"} • {l.mobile} •{" "}
                            {l.next_followup_at
                              ? formatDateTime(l.next_followup_at)
                              : "—"}
                          </span>
                        </span>
                        <span className="flex items-center gap-2 shrink-0">
                          <Badge tone="slate">
                            {STAGE_LABELS_EN[l.stage] ?? l.stage}
                          </Badge>
                          <Badge tone={overdue ? "red" : "amber"}>
                            {overdue ? "OVERDUE" : "Due"}
                          </Badge>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
            <Link href="/leads" className="text-sm text-su-purple font-semibold">
              View all in Lead Contacts →
            </Link>
          </Card>
        </>
      )}
    </div>
  );
}
