import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { Card } from "@/components/ui";
import type { DeskProps } from "./desk-data";
import {
  fetchDeskData,
  formatDateDMY,
  formatTime12,
  formatWeekdayDate,
} from "./desk-data";

/* ------------------------------------------------------------------ */
/* §4 — "Your duty and what comes next" (Today + Tomorrow).            */
/*                                                                     */
/* Duty data — what exists in this app and what does not:              */
/* - shifts table (live schema.sql): shift_date, shift_type,           */
/*   start_time, end_time, user_name / user_id. Shift name + hours     */
/*   come from here. It has no campus column.                          */
/* - attendance table (live): att_date, status, hours_clocked,         */
/*   late_minutes. Late minutes come from here when recorded.          */
/* - timelogs table (live): start_at / end_at per user. First work /   */
/*   Last work come from here (earliest start, latest end today).      */
/* - biometric_logs (proposal migration                                */
/*   20261226-fullaccess-hr-biometric.sql — NOT run): clock-in /       */
/*   clock-out punches. The query is attempted and an error is treated */
/*   as "table not set up yet", never as a crash. No device sync       */
/*   exists even after that migration — punches are manual entries.    */
/* - There is no live clock-in/out time anywhere else: the ShellNav    */
/*   clock-in button is client-side state only. So In / Out show "—"  */
/*   with an honest note whenever no biometric punch exists, and       */
/*   "At office" falls back to attendance.hours_clocked, then to the   */
/*   timelog span. NOTHING is invented: no shift times are assumed     */
/*   (no 10:00–18:30 default), and late minutes are only shown when    */
/*   recorded in attendance or computable from a real punch vs the     */
/*   rostered shift start.                                             */
/* Tomorrow is computed live: visits booked (upcoming/due visits       */
/* tomorrow on scoped leads), follow-ups due tomorrow (scoped active   */
/* leads with next_followup_at tomorrow), hot leads waiting (active    */
/* scoped leads with temperature hot or stage hot_call).               */
/* ------------------------------------------------------------------ */

function fmtShiftTime(value: string | null | undefined): string {
  if (!value) return "—";
  // start_time / end_time are "HH:MM:SS" Dhaka wall-clock times.
  const d = new Date(`2000-01-01T${value}+06:00`);
  if (Number.isNaN(d.getTime())) return value;
  return formatTime12(d);
}

function fmtMinutes(totalMinutes: number): string {
  if (totalMinutes <= 0) return "0m";
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}

export default async function DeskDutyTomorrow({
  session,
  teamScope,
  sp: _sp,
  member,
}: DeskProps) {
  const data = await fetchDeskData(session, teamScope, member);
  const supabase = await createServerSupabase();
  const { tomorrowStart } = data.bounds;
  const todayStr = data.bounds.todayStr;
  const tomorrowStr = data.bounds.tomorrowStr;
  // "My" duty is the member's duty under a member selection, the
  // viewer's own duty otherwise.
  const dutyAuthId = member?.id ?? session.authId;
  const myName = member?.name ?? session.profile?.full_name ?? "";
  const ownerQs = member ? `&owner=${member.id}` : "";

  // Today's rostered shift (own rows only — this is "My" desk).
  const [{ data: shiftsById }, { data: shiftsByName }] = await Promise.all([
    supabase
      .from("shifts")
      .select("id, shift_type, start_time, end_time")
      .eq("user_id", dutyAuthId)
      .eq("shift_date", todayStr)
      .limit(5),
    supabase
      .from("shifts")
      .select("id, shift_type, start_time, end_time")
      .eq("user_name", myName)
      .eq("shift_date", todayStr)
      .limit(5),
  ]);
  const shiftById = new Map<string, { id: string; shift_type: string; start_time: string | null; end_time: string | null }>();
  for (const s of [...((shiftsById ?? []) as { id: string; shift_type: string; start_time: string | null; end_time: string | null }[]), ...((shiftsByName ?? []) as { id: string; shift_type: string; start_time: string | null; end_time: string | null }[])])
    shiftById.set(s.id, s);
  const shift = [...shiftById.values()][0] ?? null;

  // Today's attendance row (late minutes / hours clocked).
  const [{ data: attById }, { data: attByName }] = await Promise.all([
    supabase
      .from("attendance")
      .select("status, hours_clocked, late_minutes")
      .eq("user_id", dutyAuthId)
      .eq("att_date", todayStr)
      .limit(1),
    supabase
      .from("attendance")
      .select("status, hours_clocked, late_minutes")
      .eq("user_name", myName)
      .eq("att_date", todayStr)
      .limit(1),
  ]);
  const attendance = ((attById ?? [])[0] ?? (attByName ?? [])[0] ?? null) as {
    status: string;
    hours_clocked: number | null;
    late_minutes: number;
  } | null;

  // Today's timelogs — first work / last work.
  const { data: logsRaw } = await supabase
    .from("timelogs")
    .select("start_at, end_at")
    .eq("user_id", dutyAuthId)
    .gte("start_at", `${todayStr}T00:00:00+06:00`)
    .lt("start_at", `${data.bounds.tomorrowStr}T00:00:00+06:00`)
    .order("start_at")
    .limit(100);
  const logs = (logsRaw ?? []) as { start_at: string; end_at: string | null }[];
  const firstWork = logs[0]?.start_at ?? null;
  const lastWork =
    logs.length > 0
      ? [...logs].map((l) => l.end_at ?? l.start_at).sort().at(-1) ?? null
      : null;

  // Biometric punches — proposal-only table; a query error means the
  // table is not set up yet (never a crash, never invented times).
  let clockIn: string | null = null;
  let clockOut: string | null = null;
  let biometricMissing = false;
  const { data: punchesRaw, error: punchesError } = await supabase
    .from("biometric_logs")
    .select("status, punched_at")
    .ilike("employee_name", myName)
    .gte("punched_at", `${todayStr}T00:00:00+06:00`)
    .lt("punched_at", `${data.bounds.tomorrowStr}T00:00:00+06:00`)
    .order("punched_at")
    .limit(100);
  if (punchesError) {
    biometricMissing = true;
  } else {
    const punches = (punchesRaw ?? []) as { status: string; punched_at: string }[];
    clockIn =
      punches.filter((p) => p.status === "clock-in").map((p) => p.punched_at)[0] ??
      null;
    clockOut =
      punches
        .filter((p) => p.status === "clock-out")
        .map((p) => p.punched_at)
        .at(-1) ?? null;
  }

  // Derived duty figures — only from real rows above.
  const shiftStart = shift?.start_time
    ? new Date(`2000-01-01T${shift.start_time}+06:00`)
    : null;
  const lateMinutes =
    attendance && attendance.late_minutes > 0
      ? attendance.late_minutes
      : clockIn && shiftStart
        ? Math.max(
            0,
            Math.round(
              (new Date(clockIn).getTime() -
                new Date(
                  `${todayStr}T${shift.start_time ?? "00:00:00"}+06:00`
                ).getTime()) /
                60000
            )
          )
        : 0;
  const atOfficeMinutes =
    clockIn && clockOut
      ? Math.round(
          (new Date(clockOut).getTime() - new Date(clockIn).getTime()) / 60000
        )
      : clockIn
        ? Math.round((Date.now() - new Date(clockIn).getTime()) / 60000)
        : attendance?.hours_clocked != null
          ? Math.round(Number(attendance.hours_clocked) * 60)
          : firstWork && lastWork
            ? Math.round(
                (new Date(lastWork).getTime() - new Date(firstWork).getTime()) /
                  60000
              )
            : null;
  const minutesAfterIn =
    clockIn && firstWork
      ? Math.round(
          (new Date(firstWork).getTime() - new Date(clockIn).getTime()) / 60000
        )
      : null;
  const hasDutyData = Boolean(
    shift || attendance || logs.length > 0 || clockIn || clockOut
  );

  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-wider text-blue-600">
        Today and Tomorrow
      </p>
      <h2 className="text-lg font-bold text-slate-900 mt-1 mb-3">
        {member ? `${myName}'s duty and what comes next` : "Your duty and what comes next"}
      </h2>
      <div className="grid lg:grid-cols-2 gap-4">
        {/* Today's duty */}
        <Card>
          <h3 className="font-bold text-slate-900">
            Today&apos;s duty
            {shift && (
              <span className="font-semibold text-slate-500">
                {" "}
                · {shift.shift_type}
                {shift.start_time && shift.end_time
                  ? ` | ${fmtShiftTime(shift.start_time)} – ${fmtShiftTime(shift.end_time)}`
                  : ""}
              </span>
            )}
          </h3>
          {!hasDutyData && (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3">
              Duty data not set up yet — no shift rostered for today and no
              clock-in recorded. Ask the Coordinator to roster your shift
              (Duty page) and to set up biometric clock-in.
            </p>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mt-3">
            <div className="bg-slate-50 rounded-xl border border-slate-200 p-3">
              <p className="text-xs font-semibold text-slate-500">In</p>
              <p className="text-base font-bold text-slate-900 mt-0.5">
                {clockIn ? formatTime12(clockIn) : "—"}
              </p>
              {lateMinutes > 0 ? (
                <p className="text-xs text-amber-700 font-semibold">
                  {lateMinutes} min late
                </p>
              ) : clockIn ? (
                <p className="text-xs text-green-600 font-semibold">On time</p>
              ) : biometricMissing ? (
                <p className="text-xs text-slate-500">No clock-in data yet</p>
              ) : (
                <p className="text-xs text-slate-500">Not clocked in yet</p>
              )}
            </div>
            <div className="bg-slate-50 rounded-xl border border-slate-200 p-3">
              <p className="text-xs font-semibold text-slate-500">Out</p>
              <p className="text-base font-bold text-slate-900 mt-0.5">
                {clockOut ? formatTime12(clockOut) : "—"}
              </p>
              <p className="text-xs text-slate-500">
                {clockOut
                  ? "Clocked out"
                  : clockIn
                    ? "Still in office"
                    : biometricMissing
                      ? "No clock-out data yet"
                      : "Not clocked out yet"}
              </p>
            </div>
            <div className="bg-slate-50 rounded-xl border border-slate-200 p-3">
              <p className="text-xs font-semibold text-slate-500">At office</p>
              <p className="text-base font-bold text-slate-900 mt-0.5">
                {atOfficeMinutes != null ? fmtMinutes(atOfficeMinutes) : "—"}
              </p>
              <p className="text-xs text-slate-500">
                {clockIn && !clockOut
                  ? "So far today"
                  : attendance?.hours_clocked != null && !clockIn
                    ? "From attendance record"
                    : firstWork && lastWork && !clockIn
                      ? "From time logs"
                      : "—"}
              </p>
            </div>
            <div className="bg-slate-50 rounded-xl border border-slate-200 p-3">
              <p className="text-xs font-semibold text-slate-500">First work</p>
              <p className="text-base font-bold text-slate-900 mt-0.5">
                {firstWork ? formatTime12(firstWork) : "—"}
              </p>
              <p className="text-xs text-slate-500">
                {minutesAfterIn != null
                  ? minutesAfterIn >= 0
                    ? `${minutesAfterIn} min after In`
                    : `${-minutesAfterIn} min before In`
                  : "From time logs"}
              </p>
            </div>
            <div className="bg-slate-50 rounded-xl border border-slate-200 p-3">
              <p className="text-xs font-semibold text-slate-500">Last work</p>
              <p className="text-base font-bold text-slate-900 mt-0.5">
                {lastWork ? formatTime12(lastWork) : "—"}
              </p>
              <p className="text-xs text-slate-500">From time logs</p>
            </div>
          </div>
          {biometricMissing && (
            <p className="text-xs text-slate-500 mt-3">
              Clock-in / clock-out come from biometric punches, which are not
              set up yet (migration 20261226-fullaccess-hr-biometric.sql not
              run). Shift, late minutes, first/last work above come from the
              roster, attendance and time logs instead.
            </p>
          )}
          <Link
            href="/duty?range=today"
            className="text-sm text-blue-600 font-semibold inline-block mt-3"
          >
            Officer Duty →
          </Link>
        </Card>

        {/* Tomorrow */}
        <Card>
          <h3 className="font-bold text-slate-900">
            Tomorrow · {formatWeekdayDate(tomorrowStart)}
          </h3>
          <div className="grid grid-cols-3 gap-3 mt-3">
            <Link
              href="/visits"
              className="bg-slate-50 rounded-xl border border-slate-200 hover:border-blue-300 p-3 block"
            >
              <p className="text-2xl font-bold text-slate-900">
                {data.tomorrowVisits}
              </p>
              <p className="text-xs font-semibold text-slate-600 mt-0.5">
                Visits booked
              </p>
            </Link>
            <Link
              href={`/my-calls?chip=upcoming_followup${ownerQs}`}
              className="bg-slate-50 rounded-xl border border-slate-200 hover:border-blue-300 p-3 block"
            >
              <p className="text-2xl font-bold text-slate-900">
                {data.tomorrowFollowups}
              </p>
              <p className="text-xs font-semibold text-slate-600 mt-0.5">
                Follow-ups due
              </p>
            </Link>
            <Link
              href={`/my-calls?chip=hot${ownerQs}`}
              className="bg-slate-50 rounded-xl border border-slate-200 hover:border-blue-300 p-3 block"
            >
              <p className="text-2xl font-bold text-slate-900">
                {data.hotLeads}
              </p>
              <p className="text-xs font-semibold text-slate-600 mt-0.5">
                Hot leads waiting
              </p>
            </Link>
          </div>
          <p className="text-xs text-slate-500 mt-3">
            Tomorrow is {formatDateDMY(tomorrowStr)}. Visits and follow-ups
            are for tomorrow only; hot leads are the active leads in Hot Call
            stage (or marked hot) waiting right now.
          </p>
        </Card>
      </div>
    </div>
  );
}
