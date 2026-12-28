import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canSeeAllLeads } from "@/lib/auth";
import { PageTitle, Card, StatCard, EmptyState, btnGhost } from "@/components/ui";
import { programLabel, programShortCode } from "@/lib/programs";
import type { LeaderboardRow } from "@/lib/types";

export const dynamic = "force-dynamic";

/* ------------------------------------------------------------------ */
/* My Performance — DataBrandix spec section 8. English only.          */
/* Targets per spec: this month 40, last month 30. NOTE: the codebase  */
/* constant MONTHLY_ADMISSION_TARGET is 64 (team target); the spec's   */
/* My Performance card uses 40 for the individual officer, so 40 is   */
/* used here per spec.                                                 */
/* KPI points formula (defined here, per spec wording):                */
/*   points = total calls in range + admissions in range x 10.         */
/* ------------------------------------------------------------------ */

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const RANGES = [
  { value: "this-month", label: "This Month" },
  { value: "last-month", label: "Last Month" },
  { value: "last-3-months", label: "Last 3 Months" },
  { value: "this-year", label: "This Year" },
] as const;

type RangeKey = (typeof RANGES)[number]["value"];

function monthLabel(y: number, m: number): string {
  return `${MONTH_NAMES[m]} ${y}`;
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function fmtNum(n: number): string {
  return n.toLocaleString("en-US");
}

export default async function PerformancePage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const session = await requireUser();
  const supabase = await createServerSupabase();
  const params = await searchParams;
  const range: RangeKey = RANGES.some((r) => r.value === params.range)
    ? (params.range as RangeKey)
    : "this-month";

  const me = session.profile!;
  const now = new Date();
  const cy = now.getFullYear();
  const cm = now.getMonth();

  // Range window + monthly target. Target is 40 for the current month and
  // 30 for each earlier month (spec gives only those two figures).
  let start: Date;
  let end: Date;
  let target = 40;
  let chartYear = cy;
  let chartMonth = cm;
  let rangeLabel = "This Month";
  if (range === "last-month") {
    start = new Date(cy, cm - 1, 1);
    end = new Date(cy, cm, 1);
    target = 30;
    chartYear = start.getFullYear();
    chartMonth = start.getMonth();
    rangeLabel = `Last Month (${monthLabel(chartYear, chartMonth)})`;
  } else if (range === "last-3-months") {
    start = new Date(cy, cm - 2, 1);
    end = new Date(cy, cm + 1, 1);
    target = 40 + 30 + 30;
    rangeLabel = "Last 3 Months";
  } else if (range === "this-year") {
    start = new Date(cy, 0, 1);
    end = new Date(cy + 1, 0, 1);
    target = 40 + 30 * cm;
    rangeLabel = `This Year (${cy})`;
  } else {
    start = new Date(cy, cm, 1);
    end = new Date(cy, cm + 1, 1);
    rangeLabel = `This Month (${monthLabel(cy, cm)})`;
  }
  const startStr = isoDate(start);
  const endStr = isoDate(end);

  // My admissions in range. Admissions store the officer as a name
  // (followup_by), not an id — matched on the signed-in profile name.
  const { data: myAdmissions } = await supabase
    .from("admissions")
    .select("id, program, admitted_on")
    .eq("followup_by", me.full_name)
    .gte("admitted_on", startStr)
    .lt("admitted_on", endStr);
  const achieved = myAdmissions?.length ?? 0;

  // My calls in range (lead_notes, kind = call, authored by me).
  const { count: callCount } = await supabase
    .from("lead_notes")
    .select("id", { count: "exact", head: true })
    .eq("author_id", me.id)
    .eq("kind", "call")
    .gte("created_at", start.toISOString())
    .lt("created_at", end.toISOString());
  const calls = callCount ?? 0;

  // KPI points: calls + admissions x 10.
  const points = calls + achieved * 10;

  // Leaderboard for the chart month (RPC: admissions by officer name).
  const chartMonthStart = isoDate(new Date(chartYear, chartMonth, 1));
  const { data: board } = await supabase.rpc("leaderboard", {
    p_month: chartMonthStart,
  });
  const rows = (board ?? []) as LeaderboardRow[];
  const myRowIndex = rows.findIndex((r) => r.officer_id === me.id);
  const myRank = myRowIndex >= 0 ? myRowIndex + 1 : null;
  const totalAdmissions = rows.reduce((s, r) => s + Number(r.admissions ?? 0), 0);
  const teamAverage =
    rows.length > 0 ? totalAdmissions / rows.length : 0;

  const progress = target > 0 ? Math.round((achieved / target) * 100) : 0;
  const left = Math.max(0, target - achieved);

  // Daily admissions in the chart month (my own).
  const daysInMonth = new Date(chartYear, chartMonth + 1, 0).getDate();
  const daily = new Array<number>(daysInMonth).fill(0);
  (myAdmissions ?? []).forEach((a) => {
    const d = new Date(`${a.admitted_on}T00:00:00`);
    if (d.getFullYear() === chartYear && d.getMonth() === chartMonth) {
      daily[d.getDate() - 1] += 1;
    }
  });
  const maxDaily = Math.max(1, ...daily);

  // Admissions by program in range.
  const byProgram = new Map<string, number>();
  (myAdmissions ?? []).forEach((a) => {
    const p = programShortCode(a.program || "Not specified");
    byProgram.set(p, (byProgram.get(p) ?? 0) + 1);
  });
  const programRows = [...byProgram.entries()].sort((a, b) => b[1] - a[1]);

  const isAdmin = canSeeAllLeads(session);

  return (
    <div className="space-y-4">
      <PageTitle
        title="My Performance"
        subtitle={`Your admissions, calls and KPI points — ${rangeLabel}`}
      />

      {/* Range pills */}
      <div className="flex flex-wrap gap-2">
        {RANGES.map((r) => (
          <Link
            key={r.value}
            href={`/performance?range=${r.value}`}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${
              range === r.value
                ? "bg-blue-600 text-white"
                : "bg-white border border-slate-300 text-slate-700"
            }`}
          >
            {r.label}
          </Link>
        ))}
      </div>

      {/* Info banner */}
      <div className="rounded-2xl bg-blue-50 border border-blue-200 text-blue-900 text-sm p-4">
        Monthly targets are calculated for the last 3 months. Target for this
        month: 40 admissions. Target for last month: 30 admissions. KPI
        Points: KPI points are calculated based on the total calls made and
        the admissions achieved for the month.
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="My Target" value={String(target)} sub="admissions" />
        <StatCard label="Achieved" value={String(achieved)} tone="green" sub={`${progress}% of target`} />
        <StatCard label="Progress" value={`${progress}%`} tone="green" />
        <StatCard label="Left to Achieve" value={String(left)} tone="amber" sub="admissions" />
        <StatCard
          label="My Rank"
          value={myRank ? `#${myRank}` : "—"}
          sub={
            myRank
              ? `Out of ${rows.length} officers`
              : "No leaderboard position this month"
          }
        />
        <StatCard
          label="My Points"
          value={String(points)}
          sub="KPI points are calculated based on the total calls made and the admissions achieved for the month."
        />
        <StatCard
          label="Team Average"
          value={`${teamAverage.toFixed(1)} admissions`}
          sub={`${rows.length} officers this month`}
        />
        <Card className="flex flex-col justify-center">
          <p className="text-xs font-semibold text-slate-500">Leaderboard</p>
          <Link href="/officer-performance" className={`${btnGhost} mt-2`}>
            View Leaderboard
          </Link>
        </Card>
      </div>

      {/* At a glance — compact summary, not a repeat of the cards */}
      <Card>
        <h2 className="font-bold mb-2">Your Performance at a Glance</h2>
        <p className="text-sm text-slate-600">
          In {rangeLabel.toLowerCase()} you made <strong>{fmtNum(calls)} calls</strong> and
          achieved <strong>{achieved} admission{achieved === 1 ? "" : "s"}</strong> against a
          target of <strong>{target}</strong> ({progress}% complete, {left} left).
          {myRank
            ? ` You rank #${myRank} out of ${rows.length} officers, against a team average of ${teamAverage.toFixed(1)} admissions.`
            : " You have no leaderboard position this month yet."}{" "}
          Your KPI points stand at <strong>{points}</strong> ({fmtNum(calls)} calls +{" "}
          {achieved} admissions x 10).
        </p>
        <div className="mt-3 h-3 rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full bg-blue-600 rounded-full"
            style={{ width: `${Math.min(100, progress)}%` }}
          />
        </div>
        <p className="text-xs text-slate-500 mt-1">
          {achieved} of {target} admissions ({progress}%)
        </p>
      </Card>

      {/* Daily bar chart (plain divs, no chart library) */}
      <Card>
        <h2 className="font-bold mb-1">
          Daily Performance — {monthLabel(chartYear, chartMonth)}
        </h2>
        <p className="text-xs text-slate-500 mb-3">
          Your admissions per day. Bars show admissions that day.
        </p>
        {achieved === 0 && range !== "last-3-months" && range !== "this-year" ? (
          <EmptyState text="No admissions yet this month." />
        ) : (
          <div className="flex items-end gap-[2px] h-32">
            {daily.map((v, i) => (
              <div key={i} className="flex-1 flex flex-col items-center justify-end h-full">
                <span className="text-[10px] font-semibold text-slate-600">
                  {v > 0 ? v : ""}
                </span>
                <div
                  className={`w-full rounded-t ${v > 0 ? "bg-teal-500" : "bg-slate-100"}`}
                  style={{ height: `${Math.max(v > 0 ? 6 : 2, (v / maxDaily) * 88)}%` }}
                  title={`${monthLabel(chartYear, chartMonth)} ${i + 1}: ${v} admission${v === 1 ? "" : "s"}`}
                />
                <span className="text-[9px] text-slate-400 mt-0.5">{i + 1}</span>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Admissions by program */}
      <Card>
        <h2 className="font-bold mb-2">Admissions Breakdown by Program</h2>
        {programRows.length === 0 ? (
          <EmptyState text="No admissions yet this month." />
        ) : (
          <ul className="divide-y text-sm">
            {programRows.map(([program, n]) => (
              <li key={program} className="py-2 flex items-center justify-between">
                {/* Individual report: full program name, not the short code. */}
                <span className="font-medium">{programLabel(program, "full")}</span>
                <span className="font-bold">{n}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Leaderboard */}
      <Card>
        <div className="flex items-center justify-between gap-2 mb-2">
          <h2 className="font-bold">
            Monthly Admission Leaderboard — {monthLabel(chartYear, chartMonth)}
          </h2>
          <Link href="/officer-performance" className={btnGhost}>
            View Full Leaderboard
          </Link>
        </div>
        {rows.length === 0 ? (
          <EmptyState text="No leaderboard data for this month yet." />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-slate-500 border-b">
                <th className="py-2 pr-2">Rank</th>
                <th className="py-2 pr-2">Officer</th>
                <th className="py-2 text-right">Admissions</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 10).map((r, i) => (
                <tr
                  key={r.officer_id}
                  className={`border-b last:border-0 ${r.officer_id === me.id ? "bg-blue-50 font-semibold" : ""}`}
                >
                  <td className="py-2 pr-2">#{i + 1}</td>
                  <td className="py-2 pr-2">
                    {r.officer_name}
                    {r.officer_id === me.id ? " (You)" : ""}
                  </td>
                  <td className="py-2 text-right font-bold">{r.admissions}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!isAdmin && (
          <p className="text-xs text-slate-500 mt-2">
            You are seeing your own performance. Team-wide reports are
            available to Super Admin and Coordinator roles.
          </p>
        )}
      </Card>
    </div>
  );
}
