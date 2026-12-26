import Link from "next/link";
import { Card } from "@/components/ui";
import { MONTHLY_ADMISSION_TARGET as TEAM_MONTHLY_ADMISSION_TARGET } from "@/lib/constants";
import type { DeskProps } from "./desk-data";
import { deskHref } from "./deskShared";
import {
  deskCardCounts,
  fetchDeskData,
  formatDateDMY,
  formatTalkTime,
  formatTaka,
  formatWeekdayDate,
  MONTHLY_ADMISSION_TARGET,
  spStr,
} from "./desk-data";

/* ------------------------------------------------------------------ */
/* §2 + §3 — "Your work for today" cards, Handovers card, TODAY STATS. */
/*                                                                     */
/* Card counts reuse the My Calls chip rules exactly (see desk-data.ts */
/* deskCardCounts — same predicates as my-calls/page.tsx), so the desk */
/* and My Calls agree. Each card links to its My Calls chip list.      */
/*                                                                     */
/* Filtered view (dview=filtered): the desk page's own searchParams    */
/* carry no My Calls filter context, so a filter can only be applied   */
/* when the page URL itself carries source / program / level / stage   */
/* params — those are honoured here and carried into the card links.   */
/* With no such params the filtered view shows the same unfiltered     */
/* today counts and says so plainly, with a link to filter in My       */
/* Calls. It never pretends to be filtered when it is not.             */
/*                                                                     */
/* TODAY STATS definitions (live from leads / lead_notes / visits /    */
/* seat_bookings / admissions / handovers):                            */
/*   Total Contact Attempts — contact logs today (isContactLogRow).    */
/*   Follow-up Attempts — today's contact logs minus first contacts.   */
/*   Leads Assigned — leads created today (no assigned_at column).     */
/*   Stage Changed — active leads whose row was updated today; no      */
/*     stage-change history table exists, so this is an approximation.  */
/*   Calls today — kind = "call" notes today; "N connected" = outcome  */
/*     "Connected (talked)".                                           */
/*   Visited campus today — visits scheduled today with status visited */
/*     or admitted.                                                     */
/*   Total Visitors — visits scheduled today (any status) + fresh      */
/*     walk-in leads created today with no visit today. Split shown    */
/*     for officers only; counselors see the total without the         */
/*     walk-in split (counselor desk has no walk-in sections, deep     */
/*     dive §3.1).                                                      */
/*   Admissions needed today — no daily target is stored, so the card  */
/*     shows admissions today + the period figure (admitted this month */
/*     of the 40 monthly target from My Performance) and says plainly  */
/*     that no daily target is set. No target is invented.             */
/*   First Contact — today's logs that are the lead's earliest log.    */
/*   Seat Booking — seat bookings created today.                       */
/*   Leads Touched — distinct leads with a contact log today.          */
/*   Admitted today — admissions rows dated today (followup_by = own  */
/*     name when not team scope); "From walk-in" via the admission's   */
/*     source, falling back to the lead's source; "earned" is the      */
/*     ৳500-per-admission estimate used across the app, labelled       */
/*     "not final". Officer view only shows the walk-in line.          */
/*   Handovers today — handovers handed today; Called = status done,   */
/*     Came = linked lead has a visited/admitted visit, Admitted =     */
/*     linked lead's stage is admitted, Back = status handed_back or   */
/*     a stored / timeline return reason.                              */
/*   Talk time today — sums only "Duration: N min" in contact bodies;  */
/*     Avg per call = total minutes / calls today with a logged        */
/*     duration (durations are whole minutes, so seconds are 0).       */
/* With 0 leads every figure is honestly 0 / empty.                    */
/* ------------------------------------------------------------------ */

const CARD_ICONS: Record<string, { glyph: string; chip: string }> = {
  re_enquire: { glyph: "↩", chip: "bg-amber-500" },
  first_contact: { glyph: "+", chip: "bg-slate-400" },
  call_again: { glyph: "↻", chip: "bg-amber-500" },
  overdue: { glyph: "!", chip: "bg-amber-500" },
  today_followup: { glyph: "☎", chip: "bg-blue-600" },
  today_visit: { glyph: "▦", chip: "bg-slate-400" },
  booking_due: { glyph: "▤", chip: "bg-amber-600" },
  number_fixed: { glyph: "✓", chip: "bg-slate-400" },
  handovers: { glyph: "⇄", chip: "bg-violet-500" },
};

function StatTile({
  label,
  value,
  sub,
  sub2,
}: {
  label: string;
  value: string;
  sub?: string;
  sub2?: string;
}) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-3">
      <p className="text-lg font-bold leading-tight text-slate-900">{value}</p>
      <p className="text-xs font-semibold text-slate-600 mt-0.5">{label}</p>
      {sub && <p className="text-xs text-slate-500 mt-0.5">{sub}</p>}
      {sub2 && <p className="text-xs text-slate-500">{sub2}</p>}
    </div>
  );
}

export default async function DeskToday({ session, teamScope, sp, member }: DeskProps) {
  const data = await fetchDeskData(session, teamScope, member);
  const dview = spStr(sp, "dview") === "filtered" ? "filtered" : "today";

  // Filtered view: only the My Calls filter params the page URL itself
  // carries can be applied (source / program / level / stage).
  const fSource = spStr(sp, "source");
  const fProgram = spStr(sp, "program");
  const fLevel = spStr(sp, "level");
  const fStage = spStr(sp, "stage");
  const hasFilter = Boolean(fSource || fProgram || fLevel || fStage);
  const filteredLeads =
    dview === "filtered" && hasFilter
      ? data.activeLeads.filter(
          (l) =>
            (!fSource || l.source === fSource) &&
            (!fProgram || l.program === fProgram) &&
            (!fLevel || l.program_level === fLevel) &&
            (!fStage || l.stage === fStage)
        )
      : data.activeLeads;
  const scopedData =
    dview === "filtered" && hasFilter
      ? { ...data, activeLeads: filteredLeads }
      : data;
  // A member view drills down into that member's list in My Calls; a
  // team view with no member keeps the plain team links.
  const extraQuery = member ? `owner=${member.id}` : undefined;
  const cards = deskCardCounts(scopedData, extraQuery);
  const filterQs = new URLSearchParams();
  if (fSource) filterQs.set("source", fSource);
  if (fProgram) filterQs.set("program", fProgram);
  if (fLevel) filterQs.set("level", fLevel);
  if (fStage) filterQs.set("stage", fStage);
  const filterSuffix = filterQs.toString() ? `&${filterQs.toString()}` : "";
  const cardHref = (href: string) =>
    dview === "filtered" && hasFilter
      ? href.includes("?")
        ? `${href}${filterSuffix}`
        : `${href}?${filterQs.toString()}`
      : href;

  const admittedTodayCount = data.admittedToday.length;
  const admittedMonth = data.admittedMonth;
  // Whole-team view tracks against the stored TEAM target (64); a single
  // member (or the own view) tracks against the individual My Performance
  // target (40) — same rule as DeskProgress.
  const monthTarget =
    member || !teamScope ? MONTHLY_ADMISSION_TARGET : TEAM_MONTHLY_ADMISSION_TARGET;
  const monthProgress =
    monthTarget > 0
      ? Math.min(100, Math.round((admittedMonth / monthTarget) * 100))
      : 0;
  const callsWithDuration = data.todaysLogs.filter(
    (n) => n.kind === "call" && /Duration: \d+ min/.test(n.body)
  ).length;
  const avgTalkMinutes =
    callsWithDuration > 0
      ? Math.round(data.talkMinutesToday / callsWithDuration)
      : 0;

  // Under a TL Desk member selection the cards show that member's work,
  // so the heading names them; otherwise it is the viewer's own work.
  const todayHeading = member
    ? `${member.name}'s work for today`
    : "Your work for today";

  return (
    <div className="space-y-4">
      <Card className="bg-indigo-50/60 border-indigo-100">
        {/* View toggle — link-based tabs via ?dview=today|filtered */}
        <div className="inline-flex gap-1 bg-slate-900 rounded-full p-1">
          <Link
            href={deskHref(sp, { dview: "today" })}
            className={`px-4 py-1.5 rounded-full text-sm font-semibold ${
              dview === "today"
                ? "bg-blue-600 text-white"
                : "text-slate-300 hover:text-white"
            }`}
          >
            {todayHeading}
          </Link>
          <Link
            href={deskHref(sp, { dview: "filtered" })}
            className={`px-4 py-1.5 rounded-full text-sm font-semibold ${
              dview === "filtered"
                ? "bg-blue-600 text-white"
                : "text-slate-300 hover:text-white"
            }`}
          >
            Filtered view
          </Link>
        </div>

        <p className="text-xs font-bold uppercase tracking-wider text-blue-600 mt-4">
          Today · {formatWeekdayDate(data.bounds.todayStart)}
        </p>
        <h2 className="text-lg font-bold text-slate-900 mt-1">
          {dview === "filtered" ? "Filtered view" : todayHeading}
        </h2>
        <p className="text-sm text-slate-600 mt-0.5 max-w-2xl">
          Start your day here. Today&apos;s follow-ups and visits, plus
          anything you missed. Finish these first; each card opens its list
          in My Calls.
        </p>
        {dview === "filtered" && !hasFilter && (
          <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3">
            No filter is applied to this view — the counts below are your
            unfiltered today counts. To filter, use the filters in{" "}
            <Link href="/my-calls" className="font-semibold underline">
              My Calls
            </Link>
            .
          </p>
        )}
        {dview === "filtered" && hasFilter && (
          <p className="text-xs text-slate-600 bg-white border border-slate-200 rounded-lg px-3 py-2 mt-3">
            Filtered by{" "}
            {[
              fSource ? `source: ${fSource}` : "",
              fProgram ? `program: ${fProgram}` : "",
              fLevel ? `level: ${fLevel}` : "",
              fStage ? `stage: ${fStage}` : "",
            ]
              .filter(Boolean)
              .join(" · ")}
            . Card counts below are scoped to that filter.
          </p>
        )}

        {/* 8 today cards + Handovers */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
          {cards.map((c) => {
            const icon = CARD_ICONS[c.key] ?? { glyph: "•", chip: "bg-slate-400" };
            return (
              <Link
                key={c.key}
                href={cardHref(c.href)}
                className="bg-white rounded-xl border border-slate-200 hover:border-blue-300 hover:shadow-sm p-4 block"
              >
                <span
                  className={`inline-flex w-9 h-9 rounded-lg ${icon.chip} text-white items-center justify-center text-lg font-bold`}
                >
                  {icon.glyph}
                </span>
                <p
                  className={`text-2xl font-bold leading-tight mt-2 ${
                    c.count > 0 ? "text-amber-700" : "text-slate-900"
                  }`}
                >
                  {c.count}
                </p>
                <p className="text-sm font-bold text-slate-900">{c.label}</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {c.count === 0 && c.allClearWhenZero ? (
                    <span className="text-green-600 font-semibold">✓ All clear</span>
                  ) : (
                    c.sub
                  )}
                </p>
              </Link>
            );
          })}
          <Link
            href={
              member
                ? `/handovers?tab=today&owner=${member.id}`
                : "/handovers?tab=today"
            }
            className="bg-white rounded-xl border border-slate-200 hover:border-blue-300 hover:shadow-sm p-4 block"
          >
            <span className="inline-flex w-9 h-9 rounded-lg bg-violet-500 text-white items-center justify-center text-lg font-bold">
              ⇄
            </span>
            <p
              className={`text-2xl font-bold leading-tight mt-2 ${
                data.handoversToCall > 0 ? "text-amber-700" : "text-slate-900"
              }`}
            >
              {data.handoversToCall}
            </p>
            <p className="text-sm font-bold text-slate-900">Handovers</p>
            <p className="text-xs text-slate-500 mt-0.5">
              Call or update these today
            </p>
          </Link>
        </div>

        {/* TODAY STATS */}
        <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mt-6 mb-2">
          Today Stats · {formatDateDMY(data.bounds.todayStr)}
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <StatTile label="Total Contact Attempts" value={String(data.todaysLogs.length)} />
          <StatTile label="Follow-up Attempts" value={String(data.followupAttemptsToday)} />
          <StatTile label="Leads Assigned" value={String(data.leadsAssignedToday)} sub="Created today" />
          <StatTile label="Stage Changed" value={String(data.stageChangedToday)} sub="Leads updated today *" />
          <StatTile
            label="Calls today"
            value={String(data.callsToday)}
            sub={`${data.connectedToday} connected`}
          />
          <StatTile label="Visited campus today" value={String(data.visitedCampusToday)} />
          <StatTile
            label="Total Visitors"
            value={String(data.totalVisitorsToday)}
            sub={
              data.isCounselor
                ? undefined
                : `Walk-in (fresh): ${data.walkInFreshToday}`
            }
            sub2={
              data.isCounselor
                ? undefined
                : `Scheduled visit: ${data.scheduledVisitsToday}`
            }
          />
          <div className="bg-white rounded-xl border border-slate-200 p-3">
            <p className="text-lg font-bold leading-tight text-slate-900">
              {admittedTodayCount}
            </p>
            <p className="text-xs font-semibold text-slate-600 mt-0.5">
              Admissions needed today
            </p>
            <div className="h-1.5 bg-slate-200 rounded-full mt-2 overflow-hidden">
              <div
                className="h-full bg-amber-500 rounded-full"
                style={{ width: `${monthProgress}%` }}
              />
            </div>
            <p className="text-xs text-slate-500 mt-1.5">
              No daily target set
            </p>
            <p className="text-xs text-slate-500">
              {admittedMonth} of {monthTarget} this period
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mt-3">
          <StatTile label="First Contact" value={String(data.firstContactToday)} />
          <StatTile label="Seat Booking" value={String(data.seatBookingsToday)} sub="Booked today" />
          <StatTile label="Leads Touched" value={String(data.leadsTouchedToday)} />
          <StatTile
            label="Admitted today"
            value={String(admittedTodayCount)}
            sub={
              data.isCounselor
                ? `${formatTaka(data.earnedToday)} earned, not final`
                : `From walk-in: ${data.admittedTodayWalkIn}`
            }
            sub2={
              data.isCounselor
                ? undefined
                : `${formatTaka(data.earnedToday)} earned, not final`
            }
          />
          <StatTile
            label="Handovers today"
            value={String(data.handoversToday.length)}
            sub={`Called ${data.handoversTodayCalled} · Came ${data.handoversTodayCame}`}
            sub2={`Admitted ${data.handoversTodayAdmitted} · Back ${data.handoversTodayBack}`}
          />
          <StatTile
            label="Talk time today"
            value={formatTalkTime(data.talkMinutesToday)}
            sub={
              callsWithDuration > 0
                ? `Avg ${formatTalkTime(avgTalkMinutes)} a call`
                : "No timed calls today"
            }
          />
        </div>
        <p className="text-xs text-slate-500 mt-3">
          * Stage Changed counts leads whose row was updated today — no
          separate stage-change log exists yet. Talk time sums only durations
          logged as “Duration: N min” on contact records; calls logged
          without a duration are not counted. “Earned” is the ৳500-per-
          admission estimate used across the app, not a payout. Leads
          Assigned counts leads created today.
        </p>
      </Card>
    </div>
  );
}
