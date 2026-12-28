import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canSeeAllLeads, canWrite } from "@/lib/auth";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { isContactLogRow, parseContactBody } from "@/components/leads/log-contact-format";
import { STAGE_FILTER_OPTIONS } from "@/components/leads/StagePill";
import { relativeTime } from "@/components/leads/format";
import type { LeadStage } from "@/lib/types";
import { programShortCode } from "@/lib/programs";
import { MyCallsTable, type MyCallRow } from "./MyCallsTable";

export const dynamic = "force-dynamic";

/* ------------------------------------------------------------------ */
/* My Calls Today — DataBrandix "My Calls Today — Team" agenda page.   */
/* English only. One row per student, most urgent first.               */
/*                                                                     */
/* SCOPE (?scope=team|mine, ?owner=<authId>): admins (Super Admin /     */
/* Coordinator) see the whole team by default and can switch to their  */
/* own list; ?owner= narrows the team list to one member's leads       */
/* (the TL Desk drills down here with it) and is ignored for officers  */
/* / counselors, who always see their own list.                        */
/*                                                                     */
/* CHIP RULES (all counts are live, computed from leads + lead_notes +  */
/* visits + seat_bookings; counts are over the scope-filtered ACTIVE    */
/* leads — stage not admitted / rejected_lost — before the dropdown    */
/* filters are applied; the table applies chip + dropdowns together):   */
/*   All                 active AND (no follow-up set OR follow-up <=   */
/*                       end of today)                                 */
/*   Re-Enquire          re_enquiry_count > 0                          */
/*   First contact       stage = new_lead AND no contact-log note yet  */
/*     pending                                                         */
/*   Call again          latest contact outcome in (No answer, Busy,   */
/*                       Call back later) OR latest prospects Maybe /  */
/*                       Negative                                      */
/*   Number Fixed        a lead_notes body contains the marker         */
/*                       "number fixed" (case-insensitive). No such    */
/*                       marker exists yet, so this is 0 until the Bad */
/*                       Contacts page starts writing it.              */
/*   Overdue             next_followup_at < start of today             */
/*   Today Follow-Up     next_followup_at within today                 */
/*   Upcoming Follow-Up  next_followup_at after today, within the      */
/*                       horizon: Today mode = tomorrow only; Period / */
/*                       Dates mode = within the selected date range   */
/*   Hot                 temperature = hot OR stage = hot_call         */
/*   Today Visit         a visit scheduled today, status upcoming/due  */
/*     Schedule                                                        */
/*   Upcoming Visit      a visit within the horizon, status            */
/*     Schedule          upcoming/due                                  */
/*   Rescheduled         a visit with status rescheduled               */
/*   No Show             a visit with status no_show                   */
/*   Booking due         a seat_booking with status waiting/ready AND  */
/*                       paid_amount < target_amount (balance left)    */
/*   Counseling Pending  stage = visited AND no visit-kind note whose  */
/*     (Visited)         body mentions "counsel" — approximation:      */
/*                       there is no counseling-panel answer column.   */
/*   Academic info       program empty OR program_level empty. The     */
/*     incomplete        add-lead-parity qualification columns         */
/*                       (qualification_type etc.) are proposal-only   */
/*                       and NOT in the live schema, so they cannot    */
/*                       be checked yet.                               */
/*   Old leads           created more than 30 days ago, still active   */
/*                                                                     */
/* Fetch caps: leads 10,000 / notes 20,000 / visits 10,000 / bookings  */
/* 10,000 rows. If the live data ever grows past a cap, counts and the  */
/* table silently cover only the fetched rows — the cap is a known      */
/* limit, not a silent filter on the query.                            */
/* ------------------------------------------------------------------ */

const ACTIVE_EXCLUDED: LeadStage[] = ["admitted", "rejected_lost"];

/* Tooltips carry the English meaning of the Bengali tooltip texts on the
   DataBrandix My Calls chips (counselor deep dive 2026-12-26, §3.2). */
const CHIPS = [
  { key: "all", label: "All", tip: "All" },
  { key: "re_enquire", label: "Re-Enquire", tip: "Re-enquiry leads" },
  {
    key: "first_contact",
    label: "First contact pending",
    tip: "Newly assigned leads with no first contact yet",
  },
  { key: "call_again", label: "Call again", tip: "Needs another call" },
  {
    key: "number_fixed",
    label: "Number Fixed",
    tip: "Leads whose number was fixed",
  },
  {
    key: "overdue",
    label: "Overdue",
    tip: "Leads whose follow-up is missed by more than 7 days",
  },
  {
    key: "today_followup",
    label: "Today Follow-Up",
    tip: "Follow-ups due today",
  },
  {
    key: "upcoming_followup",
    label: "Upcoming Follow-Up",
    tip: "Follow-ups due soon",
  },
  {
    key: "hot",
    label: "Hot",
    tip: "Leads currently in Hot Call stage. A look-over list; they do not come into All by themselves.",
  },
  {
    key: "today_visit",
    label: "Today Visit Schedule",
    tip: "Visits scheduled for today",
  },
  {
    key: "upcoming_visit",
    label: "Upcoming Visit Schedule",
    tip: "Visits scheduled ahead",
  },
  { key: "rescheduled", label: "Rescheduled", tip: "Rescheduled visits" },
  {
    key: "no_show",
    label: "No Show",
    tip: "Visits the student did not attend",
  },
  { key: "booking_due", label: "Booking due", tip: "Seat bookings due" },
  {
    key: "counseling_pending",
    label: "Counseling Pending (Visited)",
    tip: "Visited leads waiting for counseling",
  },
  {
    key: "academic_incomplete",
    label: "Academic info incomplete",
    tip: "Leads needing Academic info before moving to Hot Call",
  },
  {
    key: "old_leads",
    label: "Old leads",
    tip: "Leads older than 30 days",
  },
] as const;

type ChipKey = (typeof CHIPS)[number]["key"];

const SOURCE_OPTIONS = [
  { value: "web", label: "Web" },
  { value: "facebook", label: "Facebook" },
  { value: "referral", label: "Referral" },
  { value: "walk_in", label: "Walk-in" },
  { value: "phone", label: "Phone" },
] as const;

const DEFAULT_FROM = "2026-12-01";
const DEFAULT_TO = "2026-12-31";
const PER_PAGE = 25;

const CALL_AGAIN_OUTCOMES = ["No answer", "Busy", "Call back later"];

interface LeadRow {
  id: string;
  name: string;
  program: string;
  program_level: string;
  stage: LeadStage;
  source: string;
  temperature: string;
  owner_id: string | null;
  owner_name: string;
  last_contact_at: string | null;
  next_followup_at: string | null;
  re_enquiry_count: number;
  lost_reason: string | null;
  created_at: string;
}

interface NoteRow {
  id: string;
  lead_id: string;
  kind: string;
  body: string;
  outcome: string;
  author_name: string;
  created_at: string;
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function parseDateParam(value: string | undefined, fallback: string): string {
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const d = new Date(`${value}T00:00:00`);
    if (!Number.isNaN(d.getTime())) return value;
  }
  return fallback;
}

function ordinal(n: number): string {
  if (n === 1) return "1st";
  if (n === 2) return "2nd";
  if (n === 3) return "3rd";
  return `${n}th`;
}

function fmtNum(n: number): string {
  return n.toLocaleString("en-US");
}

export default async function MyCallsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const supabase = await createServerSupabase();
  const params = await searchParams;
  const writable = canWrite(session);

  const isAdmin = canSeeAllLeads(session);
  // Officers always see only their own list; admins choose team / own.
  const scope: "team" | "mine" =
    isAdmin && params.scope !== "mine" ? "team" : "mine";
  const teamMode = isAdmin && scope === "team";
  // Admin-only member filter: ?owner=<authId> shows one member's leads
  // (the TL Desk drills down here with it). Ignored for officers /
  // counselors, who always see their own list, and in "mine" scope.
  const ownerParam = teamMode ? (params.owner ?? "") : "";

  const range: "today" | "period" | "dates" =
    params.range === "today" || params.range === "dates" ? params.range : "period";
  const from = parseDateParam(params.from, DEFAULT_FROM);
  const to = parseDateParam(params.to, DEFAULT_TO);
  const fromDate = new Date(`${from}T00:00:00`);
  const toDate = new Date(`${to}T00:00:00`);
  const rangeDays =
    Number.isNaN(toDate.getTime()) || Number.isNaN(fromDate.getTime())
      ? 31
      : Math.max(1, Math.round((toDate.getTime() - fromDate.getTime()) / 86400000) + 1);

  const chip: ChipKey = CHIPS.some((c) => c.key === params.chip)
    ? (params.chip as ChipKey)
    : "all";
  const filterSource = params.source ?? "";
  const filterProgram = params.program ?? "";
  const filterLevel = params.level ?? "";
  const filterStage = params.stage ?? "";
  const page = Math.max(1, parseInt(params.page || "1", 10) || 1);

  const now = new Date();
  const todayStart = startOfDay(now);
  const todayEnd = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);
  const tomorrowStart = todayEnd;
  const tomorrowEnd = new Date(todayStart.getTime() + 2 * 24 * 60 * 60 * 1000);
  // Horizon for the Upcoming chips: Today = tomorrow only; Period/Dates =
  // after today up to the end of the selected range.
  const horizonStart = range === "today" ? tomorrowStart : todayEnd;
  const horizonEnd =
    range === "today"
      ? tomorrowEnd
      : new Date(toDate.getTime() + 24 * 60 * 60 * 1000);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 86400000);

  // ---- Fetch (RLS scopes leads for officers automatically) ----
  const { data: leadData } = await supabase
    .from("leads")
    .select(
      "id, name, program, program_level, stage, source, temperature, owner_id, owner_name, last_contact_at, next_followup_at, re_enquiry_count, lost_reason, created_at"
    )
    .order("created_at", { ascending: true })
    .limit(10000);
  const { data: noteData } = await supabase
    .from("lead_notes")
    .select("id, lead_id, kind, body, outcome, author_name, created_at")
    .order("created_at", { ascending: false })
    .limit(20000);
  const { data: visitData } = await supabase
    .from("visits")
    .select("id, lead_id, scheduled_for, status")
    .limit(10000);
  const { data: bookingData } = await supabase
    .from("seat_bookings")
    .select("id, lead_id, status, target_amount, paid_amount")
    .limit(10000);

  const allLeads = (leadData ?? []) as LeadRow[];
  const notes = (noteData ?? []) as NoteRow[];
  const visits = (visitData ?? []) as {
    id: string;
    lead_id: string;
    scheduled_for: string;
    status: string;
  }[];
  const bookings = (bookingData ?? []) as {
    id: string;
    lead_id: string;
    status: string;
    target_amount: number;
    paid_amount: number;
  }[];

  // Scope: team = every lead visible to the viewer; own = only leads owned
  // by the viewer. (Officers are forced to "mine" above.) An admin's
  // ?owner= narrows the team list to one member's leads.
  const scopedLeads = ownerParam
    ? allLeads.filter((l) => l.owner_id === ownerParam)
    : teamMode
      ? allLeads
      : allLeads.filter((l) => l.owner_id === session.authId);
  const scopedIds = new Set(scopedLeads.map((l) => l.id));
  const isActive = (l: LeadRow) => !ACTIVE_EXCLUDED.includes(l.stage);
  const activeLeads = scopedLeads.filter(isActive);

  // Display name for an ?owner= member view (profile first, then the
  // owner name stored on their leads).
  let ownerName = "";
  if (ownerParam) {
    const { data: ownerRow } = await supabase
      .from("profiles_public")
      .select("full_name")
      .eq("id", ownerParam)
      .limit(1);
    ownerName =
      ownerRow?.[0]?.full_name ?? scopedLeads[0]?.owner_name ?? "";
  }

  // ---- Per-lead derived info from notes / visits / bookings ----
  const notesByLead = new Map<string, NoteRow[]>();
  for (const n of notes) {
    if (!scopedIds.has(n.lead_id)) continue;
    const list = notesByLead.get(n.lead_id);
    if (list) list.push(n);
    else notesByLead.set(n.lead_id, [n]);
  }
  const visitsByLead = new Map<string, typeof visits>();
  for (const v of visits) {
    if (!scopedIds.has(v.lead_id)) continue;
    const list = visitsByLead.get(v.lead_id);
    if (list) list.push(v);
    else visitsByLead.set(v.lead_id, [v]);
  }
  const bookingsByLead = new Map<string, typeof bookings>();
  for (const b of bookings) {
    if (!scopedIds.has(b.lead_id)) continue;
    const list = bookingsByLead.get(b.lead_id);
    if (list) list.push(b);
    else bookingsByLead.set(b.lead_id, [b]);
  }

  interface Derived {
    contactLogs: NoteRow[];
    latestContact: NoteRow | null;
    latestNote: NoteRow | null;
    hasNumberFixed: boolean;
    hasCounselNote: boolean;
  }
  const derivedByLead = new Map<string, Derived>();
  for (const l of scopedLeads) {
    const list = notesByLead.get(l.id) ?? [];
    const contactLogs = list.filter((n) => isContactLogRow(n.kind, n.body));
    derivedByLead.set(l.id, {
      contactLogs,
      latestContact: contactLogs[0] ?? null,
      latestNote: list[0] ?? null,
      hasNumberFixed: list.some((n) => /number fixed/i.test(n.body)),
      hasCounselNote: list.some(
        (n) => n.kind === "visit" && /counsel/i.test(n.body)
      ),
    });
  }

  const timeOf = (v: string | null) => (v ? new Date(v).getTime() : NaN);
  const inWindow = (v: string | null, start: Date, end: Date) => {
    if (!v) return false;
    const t = new Date(v).getTime();
    return t >= start.getTime() && t < end.getTime();
  };

  // ---- Chip predicates (shared by counts and table filtering) ----
  const chipMatches: Record<ChipKey, (l: LeadRow) => boolean> = {
    all: (l) => {
      const fu = l.next_followup_at;
      return !fu || new Date(fu).getTime() <= todayEnd.getTime();
    },
    re_enquire: (l) => l.re_enquiry_count > 0,
    first_contact: (l) =>
      l.stage === "new_lead" &&
      (derivedByLead.get(l.id)?.contactLogs.length ?? 0) === 0,
    call_again: (l) => {
      const latest = derivedByLead.get(l.id)?.latestContact;
      if (!latest) return false;
      if (CALL_AGAIN_OUTCOMES.includes(latest.outcome)) return true;
      const prospects = parseContactBody(latest.body).prospects;
      return prospects === "maybe" || prospects === "negative";
    },
    number_fixed: (l) => derivedByLead.get(l.id)?.hasNumberFixed ?? false,
    overdue: (l) => {
      const fu = l.next_followup_at;
      return !!fu && new Date(fu).getTime() < todayStart.getTime();
    },
    today_followup: (l) => inWindow(l.next_followup_at, todayStart, todayEnd),
    upcoming_followup: (l) =>
      !!l.next_followup_at &&
      new Date(l.next_followup_at).getTime() >= horizonStart.getTime() &&
      new Date(l.next_followup_at).getTime() < horizonEnd.getTime(),
    hot: (l) => l.temperature === "hot" || l.stage === "hot_call",
    today_visit: (l) =>
      (visitsByLead.get(l.id) ?? []).some(
        (v) =>
          (v.status === "upcoming" || v.status === "due") &&
          inWindow(v.scheduled_for, todayStart, todayEnd)
      ),
    upcoming_visit: (l) =>
      (visitsByLead.get(l.id) ?? []).some(
        (v) =>
          (v.status === "upcoming" || v.status === "due") &&
          inWindow(v.scheduled_for, horizonStart, horizonEnd)
      ),
    rescheduled: (l) =>
      (visitsByLead.get(l.id) ?? []).some((v) => v.status === "rescheduled"),
    no_show: (l) =>
      (visitsByLead.get(l.id) ?? []).some((v) => v.status === "no_show"),
    booking_due: (l) =>
      (bookingsByLead.get(l.id) ?? []).some(
        (b) =>
          (b.status === "waiting" || b.status === "ready") &&
          b.paid_amount < b.target_amount
      ),
    counseling_pending: (l) =>
      l.stage === "visited" &&
      !(derivedByLead.get(l.id)?.hasCounselNote ?? false),
    academic_incomplete: (l) => !l.program?.trim() || !l.program_level?.trim(),
    old_leads: (l) => new Date(l.created_at).getTime() < thirtyDaysAgo.getTime(),
  };

  const counts = new Map<ChipKey, number>();
  for (const c of CHIPS) {
    let n = 0;
    for (const l of activeLeads) if (chipMatches[c.key](l)) n++;
    counts.set(c.key, n);
  }

  // ---- Table rows: chip + dropdown filters, most urgent first ----
  let rows = activeLeads.filter((l) => chipMatches[chip](l));
  if (filterSource) rows = rows.filter((l) => l.source === filterSource);
  if (filterProgram) rows = rows.filter((l) => l.program === filterProgram);
  if (filterLevel) rows = rows.filter((l) => l.program_level === filterLevel);
  if (filterStage) rows = rows.filter((l) => l.stage === filterStage);

  rows.sort((a, b) => {
    const aOver = a.next_followup_at
      ? new Date(a.next_followup_at).getTime() < now.getTime()
      : false;
    const bOver = b.next_followup_at
      ? new Date(b.next_followup_at).getTime() < now.getTime()
      : false;
    if (aOver !== bOver) return aOver ? -1 : 1;
    const aFu = timeOf(a.next_followup_at);
    const bFu = timeOf(b.next_followup_at);
    if (!Number.isNaN(aFu) || !Number.isNaN(bFu)) {
      if (Number.isNaN(aFu)) return 1;
      if (Number.isNaN(bFu)) return -1;
      if (aFu !== bFu) return aFu - bFu;
    }
    return (
      new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );
  });

  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const pageRows = rows.slice((safePage - 1) * PER_PAGE, safePage * PER_PAGE);

  const tableRows: MyCallRow[] = pageRows.map((l) => {
    const d = derivedByLead.get(l.id);
    const attempts = d?.contactLogs.length ?? 0;
    const latest = d?.latestContact ?? null;
    const latestNote = d?.latestNote ?? null;
    const parsed = latestNote ? parseContactBody(latestNote.body) : null;
    const noteText =
      parsed && (parsed.note || parsed.summary)
        ? parsed.note || parsed.summary
        : (latestNote?.body ?? "");
    const fuTime = timeOf(l.next_followup_at);
    const overdue = !Number.isNaN(fuTime) && fuTime < now.getTime();
    const overdueDays = overdue
      ? Math.max(0, Math.floor((now.getTime() - fuTime) / 86400000))
      : 0;
    const lastContactAt = l.last_contact_at ?? latest?.created_at ?? null;
    return {
      id: l.id,
      name: l.name,
      program: l.program,
      source: l.source,
      stage: l.stage,
      ownerName: l.owner_name,
      temperature: l.temperature,
      reEnquiryCount: l.re_enquiry_count,
      nextFollowupAt: l.next_followup_at,
      lastContactAt,
      attemptLabel:
        attempts === 0 ? "No attempt yet" : `${ordinal(attempts)} attempt`,
      latestOutcome: latest?.outcome ?? "",
      latestOutcomeAgo: lastContactAt ? relativeTime(lastContactAt, now) : "Never",
      noteText,
      noteAuthor: latestNote?.author_name ?? "",
      noteAt: latestNote?.created_at ?? null,
      isUrgent: overdue || l.temperature === "hot" || l.stage === "hot_call",
      overdueDays,
    };
  });

  // ---- Filter dropdown options (from the scoped leads) ----
  const programs = [...new Set(scopedLeads.map((l) => l.program).filter(Boolean))].sort();
  const levels = [...new Set(scopedLeads.map((l) => l.program_level).filter(Boolean))].sort();

  // ---- Team banner data ----
  let officerCount = 0;
  let teamLeadName = session.profile?.full_name ?? "";
  if (teamMode) {
    const { data: officers } = await supabase
      .from("profiles_public")
      .select("id, full_name, role")
      .in("role", ["officer", "coordinator", "super_admin"])
      .eq("approved", true);
    officerCount = officers?.length ?? 0;
    const lead =
      officers?.find((o) => o.role === "coordinator") ??
      officers?.find((o) => o.role === "super_admin");
    if (lead?.full_name) teamLeadName = lead.full_name;
  }

  // ---- URL helpers ----
  const baseParams = (): URLSearchParams => {
    const sp = new URLSearchParams();
    if (isAdmin) sp.set("scope", scope);
    if (ownerParam) sp.set("owner", ownerParam);
    sp.set("range", range);
    sp.set("from", from);
    sp.set("to", to);
    if (filterSource) sp.set("source", filterSource);
    if (filterProgram) sp.set("program", filterProgram);
    if (filterLevel) sp.set("level", filterLevel);
    if (filterStage) sp.set("stage", filterStage);
    return sp;
  };
  const chipHref = (key: ChipKey) => {
    const sp = baseParams();
    if (key !== "all") sp.set("chip", key);
    return `/my-calls?${sp.toString()}`;
  };
  const rangeHref = (r: "today" | "period" | "dates") => {
    const sp = baseParams();
    sp.set("range", r);
    if (chip !== "all") sp.set("chip", chip);
    return `/my-calls?${sp.toString()}`;
  };
  const scopeHref = (s: "team" | "mine") => {
    const sp = baseParams();
    // Switching scope leaves the member view: team = whole team, mine =
    // the viewer's own list.
    sp.delete("owner");
    sp.set("scope", s);
    if (chip !== "all") sp.set("chip", chip);
    return `/my-calls?${sp.toString()}`;
  };
  const pageHref = (p: number) => {
    const sp = baseParams();
    if (chip !== "all") sp.set("chip", chip);
    sp.set("page", String(p));
    return `/my-calls?${sp.toString()}`;
  };

  const title = ownerParam
    ? `My Calls Today — ${ownerName || "Member"}`
    : teamMode
      ? "My Calls Today — Team"
      : "My Calls Today — My List";
  const showingFrom = total === 0 ? 0 : (safePage - 1) * PER_PAGE + 1;
  const showingTo = Math.min(total, safePage * PER_PAGE);

  return (
    <div className="space-y-4">
      <PageHeader
        title={title}
        breadcrumb="Admission Lead Contact • My Calls Today"
      />

      {/* Team banner */}
      {teamMode && ownerParam && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50 px-5 py-4 flex flex-wrap items-center gap-4">
          <span className="w-11 h-11 shrink-0 rounded-full bg-blue-600 text-white flex items-center justify-center text-lg">
            👤
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-bold text-slate-900">
              You are viewing {ownerName || "this member"}&apos;s list
            </p>
            <p className="text-sm text-slate-600">
              Only leads owned by {ownerName || "the selected member"} · each
              row names its officer
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/tl-desk"
              className="inline-flex items-center gap-1.5 rounded-full bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700"
            >
              ← Back to TL Desk
            </Link>
            <Link
              href={scopeHref("team")}
              className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
            >
              Whole team list
            </Link>
            <Link
              href={scopeHref("mine")}
              className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
            >
              My own list
            </Link>
          </div>
        </div>
      )}
      {teamMode && !ownerParam && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50 px-5 py-4 flex flex-wrap items-center gap-4">
          <span className="w-11 h-11 shrink-0 rounded-full bg-blue-600 text-white flex items-center justify-center text-lg">
            👥
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-bold text-slate-900">
              You are viewing the whole team&apos;s work ({fmtNum(officerCount)} officers)
            </p>
            <p className="text-sm text-slate-600">
              Team lead: {teamLeadName || "—"} · each row names its officer
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/tl-desk"
              className="inline-flex items-center gap-1.5 rounded-full bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700"
            >
              ← Back to TL Desk
            </Link>
            <Link
              href={scopeHref("mine")}
              className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
            >
              My own list
            </Link>
          </div>
        </div>
      )}
      {!teamMode && isAdmin && (
        <div>
          <Link
            href={scopeHref("team")}
            className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
          >
            ← Back to team list
          </Link>
        </div>
      )}

      {/* Agenda heading */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold tracking-widest text-blue-600">
            TODAY&apos;S AGENDA
          </p>
          <h2 className="text-xl font-bold leading-tight mt-0.5">My Work</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            All = everything due today or earlier, one row per student, the most
            urgent first. The time switch only sets how far ahead the Upcoming
            chips look.
          </p>
        </div>
        {writable && (
          <Link
            href="/leads/new"
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700"
          >
            + Add Lead Contact
          </Link>
        )}
      </div>

      {/* Filter row */}
      <Card>
        <form method="get" className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="scope" value={scope} />
          {ownerParam && <input type="hidden" name="owner" value={ownerParam} />}
          {chip !== "all" && <input type="hidden" name="chip" value={chip} />}
          {/* Time switch */}
          <div className="inline-flex rounded-full bg-slate-900 p-1 text-sm font-semibold">
            {(["today", "period", "dates"] as const).map((r) => (
              <Link
                key={r}
                href={rangeHref(r)}
                className={`rounded-full px-3.5 py-1.5 capitalize ${
                  range === r ? "bg-blue-600 text-white" : "text-slate-300 hover:text-white"
                }`}
              >
                {r === "today" ? "Today" : r === "period" ? "Period" : "Dates"}
              </Link>
            ))}
          </div>
          {/* Date range */}
          <label className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm">
            <span className="text-slate-400">📅</span>
            <input
              type="date"
              name="from"
              defaultValue={from}
              aria-label="From date"
              className="bg-transparent text-sm focus:outline-none"
            />
            <span className="text-slate-400">–</span>
            <input
              type="date"
              name="to"
              defaultValue={to}
              aria-label="To date"
              className="bg-transparent text-sm focus:outline-none"
            />
            <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-bold text-violet-700">
              {rangeDays} days
            </span>
          </label>
          <input type="hidden" name="range" value={range} />
          <button
            type="submit"
            className="rounded-xl bg-slate-900 px-3.5 py-2 text-sm font-bold text-white hover:bg-slate-800"
          >
            Apply
          </button>
          {/* Dropdowns */}
          <select
            name="source"
            defaultValue={filterSource}
            aria-label="Lead source"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">Lead Source · All</option>
            {SOURCE_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          <select
            name="program"
            defaultValue={filterProgram}
            aria-label="Program"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">Program · All</option>
            {programs.map((p) => (
              <option key={p} value={p}>
                {programShortCode(p)}
              </option>
            ))}
          </select>
          <select
            name="level"
            defaultValue={filterLevel}
            aria-label="Program level"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">Program Level · All</option>
            {levels.map((lv) => (
              <option key={lv} value={lv}>
                {lv}
              </option>
            ))}
          </select>
          <select
            name="stage"
            defaultValue={filterStage}
            aria-label="Stage"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">Stage · All</option>
            {STAGE_FILTER_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </form>
      </Card>

      {/* Chips */}
      <div className="flex flex-wrap gap-2">
        {CHIPS.map((c) => {
          const active = chip === c.key;
          const count = counts.get(c.key) ?? 0;
          return (
            <Link
              key={c.key}
              href={chipHref(c.key)}
              title={c.tip}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-semibold ${
                active
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
              }`}
              aria-current={active ? "true" : undefined}
            >
              {c.label}
              <span
                className={`rounded-full px-1.5 py-0.5 text-xs font-bold ${
                  active ? "bg-white/20 text-white" : "bg-violet-100 text-violet-700"
                }`}
              >
                {fmtNum(count)}
              </span>
            </Link>
          );
        })}
      </div>
      <p className="text-xs text-slate-500 -mt-2">
        Counts are live for{" "}
        {ownerParam
          ? `${ownerName || "this member"}'s list`
          : teamMode
            ? "the whole team"
            : "your list"}{" "}
        and cover active leads only. Number Fixed counts notes marked
        &ldquo;number fixed&rdquo; (none yet — the marker is written by the Bad
        Contacts page). Counseling Pending counts visited leads with no visit
        note mentioning counseling — there is no counseling-panel answer
        column yet. Academic info incomplete checks program / program level
        only — the add-lead qualification columns are proposal-only and not
        in the live schema.
      </p>

      {/* Table */}
      {tableRows.length === 0 ? (
        <Card>
          <EmptyState text="No leads match this view. Try another chip or clear the filters." />
        </Card>
      ) : (
        <MyCallsTable rows={tableRows} writable={writable} />
      )}

      {/* Pagination */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <p className="text-slate-600">
          Showing {showingFrom} to {showingTo} of {fmtNum(total)} entries
        </p>
        <div className="flex items-center gap-2">
          {safePage > 1 ? (
            <Link
              href={pageHref(safePage - 1)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
            >
              Previous
            </Link>
          ) : (
            <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-semibold text-slate-400">
              Previous
            </span>
          )}
          <span className="text-slate-600">
            Page {safePage} of {totalPages}
          </span>
          {safePage < totalPages ? (
            <Link
              href={pageHref(safePage + 1)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
            >
              Next
            </Link>
          ) : (
            <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-semibold text-slate-400">
              Next
            </span>
          )}
        </div>
      </div>

      <p className="text-xs text-slate-400">
        All = active leads with no follow-up set or a follow-up due by the end
        of today. Call buttons only open the Log Contact form — this CRM makes
        no calls itself.
      </p>
    </div>
  );
}
