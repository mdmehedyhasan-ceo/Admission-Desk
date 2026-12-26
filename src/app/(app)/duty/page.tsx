import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite, canSeeAllLeads } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, StatCard, inputCls, labelCls } from "@/components/ui";
import { fmtDate, fmtTime12, todayDhaka, addDays, btnBlue, btnGhostSmall } from "../support-desk/en-format";
import { SHIFT_TYPES } from "@/lib/constants";
import { createDuty } from "./actions";
import type { Shift } from "@/lib/types";

export const dynamic = "force-dynamic";

type RangeKey = "today" | "tomorrow" | "next7" | "month";
const RANGES: { value: RangeKey; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "tomorrow", label: "Tomorrow" },
  { value: "next7", label: "Next 7 Days" },
  { value: "month", label: "This Month" },
];

function rangeDates(range: RangeKey): { from: string; to: string } {
  const today = todayDhaka();
  if (range === "tomorrow") return { from: addDays(today, 1), to: addDays(today, 1) };
  if (range === "next7") return { from: today, to: addDays(today, 6) };
  if (range === "month") return { from: today.slice(0, 8) + "01", to: today };
  return { from: today, to: today };
}

export default async function DutyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const range = (params.range ?? "today") as RangeKey;
  const showSummary = params.summary === "1";
  const viewId = params.view ?? "";
  const supabase = await createServerSupabase();
  const isAdmin = canSeeAllLeads(session);
  const writable = canWrite(session);
  const myName = session.profile?.full_name ?? "";
  const today = todayDhaka();

  const { from, to } = rangeDates(RANGES.some((r) => r.value === range) ? range : "today");
  // "This Month": from the 1st to the last day of the current month.
  const monthEnd =
    range === "month"
      ? (() => {
          const [y, m] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
          return `${today.slice(0, 8)}${new Date(y, m, 0).getDate()}`;
        })()
      : to;
  const end = range === "month" ? monthEnd : to;

  const { data: shiftsRaw } = await supabase
    .from("shifts")
    .select("*")
    .gte("shift_date", from)
    .lte("shift_date", end)
    .order("shift_date")
    .order("user_name")
    .limit(200);
  const allShifts = (shiftsRaw ?? []) as Shift[];
  // Officers see only their own duty rows; Super Admin / Coordinator see all.
  const shifts = isAdmin ? allShifts : allShifts.filter((s) => s.user_name === myName);
  const viewed = viewId ? shifts.find((s) => s.id === viewId) : undefined;

  const byOfficer: Record<string, number> = {};
  shifts.forEach((s) => {
    byOfficer[s.user_name] = (byOfficer[s.user_name] ?? 0) + 1;
  });

  const baseQs = `range=${range}${showSummary ? "&summary=1" : ""}`;

  return (
    <div className="space-y-4">
      <PageTitle
        title="Officer Duty"
        subtitle="Officers on duty for admission support and walk-in visits."
        action={
          <span className="flex gap-2">
            <Link href={`/duty?${baseQs}${showSummary ? "" : "&summary=1"}`} className={btnGhostSmall}>
              Duty Summary
            </Link>
            {writable && isAdmin && (
              <details className="relative">
                <summary className={`${btnBlue} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
                  Add Duty
                </summary>
                <div className="absolute right-0 z-10 mt-2 w-[min(92vw,420px)] bg-white rounded-2xl shadow-card border border-slate-200 p-4">
                  <h2 className="font-bold mb-3">Add Duty</h2>
                  <form action={createDuty} className="space-y-3">
                    <div>
                      <label className={labelCls} htmlFor="officer">Officer *</label>
                      <input id="officer" name="officer" required className={inputCls} placeholder="Officer name" />
                    </div>
                    <div>
                      <label className={labelCls} htmlFor="duty_date">Duty Date *</label>
                      <input id="duty_date" name="duty_date" type="date" required defaultValue={today} className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls} htmlFor="shift_type">Shift Type</label>
                      <select id="shift_type" name="shift_type" className={inputCls}>
                        {SHIFT_TYPES.map((t) => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className={labelCls} htmlFor="start_time">Start Time</label>
                        <input id="start_time" name="start_time" type="time" className={inputCls} />
                      </div>
                      <div>
                        <label className={labelCls} htmlFor="end_time">End Time</label>
                        <input id="end_time" name="end_time" type="time" className={inputCls} />
                      </div>
                    </div>
                    <p className="text-xs text-slate-500">
                      Duty is stored in the HR shift roster. The roster has no campus column, so campus cannot be saved with a duty yet.
                    </p>
                    <button type="submit" className={btnBlue}>Add Duty</button>
                  </form>
                </div>
              </details>
            )}
          </span>
        }
      />

      <Card>
        <div className="flex flex-wrap gap-2">
          {RANGES.map((r) => (
            <Link
              key={r.value}
              href={`/duty?range=${r.value}${showSummary ? "&summary=1" : ""}`}
              className={`text-sm font-semibold rounded-full px-3 py-1.5 ${range === r.value ? "bg-blue-600 text-white" : "bg-slate-100"}`}
            >
              {r.label}
            </Link>
          ))}
        </div>
        <p className="text-xs text-slate-500 mt-2">
          {fmtDate(from)} → {fmtDate(end)}
          {!isAdmin && " • Showing only your own duty rows."}
        </p>
      </Card>

      {showSummary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <StatCard label="Duties in period" value={String(shifts.length)} tone="blue" />
          <StatCard label="Officers on duty" value={String(Object.keys(byOfficer).length)} tone="green" />
          <StatCard label="Today" value={String(shifts.filter((s) => s.shift_date === today).length)} tone="purple" />
          <StatCard label="Upcoming" value={String(shifts.filter((s) => s.shift_date >= today).length)} tone="amber" />
        </div>
      )}

      {showSummary && Object.keys(byOfficer).length > 0 && (
        <Card>
          <h2 className="font-bold mb-2">Duties by officer</h2>
          <ul className="divide-y text-sm">
            {Object.entries(byOfficer)
              .sort((a, b) => b[1] - a[1])
              .map(([name, n]) => (
                <li key={name} className="py-2 flex justify-between">
                  <span>{name}</span>
                  <span className="font-bold">{n} {n === 1 ? "duty" : "duties"}</span>
                </li>
              ))}
          </ul>
        </Card>
      )}

      {viewed && (
        <Card>
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-bold text-lg">{viewed.user_name}</h2>
              <p className="text-sm text-slate-600 mt-1">
                {viewed.shift_type} • {fmtDate(viewed.shift_date)} • {fmtTime12(viewed.start_time)} – {fmtTime12(viewed.end_time)}
              </p>
            </div>
            <Link href={`/duty?${baseQs}`} className={btnGhostSmall}>Close</Link>
          </div>
        </Card>
      )}

      <Card>
        {shifts.length === 0 ? (
          <EmptyState text="No duty roster has been set up yet." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-500 border-b">
                  <th className="py-2 pr-2 font-semibold">Officer</th>
                  <th className="py-2 pr-2 font-semibold">Campus</th>
                  <th className="py-2 pr-2 font-semibold">Duty Date</th>
                  <th className="py-2 pr-2 font-semibold">Start Time</th>
                  <th className="py-2 pr-2 font-semibold">End Time</th>
                  <th className="py-2 pr-2 font-semibold">Status</th>
                  <th className="py-2 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody>
                {shifts.map((s) => {
                  const active = s.shift_date >= today;
                  return (
                    <tr key={s.id} className="border-b last:border-0">
                      <td className="py-2.5 pr-2 font-semibold">
                        {s.user_name}
                        <span className="block text-xs text-slate-500 font-normal">{s.shift_type}</span>
                      </td>
                      <td className="py-2.5 pr-2 text-slate-500">—</td>
                      <td className="py-2.5 pr-2 whitespace-nowrap">{fmtDate(s.shift_date)}</td>
                      <td className="py-2.5 pr-2">{fmtTime12(s.start_time)}</td>
                      <td className="py-2.5 pr-2">{fmtTime12(s.end_time)}</td>
                      <td className="py-2.5 pr-2">
                        <Badge tone={active ? "green" : "slate"}>{active ? "Active" : "Completed"}</Badge>
                      </td>
                      <td className="py-2.5">
                        <Link href={`/duty?${baseQs}&view=${s.id}`} className={btnGhostSmall}>View</Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <p className="text-xs text-slate-500">
        Note: there is no separate duty/roster table. Duty is read from the HR shift roster (shifts table), which has no campus
        column — campus shows as &ldquo;—&rdquo; — and no status column, so status is derived from the date (today or later = Active,
        past = Completed). A dedicated duty roster table with a campus field does not exist yet.
      </p>
    </div>
  );
}
