import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { Card, EmptyState } from "@/components/ui";
import { LOST_REASONS } from "@/lib/constants";
import { isContactLogRow, parseContactBody } from "@/components/leads/log-contact-format";
import { dhakaDateISO, dhakaMidnightUTC, dhakaParts } from "./deskShared";
import { type DeskProps } from "./desk-data";

/* ------------------------------------------------------------------ */
/* DeskDetails — §12: "DETAILS / Breakdown for this month"            */
/* (DataBrandix My Admission Desk, counselor deep dive §3.1).          */
/*                                                                     */
/* Tab bar is link-driven via searchParam `dtab` (default: leads).    */
/* Every figure is computed LIVE from leads / lead_notes / visits /    */
/* seat_bookings / admissions for the CURRENT calendar month. With 0   */
/* leads every figure is honestly 0 / empty — no numbers are copied    */
/* from the DataBrandix screenshots.                                   */
/*                                                                     */
/* Scoping follows home/page.tsx: officers/counselors see only their   */
/* own leads (owner_id = session) and only their own contact logs      */
/* (author_id = session); Super Admin / Coordinator (teamScope) see    */
/* the whole team. A member selection (TL Desk ?show=) scopes every    */
/* query to that member instead. Admissions rows carry the officer's   */
/* full name in followup_by, not an id, so non-team admission counts   */
/* filter on it. Month / today bounds are Asia/Dhaka (see desk-data).  */
/*                                                                     */
/* Fetch caps: leads 10,000 / notes 20,000 / visits 10,000 / bookings  */
/* 10,000 rows. If live data ever grows past a cap, figures silently   */
/* cover only the fetched rows — the cap is a known limit, not a       */
/* silent filter on the query.                                         */
/*                                                                     */
/* Lead aging reuses the home/page.tsx rule exactly, so the two agree: */
/* age = floor((now - created_at) / 1 day); 0–3 days = age <= 3,       */
/* 4–7 days = 4..7, 8–30 days = 8..30, 30+ days = age > 30; active     */
/* leads only (admitted and lost excluded).                            */
/* ------------------------------------------------------------------ */

export type DeskDetailsTab =
  | "leads"
  | "visits"
  | "funnel"
  | "quality"
  | "lost"
  | "activity";

const TABS: { key: DeskDetailsTab; label: string }[] = [
  { key: "leads", label: "Leads & follow-ups" },
  { key: "visits", label: "Visits" },
  { key: "funnel", label: "Funnel" },
  { key: "quality", label: "Quality & recovery" },
  { key: "lost", label: "Lost & re-engagement" },
  { key: "activity", label: "Activity & quality" },
];

/** Canonical channel order (Log Contact channel dropdown). Only channels
    that actually occur in this month's contact logs are listed; a channel
    with 0 logs is omitted. parseContactBody reads the channel from the
    "[Channel] Prospects: ..." prefix of the stored body. */
const CHANNEL_ORDER = [
  "Phone Call",
  "WhatsApp Call",
  "WhatsApp Message",
  "SMS",
  "Email",
  "Physical Visit",
];

const CAMPUS_LABELS: Record<string, string> = {
  mohakhali: "Mohakhali",
  panthapath: "Panthapath",
  uttara: "Uttara",
};

/** Dhaka date ("DD-MM-YYYY") of a timestamp. */
function formatDate(value: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const [y, m, day] = dhakaDateISO(d).split("-");
  return `${day}-${m}-${y}`;
}

/** Talk time: minutes logged as "Duration: N min" in contact bodies
    (same rule as home/page.tsx — calls logged without a duration are
    not counted). */
function talkMinutesOf(body: string): number {
  const m = (parseContactBody(body).duration ?? "").match(/(\d+)/);
  return m ? parseInt(m[1], 10) : 0;
}

function formatTalkTime(totalMinutes: number): string {
  if (totalMinutes <= 0) return "0m";
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}

function formatHours(hours: number | null): string {
  if (hours === null) return "—";
  if (hours < 1) return `${Math.round(hours * 60)}m`;
  return `${hours.toFixed(1)}h`;
}

/** Horizontal bar row: label, count, bar scaled to the largest value. */
function BarRow({
  label,
  count,
  max,
  tone = "bg-blue-600",
}: {
  label: string;
  count: number;
  max: number;
  tone?: string;
}) {
  const pct = max > 0 ? Math.max((count / max) * 100, count > 0 ? 2 : 0) : 0;
  return (
    <div>
      <div className="flex justify-between gap-2 text-sm">
        <span className="text-slate-700">{label}</span>
        <span className="font-bold text-slate-900">{count}</span>
      </div>
      <div className="h-1.5 rounded-full bg-slate-100 mt-1 overflow-hidden">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function StatRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-2 text-sm">
      <span className="text-slate-500">{label}</span>
      <span className="font-bold text-slate-900">{value}</span>
    </div>
  );
}

function GapNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-xs text-slate-500 mt-3 border-t border-slate-100 pt-2">
      Not shown — {children}
    </p>
  );
}

interface ScopedLead {
  id: string;
  name: string;
  stage: string;
  created_at: string;
  updated_at: string;
  next_followup_at: string | null;
  re_enquiry_count: number;
  program: string;
  program_level: string;
  lost_reason: string | null;
  owner_id: string | null;
}

interface NoteRow {
  id: string;
  lead_id: string;
  kind: string;
  body: string;
  outcome: string;
  author_id: string | null;
  created_at: string;
}

export default async function DeskDetails({
  session,
  teamScope,
  sp,
  member,
  basePath,
}: DeskProps) {
  const rawTab = Array.isArray(sp.dtab) ? sp.dtab[0] : sp.dtab;
  const dtab: DeskDetailsTab = TABS.some((t) => t.key === rawTab)
    ? (rawTab as DeskDetailsTab)
    : "leads";

  const supabase = await createServerSupabase();
  const officerName = member?.name ?? session.profile?.full_name ?? "";
  const memberScoped = !!member;
  // Month / today bounds in Asia/Dhaka, not the server-local date.
  const now = new Date();
  const { y: dhY, m: dhM, day: dhDay } = dhakaParts(now);
  const monthStart = dhakaMidnightUTC(dhY, dhM, 1);
  const monthEnd = dhakaMidnightUTC(dhY, dhM + 1, 1);
  const todayStart = dhakaMidnightUTC(dhY, dhM, dhDay);
  const inMonth = (v: string | null, s: Date = monthStart, e: Date = monthEnd) => {
    if (!v) return false;
    const t = new Date(v).getTime();
    return t >= s.getTime() && t < e.getTime();
  };
  const monthLabel = now.toLocaleString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "Asia/Dhaka",
  });

  // Tab links preserve the page's other search params (range, tab, ...).
  const dtabHref = (key: DeskDetailsTab) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      if (k === "dtab" || v === undefined) continue;
      if (Array.isArray(v)) v.forEach((x) => params.append(k, x));
      else params.set(k, v);
    }
    params.set("dtab", key);
    const qs = params.toString();
    const base = basePath ?? "/home";
    return qs ? `${base}?${qs}` : base;
  };

  /* ---------------- Live data (current month) ---------------- */
  let leadsQ = supabase
    .from("leads")
    .select(
      "id, name, stage, created_at, updated_at, next_followup_at, re_enquiry_count, program, program_level, lost_reason, owner_id"
    )
    .limit(10000);
  if (memberScoped) leadsQ = leadsQ.eq("owner_id", member.id);
  else if (!teamScope) leadsQ = leadsQ.eq("owner_id", session.authId);
  const { data: leadsRaw } = await leadsQ;
  const allLeads = (leadsRaw ?? []) as ScopedLead[];
  const leadById = new Map(allLeads.map((l) => [l.id, l]));
  const scopedIds = new Set(allLeads.map((l) => l.id));
  const activeLeads = allLeads.filter(
    (l) => l.stage !== "admitted" && l.stage !== "rejected_lost"
  );
  const monthCohort = allLeads.filter((l) => inMonth(l.created_at));

  const { data: notesRaw } = await supabase
    .from("lead_notes")
    .select("id, lead_id, kind, body, outcome, author_id, created_at")
    .order("created_at", { ascending: false })
    .limit(20000);
  const allNotes = ((notesRaw ?? []) as NoteRow[]).filter(
    (n) =>
      scopedIds.has(n.lead_id) &&
      (memberScoped
        ? n.author_id === member.id
        : teamScope || n.author_id === session.authId)
  );
  const contactLogs = allNotes.filter((n) => isContactLogRow(n.kind, n.body));
  const monthLogs = contactLogs.filter((n) => inMonth(n.created_at));
  const monthLogLeadIds = new Set(monthLogs.map((n) => n.lead_id));

  const { data: visitsRaw } = await supabase
    .from("visits")
    .select("id, lead_id, campus, scheduled_for, status")
    .limit(10000);
  const allVisits = ((visitsRaw ?? []) as {
    id: string;
    lead_id: string;
    campus: string | null;
    scheduled_for: string;
    status: string;
  }[]).filter((v) => scopedIds.has(v.lead_id));
  const monthVisits = allVisits.filter((v) => inMonth(v.scheduled_for));

  const { data: bookingsRaw } = await supabase
    .from("seat_bookings")
    .select("id, lead_id, status")
    .limit(10000);
  const bookingLeadIds = new Set(
    ((bookingsRaw ?? []) as { id: string; lead_id: string; status: string }[])
      .filter((b) => scopedIds.has(b.lead_id))
      .map((b) => b.lead_id)
  );

  let admQ = supabase
    .from("admissions")
    .select("id, lead_id, admitted_on, followup_by")
    .gte("admitted_on", dhakaDateISO(monthStart))
    .lt("admitted_on", dhakaDateISO(monthEnd))
    .limit(5000);
  if (memberScoped || !teamScope) admQ = admQ.eq("followup_by", officerName);
  const { data: admRaw } = await admQ;
  const admissionLeadIds = new Set(
    ((admRaw ?? []) as { id: string; lead_id: string | null }[])
      .map((a) => a.lead_id)
      .filter((x): x is string => !!x)
  );

  /* ---------------- Leads & follow-ups tab ---------------- */
  const channelCounts = new Map<string, number>();
  for (const n of monthLogs) {
    const channel = parseContactBody(n.body).channel || "Not recorded";
    channelCounts.set(channel, (channelCounts.get(channel) ?? 0) + 1);
  }
  const channels = [...channelCounts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => {
      const ai = CHANNEL_ORDER.indexOf(a.label);
      const bi = CHANNEL_ORDER.indexOf(b.label);
      if (ai !== -1 && bi !== -1) return ai - bi;
      if (ai !== -1) return -1;
      if (bi !== -1) return 1;
      return b.count - a.count;
    });
  const maxChannel = channels.reduce((m, c) => Math.max(m, c.count), 0);

  // Same rule as home/page.tsx (see header comment).
  const ageDays = (createdAt: string) =>
    Math.floor((Date.now() - new Date(createdAt).getTime()) / 86400000);
  const aging = [
    { label: "0–3 days", count: activeLeads.filter((l) => ageDays(l.created_at) <= 3).length },
    {
      label: "4–7 days",
      count: activeLeads.filter((l) => ageDays(l.created_at) >= 4 && ageDays(l.created_at) <= 7).length,
    },
    {
      label: "8–30 days",
      count: activeLeads.filter((l) => ageDays(l.created_at) >= 8 && ageDays(l.created_at) <= 30).length,
    },
    { label: "30+ days", count: activeLeads.filter((l) => ageDays(l.created_at) > 30).length },
  ];
  const maxAging = aging.reduce((m, b) => Math.max(m, b.count), 0);

  /* ---------------- Visits tab ---------------- */
  const visitByStatus = [
    {
      label: "Scheduled",
      count: monthVisits.filter((v) => v.status === "upcoming" || v.status === "due").length,
    },
    { label: "Visited", count: monthVisits.filter((v) => v.status === "visited").length },
    { label: "Admitted", count: monthVisits.filter((v) => v.status === "admitted").length },
    { label: "No Show", count: monthVisits.filter((v) => v.status === "no_show").length },
    {
      label: "Rescheduled",
      count: monthVisits.filter((v) => v.status === "rescheduled").length,
    },
  ];
  const visitByCampus = ["mohakhali", "panthapath", "uttara"].map((c) => ({
    label: CAMPUS_LABELS[c],
    count: monthVisits.filter((v) => v.campus === c).length,
  }));
  const visitCampusUnset = monthVisits.filter((v) => !v.campus).length;
  const maxVisitStatus = visitByStatus.reduce((m, b) => Math.max(m, b.count), 0);
  const maxVisitCampus = visitByCampus.reduce((m, b) => Math.max(m, b.count), 0);

  /* ---------------- Funnel tab ----------------
     Cohort = leads assigned (created) this month. Each step counts the
     cohort leads reaching it. "Hot" uses the lead's CURRENT stage, so a
     cohort lead that already moved past Hot Call no longer counts there. */
  const funnelCohortIds = new Set(monthCohort.map((l) => l.id));
  const funnelVisitedIds = new Set(
    allVisits
      .filter((v) => funnelCohortIds.has(v.lead_id) && (v.status === "visited" || v.status === "admitted"))
      .map((v) => v.lead_id)
  );
  const funnelSteps = [
    {
      label: "Assigned",
      count: monthCohort.length,
      hint: "Leads created this month (no separate assigned date is stored, so created date is the assignment date).",
    },
    {
      label: "Contacted",
      count: monthCohort.filter((l) => monthLogLeadIds.has(l.id)).length,
      hint: "Cohort leads with at least 1 contact log this month.",
    },
    {
      label: "Hot",
      count: monthCohort.filter((l) => l.stage === "hot_call").length,
      hint: "Cohort leads currently in Hot Call stage.",
    },
    {
      label: "Visit scheduled",
      count: monthCohort.filter((l) =>
        allVisits.some((v) => v.lead_id === l.id)
      ).length,
      hint: "Cohort leads with a visit row.",
    },
    {
      label: "Visited",
      count: monthCohort.filter(
        (l) => funnelVisitedIds.has(l.id) || l.stage === "visited"
      ).length,
      hint: "Cohort leads with a visited/admitted visit, or in Visited stage.",
    },
    {
      label: "Seat booked",
      count: monthCohort.filter((l) => bookingLeadIds.has(l.id)).length,
      hint: "Cohort leads with a seat booking row.",
    },
    {
      label: "Admitted",
      count: monthCohort.filter((l) => admissionLeadIds.has(l.id)).length,
      hint: "Cohort leads with an admissions row this month.",
    },
  ];

  /* ---------------- Quality & recovery tab ---------------- */
  const overdueCount = activeLeads.filter(
    (l) => !!l.next_followup_at && new Date(l.next_followup_at).getTime() < todayStart.getTime()
  ).length;
  const dueTodayCount = activeLeads.filter((l) =>
    inMonth(l.next_followup_at, todayStart, new Date(todayStart.getTime() + 86400000))
  ).length;
  const reEnquiryLeads = allLeads.filter((l) => (l.re_enquiry_count ?? 0) > 0);
  const totalReEnquiries = reEnquiryLeads.reduce((s, l) => s + (l.re_enquiry_count ?? 0), 0);
  const numberFixedLeads = new Set(
    monthLogs.filter((n) => /number fixed/i.test(n.body)).map((n) => n.lead_id)
  ).size;
  const firstContactPending = activeLeads.filter(
    (l) =>
      l.stage === "new_lead" &&
      !contactLogs.some((n) => n.lead_id === l.id)
  ).length;
  const academicIncomplete = activeLeads.filter(
    (l) => !l.program || !l.program_level
  ).length;
  // Average first response: created_at -> earliest contact log, for the
  // month's cohort leads that have been contacted at all.
  const firstResponseHours: number[] = [];
  for (const l of monthCohort) {
    const logs = contactLogs.filter((n) => n.lead_id === l.id);
    if (logs.length === 0) continue;
    const earliest = Math.min(...logs.map((n) => new Date(n.created_at).getTime()));
    firstResponseHours.push((earliest - new Date(l.created_at).getTime()) / 3600000);
  }
  const avgFirstResponse =
    firstResponseHours.length > 0
      ? firstResponseHours.reduce((a, b) => a + b, 0) / firstResponseHours.length
      : null;
  const connectedLogs = monthLogs.filter((n) =>
    (n.outcome ?? "").toLowerCase().startsWith("connected")
  ).length;

  /* ---------------- Lost & re-engagement tab ----------------
     The leads table has no lost date, so "lost this month" uses
     updated_at in the month as the proxy (a lost lead's last update is
     normally the loss itself). */
  const lostThisMonth = allLeads.filter(
    (l) => l.stage === "rejected_lost" && inMonth(l.updated_at)
  );
  const lostByReason = new Map<string, number>();
  for (const l of lostThisMonth) {
    const reason =
      l.lost_reason && LOST_REASONS.includes(l.lost_reason) ? l.lost_reason : "Other";
    lostByReason.set(reason, (lostByReason.get(reason) ?? 0) + 1);
  }
  const lostReasons = [...lostByReason.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);
  const maxLost = lostReasons.reduce((m, r) => Math.max(m, r.count), 0);

  /* ---------------- Activity & quality tab ---------------- */
  const talkMinutesMonth = monthLogs.reduce((s, n) => s + talkMinutesOf(n.body), 0);
  const studentsContactedMonth = monthLogLeadIds.size;
  const outcomeCounts = new Map<string, number>();
  for (const n of monthLogs) {
    const outcome = n.outcome?.trim() || "No outcome recorded";
    outcomeCounts.set(outcome, (outcomeCounts.get(outcome) ?? 0) + 1);
  }
  const outcomes = [...outcomeCounts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);
  const maxOutcome = outcomes.reduce((m, o) => Math.max(m, o.count), 0);
  const recentLogs = monthLogs.slice(0, 10);

  return (
    <Card>
      <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
        Details
      </p>
      <h2 className="font-bold text-lg leading-tight mt-0.5">
        Breakdown for this month
      </h2>
      <p className="text-xs text-slate-500 mt-0.5 mb-3">
        {monthLabel} · {teamScope ? "Whole team" : "Your desk"} · computed live
        from your leads, contact logs, visits, seat bookings and admissions.
      </p>

      {/* Tab bar */}
      <div className="flex flex-wrap gap-1 bg-slate-100 rounded-full p-1 mb-4">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={dtabHref(t.key)}
            className={
              dtab === t.key
                ? "px-3 py-1.5 rounded-full text-sm font-semibold bg-white text-blue-700 shadow-sm"
                : "px-3 py-1.5 rounded-full text-sm font-semibold text-slate-600 hover:text-slate-900"
            }
          >
            {t.label}
          </Link>
        ))}
      </div>

      {dtab === "leads" && (
        <div className="grid md:grid-cols-2 gap-6">
          <div>
            <h3 className="font-bold mb-3">Contact channels used</h3>
            {channels.length === 0 ? (
              <EmptyState text="No contact logs yet this month — log a contact from My Calls and the channel will appear here." />
            ) : (
              <div className="space-y-3">
                {channels.map((c) => (
                  <BarRow key={c.label} label={c.label} count={c.count} max={maxChannel} />
                ))}
              </div>
            )}
            <p className="text-xs text-slate-500 mt-3">
              Only the channels configured for your company are listed.
            </p>
          </div>
          <div>
            <h3 className="font-bold mb-3">Lead aging</h3>
            <div className="space-y-3">
              {aging.map((b) => (
                <BarRow
                  key={b.label}
                  label={b.label}
                  count={b.count}
                  max={maxAging}
                  tone="bg-amber-500"
                />
              ))}
            </div>
            <p className="text-xs text-slate-500 mt-3">
              Active leads only (admitted and lost leads excluded), by days
              since the lead was created.
            </p>
            <Link
              href="/leads"
              className="inline-block mt-4 text-sm text-blue-600 font-semibold"
            >
              Open my leads →
            </Link>
          </div>
        </div>
      )}

      {dtab === "visits" && (
        <div className="grid md:grid-cols-2 gap-6">
          <div>
            <h3 className="font-bold mb-3">Visits by status — {monthLabel}</h3>
            {monthVisits.length === 0 ? (
              <EmptyState text="No visits scheduled this month — visits are recorded from Log Contact → Schedule Visit." />
            ) : (
              <div className="space-y-3">
                {visitByStatus.map((b) => (
                  <BarRow key={b.label} label={b.label} count={b.count} max={maxVisitStatus} tone="bg-violet-600" />
                ))}
                <StatRow label="Total visits this month" value={String(monthVisits.length)} />
              </div>
            )}
          </div>
          <div>
            <h3 className="font-bold mb-3">Visits by campus — {monthLabel}</h3>
            {monthVisits.length === 0 ? (
              <EmptyState text="No visits scheduled this month — visits are recorded from Log Contact → Schedule Visit." />
            ) : (
              <div className="space-y-3">
                {visitByCampus.map((b) => (
                  <BarRow key={b.label} label={b.label} count={b.count} max={maxVisitCampus} tone="bg-violet-600" />
                ))}
                {visitCampusUnset > 0 && (
                  <StatRow label="Campus not set" value={String(visitCampusUnset)} />
                )}
              </div>
            )}
            <Link
              href="/visits"
              className="inline-block mt-4 text-sm text-blue-600 font-semibold"
            >
              All visits →
            </Link>
          </div>
          <GapNote>
            visit outcomes beyond the visit status (e.g. why a No Show did not
            come, or whether the visit led to counselling) are not stored —
            the visits table records status, campus and scheduled time only.
          </GapNote>
        </div>
      )}

      {dtab === "funnel" && (
        <div>
          <h3 className="font-bold mb-1">
            Funnel — leads assigned in {monthLabel}
          </h3>
          <p className="text-xs text-slate-500 mb-3">
            One cohort: every step counts the same leads assigned this month
            reaching that stage. Percentages are of the previous step.
          </p>
          {monthCohort.length === 0 ? (
            <EmptyState text="No leads assigned yet this month — the funnel fills in as leads are assigned and contacted." />
          ) : (
            <div className="space-y-3 max-w-xl">
              {funnelSteps.map((s, i) => {
                const prev = i === 0 ? null : funnelSteps[i - 1].count;
                const pct = prev === null ? null : prev > 0 ? Math.round((s.count / prev) * 100) : 0;
                return (
                  <div key={s.label}>
                    <div className="flex justify-between gap-2 text-sm">
                      <span className="text-slate-700">
                        {i + 1}. {s.label}
                      </span>
                      <span className="font-bold text-slate-900">
                        {s.count}
                        {pct !== null && (
                          <span className="font-semibold text-slate-500"> · {pct}%</span>
                        )}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 mt-1 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-blue-600"
                        style={{
                          width: `${funnelSteps[0].count > 0 ? Math.max((s.count / funnelSteps[0].count) * 100, s.count > 0 ? 2 : 0) : 0}%`,
                        }}
                      />
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">{s.hint}</p>
                  </div>
                );
              })}
            </div>
          )}
          <GapNote>
            “Hot” is the lead&apos;s current stage, so a cohort lead that
            already moved past Hot Call no longer counts as Hot — the funnel
            does not keep a stage-history. There is also no separate
            assigned-date column: created date stands in for the assignment
            date.
          </GapNote>
        </div>
      )}

      {dtab === "quality" && (
        <div className="grid md:grid-cols-2 gap-6">
          <div className="space-y-2">
            <h3 className="font-bold mb-1">Follow-ups &amp; recovery</h3>
            <StatRow label="Overdue follow-ups" value={String(overdueCount)} />
            <StatRow label="Follow-ups due today" value={String(dueTodayCount)} />
            <StatRow label="First contact pending" value={String(firstContactPending)} />
            <StatRow label="Academic info incomplete" value={String(academicIncomplete)} />
            <StatRow label="Number fixed (this month)" value={String(numberFixedLeads)} />
            <StatRow label="Re-enquiry leads" value={String(reEnquiryLeads.length)} />
            <StatRow label="Total re-inquiries" value={String(totalReEnquiries)} />
            <p className="text-xs text-slate-500 pt-1">
              <Link href="/my-calls?chip=overdue" className="text-blue-600 font-semibold">
                Overdue list →
              </Link>{" "}
              <Link href="/re-inquiry" className="text-blue-600 font-semibold ml-3">
                Re-inquiry report →
              </Link>
            </p>
          </div>
          <div className="space-y-2">
            <h3 className="font-bold mb-1">Response &amp; contact quality</h3>
            <StatRow
              label="Avg first response (month cohort)"
              value={formatHours(avgFirstResponse)}
            />
            <StatRow
              label="Connected contacts (this month)"
              value={`${connectedLogs} of ${monthLogs.length}`}
            />
            <StatRow
              label="Connected rate"
              value={
                monthLogs.length > 0
                  ? `${Math.round((connectedLogs / monthLogs.length) * 100)}%`
                  : "—"
              }
            />
            <p className="text-xs text-slate-500 pt-1">
              First response is measured from lead creation to its earliest
              contact log. “Connected” means the log outcome starts with
              “Connected”.
            </p>
          </div>
          <GapNote>
            follow-up timeliness (on time vs missed, as a %) cannot be
            computed: a follow-up is only a date on the lead — there is no
            “follow-up completed on time” event stored. Visit conversion and
            KPI rates are likewise not stored (no targets or visit-outcome
            history to rate against).
          </GapNote>
        </div>
      )}

      {dtab === "lost" && (
        <div className="grid md:grid-cols-2 gap-6">
          <div>
            <h3 className="font-bold mb-3">Lost by reason — {monthLabel}</h3>
            {lostThisMonth.length === 0 ? (
              <EmptyState text="No leads lost this month." />
            ) : (
              <div className="space-y-3">
                {lostReasons.map((r) => (
                  <BarRow key={r.label} label={r.label} count={r.count} max={maxLost} tone="bg-red-500" />
                ))}
                <StatRow label="Total lost this month" value={String(lostThisMonth.length)} />
              </div>
            )}
            <p className="text-xs text-slate-500 mt-3">
              “Lost this month” uses the lead&apos;s last update date, since
              the leads table stores no lost date. Reasons follow the All Lost
              page&apos;s list; an unlisted or blank reason is shown as
              “Other”.
            </p>
            <Link
              href="/lost"
              className="inline-block mt-4 text-sm text-blue-600 font-semibold"
            >
              All lost leads →
            </Link>
          </div>
          <div className="space-y-2">
            <h3 className="font-bold mb-1">Re-engagement</h3>
            <StatRow label="Re-enquiry leads" value={String(reEnquiryLeads.length)} />
            <StatRow label="Total re-inquiries" value={String(totalReEnquiries)} />
            <p className="text-xs text-slate-500 pt-1">
              A lead quiet for 30+ days can be re-engaged and taken over from
              the All Lost list.
            </p>
            <Link
              href="/re-inquiry"
              className="inline-block mt-2 text-sm text-blue-600 font-semibold"
            >
              Re-inquiry report →
            </Link>
          </div>
          <GapNote>
            “Lost reopened” (lost leads that came back) cannot be counted:
            there is no lost/reopened history — only the current
            re_enquiry_count on the lead.
          </GapNote>
        </div>
      )}

      {dtab === "activity" && (
        <div className="grid md:grid-cols-2 gap-6">
          <div>
            <h3 className="font-bold mb-3">This month&apos;s activity</h3>
            <div className="space-y-2">
              <StatRow label="Contacts logged" value={String(monthLogs.length)} />
              <StatRow label="Students contacted" value={String(studentsContactedMonth)} />
              <StatRow
                label="Calls logged"
                value={String(monthLogs.filter((n) => n.kind === "call").length)}
              />
              <StatRow label="Talk time" value={formatTalkTime(talkMinutesMonth)} />
              <StatRow
                label="Avg talk time per logged call"
                value={
                  monthLogs.length > 0
                    ? formatTalkTime(Math.round(talkMinutesMonth / monthLogs.length))
                    : "—"
                }
              />
            </div>
            <p className="text-xs text-slate-500 mt-2">
              Talk time sums only the durations logged on contact records
              (“Duration: N min”); calls logged without a duration are not
              counted.
            </p>
            {outcomes.length > 0 && (
              <div className="mt-4 space-y-3">
                <h4 className="font-semibold text-sm">Outcomes</h4>
                {outcomes.map((o) => (
                  <BarRow key={o.label} label={o.label} count={o.count} max={maxOutcome} tone="bg-teal-600" />
                ))}
              </div>
            )}
          </div>
          <div>
            <h3 className="font-bold mb-3">Recent activity</h3>
            {recentLogs.length === 0 ? (
              <EmptyState text="No contact activity yet this month — log a contact from My Calls and it will appear here." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {recentLogs.map((n) => {
                  const lead = leadById.get(n.lead_id);
                  const channel = parseContactBody(n.body).channel || "Contact";
                  return (
                    <li key={n.id} className="py-2 flex items-center justify-between gap-2 text-sm">
                      <span className="min-w-0">
                        <span className="font-semibold block truncate">
                          {lead ? (
                            <Link href={`/leads/${lead.id}`} className="text-blue-600 hover:underline">
                              {lead.name}
                            </Link>
                          ) : (
                            "Lead"
                          )}
                        </span>
                        <span className="block text-xs text-slate-500 truncate">
                          {channel}
                          {n.outcome ? ` · ${n.outcome}` : ""}
                        </span>
                      </span>
                      <span className="text-xs text-slate-500 shrink-0">
                        {formatDate(n.created_at)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="text-xs text-slate-500 mt-2">
              Latest 10 contact logs this month.
            </p>
          </div>
          <GapNote>
            call recordings, per-call quality scores and officer scorecards
            are not stored in the CRM, so they cannot be shown here.
          </GapNote>
        </div>
      )}
    </Card>
  );
}
