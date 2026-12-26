import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { Card, StatCard } from "@/components/ui";
import { parseDeskRange, dhakaDateISO, type DeskProps } from "./deskShared";

/* ------------------------------------------------------------------ */
/* §8 — Walk-in Today (OFFICER-ONLY).                                  */
/*                                                                     */
/* DataBrandix officer desk: today's walk-ins, waiting / assigned,     */
/* completed today, walk-in admissions this month.                     */
/*                                                                     */
/* Rules (live, from leads / visits / seat_bookings / admissions):     */
/* - A walk-in is a visit whose lead has source = walk_in (same rule   */
/*   as the Walk-in Visit page). "Today" = the visit's scheduled_for   */
/*   date, local time.                                                 */
/* - Fresh = the walk-in lead was created today and has never          */
/*   re-enquired (re_enquiry_count = 0). Returning = the lead has      */
/*   re-enquired (re_enquiry_count > 0).                               */
/* - Waiting / Assigned use the Walk-in Visit page's derived status:   */
/*   an open visit (upcoming/due) with a seat booking is "Booked";     */
/*   an open visit without one is "Waiting". "Assigned" = the visit    */
/*   has an assigned officer. "Completed" = visit status visited or    */
/*   admitted.                                                         */
/* - Walk-in admissions: an admission whose own source is walk_in,     */
/*   falling back to the linked lead's source (same rule as the        */
/*   Admitted Students page; the admissions.source column is           */
/*   proposal-only, so older rows fall back to the lead).              */
/* - Counselors NEVER see this section (counselor deep dive §3.1: the */
/*   counselor desk has no walk-in sections; counselors cannot admit   */
/*   at all). Super Admin / Coordinator see the team view.             */
/*                                                                     */
/* Omitted on purpose (no data in the app):                            */
/* - "Cycle quota: X / Y" — no cycle or quota table/column exists.     */
/* - "Off Duty" label — the shifts table holds duty rosters only;     */
/*   there is no clock-in / live duty-status data to say whether       */
/*   someone is on or off duty right now.                              */
/* - "Manage Duty" links to /duty, which DOES exist (Officer Duty).    */
/* ------------------------------------------------------------------ */

/** Dhaka date ("YYYY-MM-DD") of a timestamp — a walk-in at 01:00 Dhaka
    is the next day, even though it is still the previous day in UTC. */
function localISO(value: string): string {
  return dhakaDateISO(new Date(value));
}

/** 1st of the month after the YYYY-MM-DD date given. */
function nextMonthISO(startISO: string): string {
  const y = Number(startISO.slice(0, 4));
  const m = Number(startISO.slice(5, 7)); // 1-based
  const d = new Date(Date.UTC(y, m, 1)); // m as 0-based index = next month
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-01`;
}

type WalkinVisit = {
  id: string;
  lead_id: string;
  scheduled_for: string;
  status: string;
  assigned_officer_id: string | null;
};

export default async function DeskWalkIn({ session, teamScope, sp, member }: DeskProps) {
  // Officer-only: the counselor desk has no walk-in sections. Under a
  // member selection the gate follows the member, not the viewer — a
  // Super Admin / Coordinator viewing a counselor member sees nothing,
  // and viewing an officer member sees that officer's walk-ins.
  const memberScoped = !!member;
  const isCounselor =
    member?.role !== undefined
      ? member.role === "counselor"
      : session.profile?.role === "counselor";
  if (isCounselor) return null;

  const range = parseDeskRange(sp);
  const todayISO = range.endISO; // today, local time
  const monthStartISO = range.startISO; // 1st of the current month
  const monthEndISO = nextMonthISO(monthStartISO);
  const officerName = member?.name ?? session.profile?.full_name ?? "";
  const supabase = await createServerSupabase();

  // Walk-in leads (source = walk_in).
  const { data: walkinLeadsRaw } = await supabase
    .from("leads")
    .select("id, created_at, re_enquiry_count, owner_id")
    .eq("source", "walk_in")
    .limit(1000);
  const walkinLeads = ((walkinLeadsRaw ?? []) as {
    id: string;
    created_at: string;
    re_enquiry_count: number;
    owner_id: string | null;
  }[]).filter((l) => !memberScoped || l.owner_id === member.id);
  const leadById = new Map(walkinLeads.map((l) => [l.id, l]));
  const leadIds = walkinLeads.map((l) => l.id);

  // Today's walk-in visits. Officers see visits assigned to them (or
  // unassigned); Super Admin / Coordinator see the whole team.
  let todays: WalkinVisit[] = [];
  if (leadIds.length > 0) {
    const { data: visitsRaw } = await supabase
      .from("visits")
      .select("id, lead_id, scheduled_for, status, assigned_officer_id")
      .in("lead_id", leadIds)
      .limit(1000);
    todays = ((visitsRaw ?? []) as WalkinVisit[]).filter(
      (v) =>
        localISO(v.scheduled_for) === todayISO &&
        (memberScoped
          ? v.assigned_officer_id === null || v.assigned_officer_id === member.id
          : teamScope ||
            v.assigned_officer_id === null ||
            v.assigned_officer_id === session.authId)
    );
  }

  // Seat bookings, for the derived Waiting / Booked status.
  const { data: bookingRows } = await supabase
    .from("seat_bookings")
    .select("lead_id")
    .limit(1000);
  const bookedLeadIds = new Set((bookingRows ?? []).map((b) => b.lead_id));

  const derivedWaiting = (v: WalkinVisit): boolean => {
    if (v.status === "visited" || v.status === "admitted") return false;
    if (v.status === "no_show" || v.status === "rescheduled") return false;
    return !bookedLeadIds.has(v.lead_id); // open visit, no booking = Waiting
  };

  const fresh = todays.filter((v) => {
    const lead = leadById.get(v.lead_id);
    return !!lead && localISO(lead.created_at) === todayISO && (lead.re_enquiry_count ?? 0) === 0;
  }).length;
  const returning = todays.filter(
    (v) => (leadById.get(v.lead_id)?.re_enquiry_count ?? 0) > 0
  ).length;
  const waiting = todays.filter(derivedWaiting).length;
  const assigned = todays.filter((v) => !!v.assigned_officer_id).length;
  const completed = todays.filter(
    (v) => v.status === "visited" || v.status === "admitted"
  ).length;

  // Walk-in admissions this month (same source rule as Admitted Students).
  const { data: admissionsRaw } = await supabase
    .from("admissions")
    .select("*")
    .gte("admitted_on", monthStartISO)
    .lt("admitted_on", monthEndISO)
    .limit(1000);
  let admissions = (admissionsRaw ?? []) as {
    id: string;
    lead_id: string | null;
    admitted_on: string;
    followup_by: string;
    source?: string | null;
  }[];
  if (memberScoped || !teamScope) admissions = admissions.filter((a) => a.followup_by === officerName);
  const admLeadIds = [...new Set(admissions.map((a) => a.lead_id).filter((x): x is string => !!x))];
  const admLeadSource = new Map<string, string>();
  if (admLeadIds.length > 0) {
    const { data: admLeadsRaw } = await supabase
      .from("leads")
      .select("id, source")
      .in("id", admLeadIds)
      .limit(1000);
    for (const l of (admLeadsRaw ?? []) as { id: string; source: string }[]) {
      admLeadSource.set(l.id, l.source);
    }
  }
  const walkinAdmissions = admissions.filter((a) => {
    if (a.source) return a.source === "walk_in";
    return a.lead_id ? admLeadSource.get(a.lead_id) === "walk_in" : false;
  });
  const walkinAdmissionsToday = walkinAdmissions.filter(
    (a) => a.admitted_on === todayISO
  ).length;

  return (
    <Card>
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <p className="text-xs font-bold tracking-widest text-blue-600">WALK-IN</p>
          <h2 className="text-lg font-bold leading-tight mt-0.5">Walk-in Today</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Students who walked in today, and walk-in admissions this month.
          </p>
        </div>
        <Link
          href="/duty"
          className="shrink-0 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700"
        >
          Manage Duty
        </Link>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          label="My Walk-ins Today"
          value={String(todays.length)}
          sub={`${fresh} Fresh · ${returning} Returning`}
          tone="purple"
        />
        <StatCard
          label="Waiting / Assigned"
          value={`${waiting} / ${assigned}`}
          sub="Waiting for the officer · Assigned to an officer"
          tone="amber"
        />
        <StatCard
          label="Completed Today"
          value={String(completed)}
          sub="Visited or admitted today"
          tone="blue"
        />
        <StatCard
          label="Walk-in Admissions (This Month)"
          value={String(walkinAdmissions.length)}
          sub={`${walkinAdmissionsToday} today`}
          tone="green"
        />
      </div>

      <p className="text-xs text-slate-500 mt-3">
        Fresh = walk-in lead created today with no re-enquiry; Returning = the
        lead has re-enquired before. Not shown: cycle quota (no cycle or quota
        data exists in the app) and an On/Off Duty label (the shifts table
        holds duty rosters only — there is no clock-in or live duty-status
        data).
      </p>
    </Card>
  );
}
