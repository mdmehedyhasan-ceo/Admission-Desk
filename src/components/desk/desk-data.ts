import { createServerSupabase } from "@/lib/supabase/server";
import type { SessionUser } from "@/lib/auth";
import { isContactLogRow, parseContactBody } from "@/components/leads/log-contact-format";
import {
  dhakaClock,
  dhakaDateISO,
  dhakaMidnightUTC,
  dhakaParts,
  type DeskMember,
} from "./deskShared";

/* ------------------------------------------------------------------ */
/* Shared data + formatting for the My Admission Desk sections         */
/* (src/components/desk/*). Rules mirror home/page.tsx (the current    */
/* desk) and my-calls/page.tsx (the chip rules) so the desk, My Calls  */
/* and Performance agree. English only; dates DD-MM-YYYY, 12-hour.    */
/*                                                                     */
/* TIMEZONE — Asia/Dhaka (UTC+6, no DST). The Vercel servers run UTC,  */
/* so "today" and every day/month bound here is the Dhaka calendar     */
/* date, not the server-local date: a Dhaka midnight is the UTC        */
/* instant 18:00Z the previous day (see dhakaMidnightUTC in            */
/* deskShared.ts). Before this fix, dayBounds() used the server-local  */
/* date, so from 18:00–23:59 UTC (00:00–05:59 Dhaka) "today" was a    */
/* day behind — e.g. at 2026-12-26T19:00Z the desk said Dec 26 while   */
/* Dhaka was already Dec 27.                                           */
/*                                                                     */
/* MEMBER SCOPE — fetchDeskData(session, teamScope, member?): when a    */
/* member is set (the TL Desk's ?show=<authId> selection), every scope  */
/* follows that member — leads by owner_id, admissions by followup_by  */
/* name, handovers to that officer or from that counselor, and         */
/* isCounselor / officerName from the member. When member is absent,   */
/* every rule behaves exactly as before (teamScope = whole team,       */
/* otherwise the session user).                                        */
/*                                                                     */
/* Known approximations (also footnoted in the UI where they appear):  */
/* - "Leads Assigned" = leads created today (there is no assigned_at   */
/*   column; creation is when a lead lands with its owner).            */
/* - "Stage Changed" = active leads whose row was updated today. No    */
/*   stage-change history table exists, so any update today counts.    */
/* - "Seat Booking" (today stats) = seat bookings created today.       */
/* - Talk time sums only "Duration: N min" lines in contact bodies;    */
/*   durations are whole minutes, so seconds are always 0.             */
/* - "Admissions needed today" has no stored daily target. The period  */
/*   target below is the My Performance convention (40 this month —    */
/*   see performance/page.tsx); the daily figure is shown honestly     */
/*   with a "no daily target set" note instead of an invented target.  */
/* ------------------------------------------------------------------ */

export interface DeskProps {
  session: SessionUser;
  teamScope: boolean;
  sp: Record<string, string | string[] | undefined>;
  /** TL Desk member selection; absent = no member scoping. */
  member?: DeskMember | null;
  /** Base path for self-links (tab links etc.); defaults to "/home". */
  basePath?: string;
}

export function spStr(
  sp: Record<string, string | string[] | undefined>,
  key: string
): string {
  const v = sp[key];
  if (Array.isArray(v)) return v[0] ?? "";
  return v ?? "";
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** Dhaka date ("DD-MM-YYYY") of a timestamp or "YYYY-MM-DD" date.
    A bare "YYYY-MM-DD" parses as UTC midnight, which is 06:00 the
    same day in Dhaka, so the date is unchanged. */
export function formatDateDMY(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  const { y, m, day } = dhakaParts(d);
  return `${pad2(day)}-${pad2(m)}-${y}`;
}

/** "SATURDAY, 26-12-2026" — weekday and date in Asia/Dhaka. */
export function formatWeekdayDate(d: Date): string {
  const day = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Dhaka",
    weekday: "long",
  })
    .format(d)
    .toUpperCase();
  return `${day}, ${formatDateDMY(d)}`;
}

/** "07:42 pm" (lowercase am/pm, as in DataBrandix) — Dhaka time. */
export function formatTime12(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  const { hour: h24, minute } = dhakaClock(d);
  const ampm = h24 < 12 ? "am" : "pm";
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${pad2(h)}:${pad2(minute)} ${ampm}`;
}

/** "26-12-2026, 07:42 pm" */
export function formatDateTimeDMY(
  value: string | Date | null | undefined
): string {
  if (!value) return "—";
  return `${formatDateDMY(value)}, ${formatTime12(value)}`;
}

export function formatTaka(amount: number): string {
  return (
    "৳" + Math.round(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")
  );
}

/** "23m" / "1h 04m" — whole minutes only (see note above). */
export function formatTalkTime(totalMinutes: number): string {
  if (totalMinutes <= 0) return "0m";
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return h > 0 ? `${h}h ${pad2(m)}m` : `${m}m`;
}

export function talkMinutesOf(body: string): number {
  const parsed = parseContactBody(body);
  const m = (parsed.duration ?? "").match(/(\d+)/);
  return m ? parseInt(m[1], 10) : 0;
}

export interface DayBounds {
  todayStart: Date;
  todayEnd: Date;
  tomorrowStart: Date;
  tomorrowEnd: Date;
  monthStart: Date;
  monthEnd: Date;
  todayStr: string;
  tomorrowStr: string;
  monthStartStr: string;
  monthEndStr: string;
}

/** "Today" and the surrounding bounds in Asia/Dhaka. All Date bounds
    are Dhaka-midnight UTC instants (00:00 Dhaka = 18:00Z the day
    before); the YYYY-MM-DD strings are Dhaka dates. Dhaka has no DST,
    so every bound is exactly 24h apart. */
export function dayBounds(now = new Date()): DayBounds {
  const { y, m, day } = dhakaParts(now);
  const todayStart = dhakaMidnightUTC(y, m, day);
  const todayEnd = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);
  const tomorrowStart = todayEnd;
  const tomorrowEnd = new Date(todayStart.getTime() + 2 * 24 * 60 * 60 * 1000);
  const monthStart = dhakaMidnightUTC(y, m, 1);
  const monthEnd = dhakaMidnightUTC(y, m + 1, 1);
  const iso = (d: Date) => dhakaDateISO(d);
  return {
    todayStart,
    todayEnd,
    tomorrowStart,
    tomorrowEnd,
    monthStart,
    monthEnd,
    todayStr: iso(todayStart),
    tomorrowStr: iso(tomorrowStart),
    monthStartStr: iso(monthStart),
    monthEndStr: iso(monthEnd),
  };
}

export function inWindow(v: string | null, s: Date, e: Date): boolean {
  if (!v) return false;
  const t = new Date(v).getTime();
  return t >= s.getTime() && t < e.getTime();
}

export const INCENTIVE_PER_ADMISSION = 500;
/** My Performance convention (performance/page.tsx): 40 this month. */
export const MONTHLY_ADMISSION_TARGET = 40;

export interface DeskLead {
  id: string;
  stage: string;
  source: string;
  temperature: string;
  program: string;
  program_level: string;
  owner_id: string | null;
  created_at: string;
  updated_at: string;
  next_followup_at: string | null;
  re_enquiry_count: number;
}

export interface DeskNote {
  id: string;
  lead_id: string;
  kind: string;
  body: string;
  outcome: string;
  author_id: string | null;
  created_at: string;
}

export interface DeskVisit {
  id: string;
  lead_id: string;
  scheduled_for: string;
  status: string;
}

export interface DeskBooking {
  id: string;
  lead_id: string;
  status: string;
  target_amount: number;
  paid_amount: number;
  created_at: string;
}

export interface DeskHandover {
  id: string;
  lead_id: string;
  status: string;
  to_officer_id: string | null;
  from_officer: string;
  returned_reason: string | null;
  handed_at: string;
}

export interface DeskAdmission {
  id: string;
  lead_id: string | null;
  fee: number;
  type: string;
  source: string | null;
  admitted_on: string;
}

const CALL_AGAIN_OUTCOMES = ["No answer", "Busy", "Call back later"];
const ACTIVE_EXCLUDED = ["admitted", "rejected_lost"];

export interface DeskData {
  bounds: DayBounds;
  isCounselor: boolean;
  officerName: string;
  /** Active leads in scope (stage not admitted / lost). */
  activeLeads: DeskLead[];
  contactLogsByLead: Map<string, DeskNote[]>;
  latestContactOf: (leadId: string) => DeskNote | null;
  visits: DeskVisit[];
  bookings: DeskBooking[];
  handoversToCall: number;
  handoversToday: DeskHandover[];
  handoversTodayCalled: number;
  handoversTodayCame: number;
  handoversTodayAdmitted: number;
  handoversTodayBack: number;
  todaysLogs: DeskNote[];
  firstContactToday: number;
  followupAttemptsToday: number;
  talkMinutesToday: number;
  callsToday: number;
  connectedToday: number;
  leadsTouchedToday: number;
  leadsAssignedToday: number;
  stageChangedToday: number;
  seatBookingsToday: number;
  visitedCampusToday: number;
  totalVisitorsToday: number;
  walkInFreshToday: number;
  scheduledVisitsToday: number;
  admittedToday: DeskAdmission[];
  admittedTodayWalkIn: number;
  admittedMonth: number;
  earnedToday: number;
  hotLeads: number;
  tomorrowVisits: number;
  tomorrowFollowups: number;
}

/** "Why it came back" parsed from the hand-back system note on the lead's
    timeline ("Handed back to <name>: <reason>. ...") — same pattern as
    handovers/page.tsx; the returned_reason column exists only after the
    proposal migration 20261226-handed-back-parity.sql is applied. */
function deriveReturnedReasonFromNote(body: string): string | null {
  const m = body.match(/^Handed back to [^:]+: (.+?)\./);
  return m ? m[1].trim() : null;
}

export async function fetchDeskData(
  session: SessionUser,
  teamScope: boolean,
  member?: DeskMember | null
): Promise<DeskData> {
  const supabase = await createServerSupabase();
  const bounds = dayBounds();
  const { todayStart, todayEnd, tomorrowStart, tomorrowEnd, monthStart, monthEnd } =
    bounds;
  // Member scope (TL Desk ?show=) overrides both the team and the
  // session-user rules below; member.role falls back to the session role.
  const officerName = member?.name ?? session.profile?.full_name ?? "";
  const isCounselor =
    member?.role !== undefined
      ? member.role === "counselor"
      : session.profile?.role === "counselor";
  const memberScoped = !!member;

  // Active leads in scope.
  let leadsQ = supabase
    .from("leads")
    .select(
      "id, stage, source, temperature, program, program_level, owner_id, created_at, updated_at, next_followup_at, re_enquiry_count"
    )
    .not("stage", "in", '("admitted","rejected_lost")')
    .limit(10000);
  if (memberScoped) leadsQ = leadsQ.eq("owner_id", member.id);
  else if (!teamScope) leadsQ = leadsQ.eq("owner_id", session.authId);
  const { data: leadsRaw } = await leadsQ;
  const activeLeads = ((leadsRaw ?? []) as DeskLead[]).filter(
    (l) => !ACTIVE_EXCLUDED.includes(l.stage)
  );
  const leadIds = new Set(activeLeads.map((l) => l.id));

  // Contact logs for the scoped leads (my-calls rule: scoped by lead, not
  // by note author, so a teammate's log on your lead still counts).
  const { data: notesRaw } = await supabase
    .from("lead_notes")
    .select("id, lead_id, kind, body, outcome, author_id, created_at")
    .order("created_at", { ascending: false })
    .limit(20000);
  const notes = ((notesRaw ?? []) as DeskNote[]).filter((n) =>
    leadIds.has(n.lead_id)
  );
  const contactLogsByLead = new Map<string, DeskNote[]>();
  for (const n of notes) {
    if (!isContactLogRow(n.kind, n.body)) continue;
    const list = contactLogsByLead.get(n.lead_id);
    if (list) list.push(n);
    else contactLogsByLead.set(n.lead_id, [n]);
  }
  const latestContactOf = (leadId: string) =>
    contactLogsByLead.get(leadId)?.[0] ?? null;

  const { data: visitsRaw } = await supabase
    .from("visits")
    .select("id, lead_id, scheduled_for, status")
    .limit(10000);
  const visits = ((visitsRaw ?? []) as DeskVisit[]).filter((v) =>
    leadIds.has(v.lead_id)
  );

  const { data: bookingsRaw } = await supabase
    .from("seat_bookings")
    .select("id, lead_id, status, target_amount, paid_amount, created_at")
    .limit(10000);
  const bookings = ((bookingsRaw ?? []) as DeskBooking[]).filter((b) =>
    leadIds.has(b.lead_id)
  );

  // Handovers: to_call waiting for the viewer (teamScope = whole team).
  // Non-admins also see handovers they sent (from_officer = their name),
  // so handed-back leads are visible — same as handovers/page.tsx.
  // A member view shows handovers TO that member plus ones they sent.
  let handoversAll: DeskHandover[] = [];
  if (memberScoped) {
    const [{ data: toMember }, { data: fromMember }] = await Promise.all([
      supabase
        .from("handovers")
        .select("id, lead_id, status, to_officer_id, from_officer, returned_reason, handed_at")
        .eq("to_officer_id", member.id)
        .order("handed_at", { ascending: false })
        .limit(500),
      supabase
        .from("handovers")
        .select("id, lead_id, status, to_officer_id, from_officer, returned_reason, handed_at")
        .eq("from_officer", officerName)
        .order("handed_at", { ascending: false })
        .limit(500),
    ]);
    const byId = new Map<string, DeskHandover>();
    for (const h of [...((toMember ?? []) as DeskHandover[]), ...((fromMember ?? []) as DeskHandover[])])
      byId.set(h.id, h);
    handoversAll = [...byId.values()];
  } else if (teamScope) {
    const { data } = await supabase
      .from("handovers")
      .select("id, lead_id, status, to_officer_id, from_officer, returned_reason, handed_at")
      .order("handed_at", { ascending: false })
      .limit(1000);
    handoversAll = (data ?? []) as DeskHandover[];
  } else {
    const [{ data: toMe }, { data: fromMe }] = await Promise.all([
      supabase
        .from("handovers")
        .select("id, lead_id, status, to_officer_id, from_officer, returned_reason, handed_at")
        .eq("to_officer_id", session.authId)
        .order("handed_at", { ascending: false })
        .limit(500),
      supabase
        .from("handovers")
        .select("id, lead_id, status, to_officer_id, from_officer, returned_reason, handed_at")
        .eq("from_officer", officerName)
        .order("handed_at", { ascending: false })
        .limit(500),
    ]);
    const byId = new Map<string, DeskHandover>();
    for (const h of [...((toMe ?? []) as DeskHandover[]), ...((fromMe ?? []) as DeskHandover[])])
      byId.set(h.id, h);
    handoversAll = [...byId.values()];
  }
  const handoversToCall = handoversAll.filter(
    (h) => h.status === "to_call"
  ).length;
  const handoversToday = handoversAll.filter((h) =>
    inWindow(h.handed_at, todayStart, todayEnd)
  );

  // Notes for handover leads outside the scoped set (for the "Back"
  // derivation below) + lead rows for the walk-in fallback.
  const handoverLeadIds = [...new Set(handoversToday.map((h) => h.lead_id))].filter(
    (id) => !leadIds.has(id)
  );
  let handoverNotes: DeskNote[] = [];
  let handoverLeads: { id: string; source: string; stage: string }[] = [];
  if (handoverLeadIds.length > 0) {
    const [{ data: hn }, { data: hl }] = await Promise.all([
      supabase
        .from("lead_notes")
        .select("id, lead_id, kind, body, outcome, author_id, created_at")
        .in("lead_id", handoverLeadIds)
        .order("created_at", { ascending: false })
        .limit(1000),
      supabase
        .from("leads")
        .select("id, source, stage")
        .in("id", handoverLeadIds),
    ]);
    handoverNotes = (hn ?? []) as DeskNote[];
    handoverLeads = (hl ?? []) as { id: string; source: string; stage: string }[];
  }
  const handoverLeadById = new Map(handoverLeads.map((l) => [l.id, l]));
  const leadSourceOf = (leadId: string) =>
    activeLeads.find((l) => l.id === leadId)?.source ??
    handoverLeadById.get(leadId)?.source ??
    "";
  const leadStageOf = (leadId: string) =>
    activeLeads.find((l) => l.id === leadId)?.stage ??
    handoverLeadById.get(leadId)?.stage ??
    "";
  const isReturned = (h: DeskHandover): boolean =>
    h.status === "handed_back" ||
    !!h.returned_reason?.trim() ||
    handoverNotes.some(
      (n) => n.lead_id === h.lead_id && deriveReturnedReasonFromNote(n.body)
    );
  const handoversTodayCalled = handoversToday.filter(
    (h) => h.status === "done"
  ).length;
  const handoversTodayCame = handoversToday.filter((h) =>
    visits.some(
      (v) =>
        v.lead_id === h.lead_id &&
        (v.status === "visited" || v.status === "admitted")
    )
  ).length;
  const handoversTodayAdmitted = handoversToday.filter(
    (h) => leadStageOf(h.lead_id) === "admitted"
  ).length;
  const handoversTodayBack = handoversToday.filter(isReturned).length;

  // Admissions today + this month (followup_by stores the officer's full
  // name, not an id — same as home/page.tsx).
  let admTodayQ = supabase
    .from("admissions")
    .select("id, lead_id, fee, type, source, admitted_on")
    .eq("admitted_on", bounds.todayStr);
  let admMonthQ = supabase
    .from("admissions")
    .select("id", { count: "exact", head: true })
    .gte("admitted_on", bounds.monthStartStr)
    .lt("admitted_on", bounds.monthEndStr);
  if (memberScoped) {
    admTodayQ = admTodayQ.eq("followup_by", officerName);
    admMonthQ = admMonthQ.eq("followup_by", officerName);
  } else if (!teamScope) {
    admTodayQ = admTodayQ.eq("followup_by", officerName);
    admMonthQ = admMonthQ.eq("followup_by", officerName);
  }
  const [{ data: admTodayRaw }, { count: admMonthCount }] = await Promise.all([
    admTodayQ,
    admMonthQ,
  ]);
  const admittedToday = (admTodayRaw ?? []) as DeskAdmission[];
  const admittedTodayWalkIn = admittedToday.filter((a) => {
    if (a.source) return a.source === "walk_in";
    return a.lead_id ? leadSourceOf(a.lead_id) === "walk_in" : false;
  }).length;

  // Today stats from today's contact logs.
  const todaysLogs = notes.filter(
    (n) => isContactLogRow(n.kind, n.body) && inWindow(n.created_at, todayStart, todayEnd)
  );
  const firstContactToday = todaysLogs.filter((n) => {
    const logs = contactLogsByLead.get(n.lead_id) ?? [];
    return logs[logs.length - 1]?.id === n.id;
  }).length;
  const talkMinutesToday = todaysLogs.reduce(
    (sum, n) => sum + talkMinutesOf(n.body),
    0
  );
  const callsToday = notes.filter(
    (n) => n.kind === "call" && inWindow(n.created_at, todayStart, todayEnd)
  ).length;
  const connectedToday = todaysLogs.filter(
    (n) => n.outcome === "Connected (talked)"
  ).length;
  const leadsTouchedToday = new Set(todaysLogs.map((n) => n.lead_id)).size;

  const leadsAssignedToday = activeLeads.filter((l) =>
    inWindow(l.created_at, todayStart, todayEnd)
  ).length;
  const stageChangedToday = activeLeads.filter((l) =>
    inWindow(l.updated_at, todayStart, todayEnd)
  ).length;
  const seatBookingsToday = bookings.filter((b) =>
    inWindow(b.created_at, todayStart, todayEnd)
  ).length;

  const visitsToday = visits.filter((v) =>
    inWindow(v.scheduled_for, todayStart, todayEnd)
  );
  const visitedCampusToday = visitsToday.filter(
    (v) => v.status === "visited" || v.status === "admitted"
  ).length;
  const walkInFreshToday = activeLeads.filter(
    (l) => l.source === "walk_in" && inWindow(l.created_at, todayStart, todayEnd)
  ).length;
  const scheduledVisitsToday = visitsToday.filter(
    (v) => v.status === "upcoming" || v.status === "due"
  ).length;
  // Total Visitors: visits scheduled for today (any status) + fresh
  // walk-in leads created today that have no visit row today.
  const visitLeadIdsToday = new Set(visitsToday.map((v) => v.lead_id));
  const walkInWithoutVisit = activeLeads.filter(
    (l) =>
      l.source === "walk_in" &&
      inWindow(l.created_at, todayStart, todayEnd) &&
      !visitLeadIdsToday.has(l.id)
  ).length;
  const totalVisitorsToday = visitsToday.length + walkInWithoutVisit;

  const hotLeads = activeLeads.filter(
    (l) => l.temperature === "hot" || l.stage === "hot_call"
  ).length;
  const tomorrowVisits = visits.filter(
    (v) =>
      (v.status === "upcoming" || v.status === "due") &&
      inWindow(v.scheduled_for, tomorrowStart, tomorrowEnd)
  ).length;
  const tomorrowFollowups = activeLeads.filter((l) =>
    inWindow(l.next_followup_at, tomorrowStart, tomorrowEnd)
  ).length;

  return {
    bounds,
    isCounselor,
    officerName,
    activeLeads,
    contactLogsByLead,
    latestContactOf,
    visits,
    bookings,
    handoversToCall,
    handoversToday,
    handoversTodayCalled,
    handoversTodayCame,
    handoversTodayAdmitted,
    handoversTodayBack,
    todaysLogs,
    firstContactToday,
    followupAttemptsToday: todaysLogs.length - firstContactToday,
    talkMinutesToday,
    callsToday,
    connectedToday,
    leadsTouchedToday,
    leadsAssignedToday,
    stageChangedToday,
    seatBookingsToday,
    visitedCampusToday,
    totalVisitorsToday,
    walkInFreshToday,
    scheduledVisitsToday,
    admittedToday,
    admittedTodayWalkIn,
    admittedMonth: admMonthCount ?? 0,
    earnedToday: admittedToday.length * INCENTIVE_PER_ADMISSION,
    hotLeads,
    tomorrowVisits,
    tomorrowFollowups,
  };
}

/** Chip predicates shared by DeskToday cards — identical to the My Calls
    chip rules in my-calls/page.tsx (counts over the scope-filtered
    ACTIVE leads, before any dropdown filter is applied).
    extraQuery (e.g. "owner=<authId>" or "scope=team") is appended as
    `&${extraQuery}` to every card href so a drill-down keeps the same
    scope the desk was showing. */
export function deskCardCounts(
  data: DeskData,
  extraQuery?: string
): {
  key: string;
  label: string;
  sub: string;
  allClearWhenZero: boolean;
  count: number;
  href: string;
}[] {
  const { activeLeads, contactLogsByLead, latestContactOf, visits, bookings } =
    data;
  const { todayStart, todayEnd } = data.bounds;
  const suffix = extraQuery ? `&${extraQuery}` : "";
  const hasVisitToday = (leadId: string) =>
    visits.some(
      (v) =>
        v.lead_id === leadId &&
        (v.status === "upcoming" || v.status === "due") &&
        inWindow(v.scheduled_for, todayStart, todayEnd)
    );
  return [
    {
      key: "re_enquire",
      label: "Re-Enquire",
      sub: "Student came back — call now",
      allClearWhenZero: false,
      count: activeLeads.filter((l) => l.re_enquiry_count > 0).length,
      href: `/my-calls?chip=re_enquire${suffix}`,
    },
    {
      key: "first_contact",
      label: "First contact pending",
      sub: "Newly assigned leads with no first contact yet",
      allClearWhenZero: true,
      count: activeLeads.filter(
        (l) =>
          l.stage === "new_lead" &&
          (contactLogsByLead.get(l.id)?.length ?? 0) === 0
      ).length,
      href: `/my-calls?chip=first_contact${suffix}`,
    },
    {
      key: "call_again",
      label: "Call again",
      sub: "Called, not reached — try again",
      allClearWhenZero: false,
      count: activeLeads.filter((l) => {
        const latest = latestContactOf(l.id);
        if (!latest) return false;
        if (CALL_AGAIN_OUTCOMES.includes(latest.outcome)) return true;
        const prospects = parseContactBody(latest.body).prospects;
        return prospects === "maybe" || prospects === "negative";
      }).length,
      href: `/my-calls?chip=call_again${suffix}`,
    },
    {
      key: "overdue",
      label: "Overdue",
      sub: "Missed follow-ups and visits. Act on these first.",
      allClearWhenZero: false,
      count: activeLeads.filter(
        (l) =>
          !!l.next_followup_at &&
          new Date(l.next_followup_at).getTime() < todayStart.getTime()
      ).length,
      href: `/my-calls?chip=overdue${suffix}`,
    },
    {
      key: "today_followup",
      label: "Today Follow-Up",
      sub: "Follow-ups scheduled for today",
      allClearWhenZero: false,
      count: activeLeads.filter((l) =>
        inWindow(l.next_followup_at, todayStart, todayEnd)
      ).length,
      href: `/my-calls?chip=today_followup${suffix}`,
    },
    {
      key: "today_visit",
      label: "Today Visit Schedule",
      sub: "Visits scheduled for today",
      allClearWhenZero: true,
      count: activeLeads.filter((l) => hasVisitToday(l.id)).length,
      href: `/my-calls?chip=today_visit${suffix}`,
    },
    {
      key: "booking_due",
      label: "Booking due",
      sub: "Seat bookings with a balance left to collect",
      allClearWhenZero: false,
      count: activeLeads.filter((l) =>
        bookings.some(
          (b) =>
            b.lead_id === l.id &&
            (b.status === "waiting" || b.status === "ready") &&
            b.paid_amount < b.target_amount
        )
      ).length,
      href: `/my-calls?chip=booking_due${suffix}`,
    },
    {
      key: "number_fixed",
      label: "Number Fixed",
      sub: "Leads whose number was fixed",
      allClearWhenZero: true,
      count: activeLeads.filter((l) =>
        (contactLogsByLead.get(l.id) ?? []).some((n) =>
          /number fixed/i.test(n.body)
        )
      ).length,
      href: `/my-calls?chip=number_fixed${suffix}`,
    },
  ];
}
