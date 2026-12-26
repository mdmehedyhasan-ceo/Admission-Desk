import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canSeeAllLeads } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState } from "@/components/ui";
import { isContactLogRow, parseContactBody } from "@/components/leads/log-contact-format";
import type { Lead, Visit } from "@/lib/types";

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

/** Talk time: minutes logged as "Duration: N min" in contact bodies. */
function formatTalkTime(totalMinutes: number): string {
  if (totalMinutes <= 0) return "0m";
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}

function talkMinutesOf(body: string): number {
  const parsed = parseContactBody(body);
  const m = (parsed.duration ?? "").match(/(\d+)/);
  return m ? parseInt(m[1], 10) : 0;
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
  searchParams: Promise<{ range?: string; tab?: string }>;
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

  /* ---------------- Counselor desk (DataBrandix deep dive §3.1) --------
     "My Admission Desk": Today cards, Today stats, Tomorrow, This Month
     and Lead aging — all computed live from leads / lead_notes / visits /
     admissions. The /desk route redirects here, so this is the desk.
     Counts mirror the My Calls chip rules (see my-calls/page.tsx).
     Duty/shift info, leave balances, incentive "earned" amounts and
     "admissions needed today" are NOT computable from these tables and
     are listed as gaps below the sections, not invented. */
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayEnd = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);
  const tomorrowStart = todayEnd;
  const tomorrowEnd = new Date(todayStart.getTime() + 2 * 24 * 60 * 60 * 1000);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const inWindow = (v: string | null, s: Date, e: Date) => {
    if (!v) return false;
    const t = new Date(v).getTime();
    return t >= s.getTime() && t < e.getTime();
  };

  // Active leads in scope (own leads, or the whole team for admins).
  let deskLeadsQ = supabase
    .from("leads")
    .select("id, stage, created_at, next_followup_at, re_enquiry_count, temperature, program, program_level, owner_id")
    .not("stage", "in", '("admitted","rejected_lost")')
    .limit(5000);
  if (!teamScope) deskLeadsQ = deskLeadsQ.eq("owner_id", session.authId);
  const { data: deskLeadsRaw } = await deskLeadsQ;
  const deskLeads = (deskLeadsRaw ?? []) as {
    id: string;
    stage: string;
    created_at: string;
    next_followup_at: string | null;
    re_enquiry_count: number;
    temperature: string;
    program: string;
    program_level: string;
    owner_id: string | null;
  }[];
  const deskLeadIds = new Set(deskLeads.map((l) => l.id));

  // Contact logs (latest first, capped like My Calls) for the scoped leads.
  const { data: deskNotesRaw } = await supabase
    .from("lead_notes")
    .select("id, lead_id, kind, body, outcome, author_id, created_at")
    .order("created_at", { ascending: false })
    .limit(20000);
  const deskNotes = ((deskNotesRaw ?? []) as {
    id: string;
    lead_id: string;
    kind: string;
    body: string;
    outcome: string;
    author_id: string | null;
    created_at: string;
  }[]).filter(
    (n) => deskLeadIds.has(n.lead_id) && (teamScope || n.author_id === session.authId)
  );
  const contactLogsByLead = new Map<string, typeof deskNotes>();
  for (const n of deskNotes) {
    if (!isContactLogRow(n.kind, n.body)) continue;
    const list = contactLogsByLead.get(n.lead_id);
    if (list) list.push(n);
    else contactLogsByLead.set(n.lead_id, [n]);
  }
  const latestContactOf = (leadId: string) => contactLogsByLead.get(leadId)?.[0] ?? null;

  const { data: deskVisitsRaw } = await supabase
    .from("visits")
    .select("id, lead_id, scheduled_for, status")
    .limit(10000);
  const deskVisits = ((deskVisitsRaw ?? []) as {
    id: string;
    lead_id: string;
    scheduled_for: string;
    status: string;
  }[]).filter((v) => deskLeadIds.has(v.lead_id));

  const { data: deskBookingsRaw } = await supabase
    .from("seat_bookings")
    .select("id, lead_id, status, target_amount, paid_amount")
    .limit(10000);
  const deskBookings = ((deskBookingsRaw ?? []) as {
    id: string;
    lead_id: string;
    status: string;
    target_amount: number;
    paid_amount: number;
  }[]).filter((b) => deskLeadIds.has(b.lead_id));

  // Handovers waiting to be called (own, or the whole team for admins).
  let deskHandoversQ = supabase
    .from("handovers")
    .select("id, status, to_officer_id")
    .eq("status", "to_call")
    .limit(1000);
  if (!teamScope) deskHandoversQ = deskHandoversQ.eq("to_officer_id", session.authId);
  const { data: deskHandoversRaw } = await deskHandoversQ;
  const handoversToCall = (deskHandoversRaw ?? []).length;

  // Admissions today + this month (same scoping as the KPI above).
  const todayStr = `${todayStart.getFullYear()}-${String(todayStart.getMonth() + 1).padStart(2, "0")}-${String(todayStart.getDate()).padStart(2, "0")}`;
  const monthStartStr = `${monthStart.getFullYear()}-${String(monthStart.getMonth() + 1).padStart(2, "0")}-01`;
  const monthEndStr = `${monthEnd.getFullYear()}-${String(monthEnd.getMonth() + 1).padStart(2, "0")}-01`;
  let admTodayQ = supabase
    .from("admissions")
    .select("id", { count: "exact", head: true })
    .eq("admitted_on", todayStr);
  let admMonthQ = supabase
    .from("admissions")
    .select("id", { count: "exact", head: true })
    .gte("admitted_on", monthStartStr)
    .lt("admitted_on", monthEndStr);
  if (!teamScope) {
    admTodayQ = admTodayQ.eq("followup_by", officerName);
    admMonthQ = admMonthQ.eq("followup_by", officerName);
  }
  const [{ count: admittedTodayCount }, { count: admittedMonthCount }] = await Promise.all([
    admTodayQ,
    admMonthQ,
  ]);
  const admittedToday = admittedTodayCount ?? 0;
  const admittedMonth = admittedMonthCount ?? 0;

  // Today cards — same rules as the My Calls chips.
  const callAgainOutcomes = ["No answer", "Busy", "Call back later"];
  const deskCards = [
    {
      key: "re_enquire",
      label: "Re-Enquire",
      count: deskLeads.filter((l) => l.re_enquiry_count > 0).length,
      href: "/my-calls?chip=re_enquire",
    },
    {
      key: "first_contact",
      label: "First contact pending",
      count: deskLeads.filter(
        (l) => l.stage === "new_lead" && (contactLogsByLead.get(l.id)?.length ?? 0) === 0
      ).length,
      href: "/my-calls?chip=first_contact",
    },
    {
      key: "call_again",
      label: "Call again",
      count: deskLeads.filter((l) => {
        const latest = latestContactOf(l.id);
        if (!latest) return false;
        if (callAgainOutcomes.includes(latest.outcome)) return true;
        const prospects = parseContactBody(latest.body).prospects;
        return prospects === "maybe" || prospects === "negative";
      }).length,
      href: "/my-calls?chip=call_again",
    },
    {
      key: "overdue",
      label: "Overdue",
      count: deskLeads.filter(
        (l) => !!l.next_followup_at && new Date(l.next_followup_at).getTime() < todayStart.getTime()
      ).length,
      href: "/my-calls?chip=overdue",
    },
    {
      key: "today_followup",
      label: "Today Follow-Up",
      count: deskLeads.filter((l) => inWindow(l.next_followup_at, todayStart, todayEnd)).length,
      href: "/my-calls?chip=today_followup",
    },
    {
      key: "today_visit",
      label: "Today Visit Schedule",
      count: deskLeads.filter((l) =>
        deskVisits.some(
          (v) =>
            v.lead_id === l.id &&
            (v.status === "upcoming" || v.status === "due") &&
            inWindow(v.scheduled_for, todayStart, todayEnd)
        )
      ).length,
      href: "/my-calls?chip=today_visit",
    },
    {
      key: "booking_due",
      label: "Booking due",
      count: deskLeads.filter((l) =>
        deskBookings.some(
          (b) =>
            b.lead_id === l.id &&
            (b.status === "waiting" || b.status === "ready") &&
            b.paid_amount < b.target_amount
        )
      ).length,
      href: "/my-calls?chip=booking_due",
    },
    {
      key: "number_fixed",
      label: "Number Fixed",
      count: deskLeads.filter((l) =>
        (contactLogsByLead.get(l.id) ?? []).some((n) => /number fixed/i.test(n.body))
      ).length,
      href: "/my-calls?chip=number_fixed",
    },
    {
      key: "handovers",
      label: "Handovers",
      count: handoversToCall,
      href: "/handovers?tab=today",
    },
  ];

  // Today stats — from today's contact logs.
  const todaysLogs = deskNotes.filter(
    (n) => isContactLogRow(n.kind, n.body) && inWindow(n.created_at, todayStart, todayEnd)
  );
  // A log is a first contact when it is the lead's earliest contact log.
  const firstContactToday = todaysLogs.filter((n) => {
    const logs = contactLogsByLead.get(n.lead_id) ?? [];
    const earliest = logs[logs.length - 1];
    return earliest?.id === n.id;
  }).length;
  const talkMinutesToday = todaysLogs.reduce((sum, n) => sum + talkMinutesOf(n.body), 0);
  const callsToday = deskNotes.filter(
    (n) => n.kind === "call" && inWindow(n.created_at, todayStart, todayEnd)
  ).length;

  // Tomorrow — visits + follow-ups due.
  const visitsTomorrow = deskVisits.filter(
    (v) =>
      (v.status === "upcoming" || v.status === "due") &&
      inWindow(v.scheduled_for, tomorrowStart, tomorrowEnd)
  ).length;
  const followupsTomorrow = deskLeads.filter((l) =>
    inWindow(l.next_followup_at, tomorrowStart, tomorrowEnd)
  ).length;

  // This Month — contacts logged, students contacted, admissions, talk time.
  const monthLogs = deskNotes.filter(
    (n) => isContactLogRow(n.kind, n.body) && inWindow(n.created_at, monthStart, monthEnd)
  );
  const studentsContactedMonth = new Set(monthLogs.map((n) => n.lead_id)).size;
  const talkMinutesMonth = monthLogs.reduce((sum, n) => sum + talkMinutesOf(n.body), 0);

  // Lead aging — active leads by age.
  const ageDays = (createdAt: string) =>
    Math.floor((Date.now() - new Date(createdAt).getTime()) / 86400000);
  const aging = [
    { label: "0–3 days", count: deskLeads.filter((l) => ageDays(l.created_at) <= 3).length },
    {
      label: "4–7 days",
      count: deskLeads.filter((l) => ageDays(l.created_at) >= 4 && ageDays(l.created_at) <= 7).length,
    },
    {
      label: "8–30 days",
      count: deskLeads.filter((l) => ageDays(l.created_at) >= 8 && ageDays(l.created_at) <= 30).length,
    },
    { label: "30+ days", count: deskLeads.filter((l) => ageDays(l.created_at) > 30).length },
  ];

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
      const program = row.program || "Unknown";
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

          {/* My Admission Desk — Today cards (deep dive §3.1). Each card
              opens its list in My Calls; Handovers opens the Handovers page. */}
          <Card>
            <h2 className="font-bold">Today · {formatDate(todayStr)}</h2>
            <p className="text-xs text-slate-500 mt-0.5 mb-3">
              Each card opens its list in My Calls.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 gap-3">
              {deskCards.map((c) => (
                <Link
                  key={c.key}
                  href={c.href}
                  className="rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 px-4 py-3"
                >
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {c.label}
                  </p>
                  <p className="text-2xl font-bold leading-tight mt-1 text-slate-900">
                    {c.count}
                  </p>
                </Link>
              ))}
            </div>
          </Card>

          {/* Today stats + Tomorrow + This Month + Lead aging */}
          <div className="grid lg:grid-cols-2 gap-4">
            <Card>
              <h2 className="font-bold mb-2">Today · {formatDate(todayStr)}</h2>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Total Contact Attempts</dt>
                  <dd className="font-bold">{todaysLogs.length}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">First Contact</dt>
                  <dd className="font-bold">{firstContactToday}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Follow-up</dt>
                  <dd className="font-bold">{todaysLogs.length - firstContactToday}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Admitted today</dt>
                  <dd className="font-bold">{admittedToday}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Calls today</dt>
                  <dd className="font-bold">{callsToday}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Talk time</dt>
                  <dd className="font-bold">{formatTalkTime(talkMinutesToday)}</dd>
                </div>
              </dl>
              <p className="text-xs text-slate-500 mt-2">
                Talk time sums only the durations logged on contact records
                (“Duration: N min”); calls logged without a duration are not
                counted.
              </p>
            </Card>

            <Card>
              <h2 className="font-bold mb-2">
                Tomorrow ·{" "}
                {formatDate(
                  `${tomorrowStart.getFullYear()}-${String(tomorrowStart.getMonth() + 1).padStart(2, "0")}-${String(tomorrowStart.getDate()).padStart(2, "0")}`
                )}
              </h2>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Visits due</dt>
                  <dd className="font-bold">{visitsTomorrow}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Follow-ups due</dt>
                  <dd className="font-bold">{followupsTomorrow}</dd>
                </div>
              </dl>
              <p className="text-xs text-slate-500 mt-2">
                Hot leads waiting are in the Today cards above (Hot chip in My
                Calls) — there is no separate “hot leads waiting” count stored
                for tomorrow.
              </p>
            </Card>

            <Card>
              <h2 className="font-bold mb-2">This Month</h2>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Contacts logged</dt>
                  <dd className="font-bold">{monthLogs.length}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Students contacted</dt>
                  <dd className="font-bold">{studentsContactedMonth}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Admissions</dt>
                  <dd className="font-bold">{admittedMonth}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Talk time</dt>
                  <dd className="font-bold">{formatTalkTime(talkMinutesMonth)}</dd>
                </div>
              </dl>
              <p className="text-xs text-slate-500 mt-2">
                Talk time sums only the durations logged on contact records;
                calls logged without a duration are not counted.
              </p>
            </Card>

            <Card>
              <h2 className="font-bold mb-2">Lead aging</h2>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                {aging.map((b) => (
                  <div key={b.label} className="flex justify-between gap-2">
                    <dt className="text-slate-500">{b.label}</dt>
                    <dd className="font-bold">{b.count}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-xs text-slate-500 mt-2">
                Active leads only (admitted and lost leads excluded), by days
                since the lead was created.
              </p>
            </Card>
          </div>

          <p className="text-xs text-slate-500">
            Not shown — not computable from leads, lead notes, visits and
            admissions: duty / shift info (no roster or clock-in data in the
            CRM), leave balances (no leave data here), incentive or
            “earned” money per admission (only the ৳500-per-admission
            estimate above), “admissions needed today” (no daily target is
            stored), and KPI rates such as follow-up timeliness or visit
            conversion (no targets or visit-outcome history to rate against).
          </p>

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
                            {l.program} • {l.mobile} •{" "}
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
