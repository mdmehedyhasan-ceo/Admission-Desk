import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canSeeAllLeads } from "@/lib/auth";
import { PageTitle, Card, StatCard, EmptyState, inputCls, labelCls, btnGhost } from "@/components/ui";

export const dynamic = "force-dynamic";

/* ------------------------------------------------------------------ */
/* TL Admission Desk — DataBrandix spec section 10. English only.      */
/* Definitions used here (DataBrandix's own cards count different      */
/* scopes, so each card is labelled with its scope):                   */
/*   Total Leads    = all leads in the system                          */
/*   New Leads      = leads created in the selected period             */
/*   Follow-ups Due = active leads whose next follow-up is on/before   */
/*                    the end of the selected period                   */
/*   Calls          = call notes logged in the selected period         */
/*   Admissions     = admissions in the selected period (Target: 500)  */
/*   Conversion     = admissions / new leads in the period             */
/* ------------------------------------------------------------------ */

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const PERIODS = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "week", label: "This Week" },
  { value: "month", label: "This Month" },
  { value: "custom", label: "Custom" },
] as const;

type PeriodKey = (typeof PERIODS)[number]["value"];

function fmtNum(n: number): string {
  return n.toLocaleString("en-US");
}

function fmtDate(value: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}-${mm}-${d.getFullYear()}`;
}

function fmtTime(value: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  let h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, "0");
  const ampm = h < 12 ? "AM" : "PM";
  h = h % 12 === 0 ? 12 : h % 12;
  return `${h}:${m} ${ampm}`;
}

function fmtDateTime(value: string | null): string {
  if (!value) return "—";
  return `${fmtDate(value)}, ${fmtTime(value)}`;
}

function monthLabel(d: Date): string {
  return `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export default async function TlDeskPage({
  searchParams,
}: {
  searchParams: Promise<{
    period?: string;
    from?: string;
    to?: string;
  }>;
}) {
  const session = await requireUser();
  const supabase = await createServerSupabase();
  const params = await searchParams;

  const isAdmin = canSeeAllLeads(session);
  if (!isAdmin) {
    return (
      <div className="space-y-4">
        <PageTitle title="TL Admission Desk" subtitle="Team leader overview" />
        <Card>
          <h2 className="font-bold mb-2">Not authorised</h2>
          <p className="text-sm text-slate-600">
            The TL Admission Desk is available to Super Admin and Coordinator
            roles only. Your own numbers are on{" "}
            <Link href="/performance" className="text-blue-600 font-semibold">
              My Performance
            </Link>
            .
          </p>
        </Card>
      </div>
    );
  }

  const period: PeriodKey = PERIODS.some((p) => p.value === params.period)
    ? (params.period as PeriodKey)
    : "today";

  const now = new Date();
  const todayStart = startOfDay(now);
  let start: Date;
  let end: Date;
  let periodLabel = "Today";
  if (period === "yesterday") {
    start = new Date(todayStart.getTime() - 24 * 60 * 60 * 1000);
    end = todayStart;
    periodLabel = `Yesterday (${fmtDate(start.toISOString())})`;
  } else if (period === "week") {
    const day = now.getDay() === 0 ? 6 : now.getDay() - 1; // Monday start
    start = new Date(todayStart.getTime() - day * 24 * 60 * 60 * 1000);
    end = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);
    periodLabel = `This Week (${fmtDate(start.toISOString())} to ${fmtDate(now.toISOString())})`;
  } else if (period === "month") {
    start = new Date(now.getFullYear(), now.getMonth(), 1);
    end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    periodLabel = `This Month (${monthLabel(now)})`;
  } else if (period === "custom" && params.from && params.to) {
    start = new Date(`${params.from}T00:00:00`);
    end = new Date(`${params.to}T00:00:00`);
    end = new Date(end.getTime() + 24 * 60 * 60 * 1000);
    periodLabel = `Custom (${fmtDate(params.from)} to ${fmtDate(params.to)})`;
  } else {
    start = todayStart;
    end = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);
    periodLabel = `Today (${fmtDate(now.toISOString())})`;
  }
  const startIso = start.toISOString();
  const endIso = end.toISOString();
  const startDateStr = isoDate(start);
  const endDateStr = isoDate(end);

  // Summary aggregates.
  const { count: totalLeads } = await supabase
    .from("leads")
    .select("id", { count: "exact", head: true });
  const { count: newLeads } = await supabase
    .from("leads")
    .select("id", { count: "exact", head: true })
    .gte("created_at", startIso)
    .lt("created_at", endIso);
  const { count: followupsDue } = await supabase
    .from("leads")
    .select("id", { count: "exact", head: true })
    .not("next_followup_at", "is", null)
    .lt("next_followup_at", endIso)
    .not("stage", "in", '("admitted","rejected_lost")');
  const { count: calls } = await supabase
    .from("lead_notes")
    .select("id", { count: "exact", head: true })
    .eq("kind", "call")
    .gte("created_at", startIso)
    .lt("created_at", endIso);
  const { data: periodAdmissions } = await supabase
    .from("admissions")
    .select("id, student_name, program, admitted_on, followup_by")
    .gte("admitted_on", startDateStr)
    .lt("admitted_on", endDateStr)
    .order("admitted_on", { ascending: false })
    .limit(1000);
  const admissions = periodAdmissions?.length ?? 0;
  const conversion =
    (newLeads ?? 0) > 0 ? ((admissions / (newLeads ?? 1)) * 100).toFixed(1) : "0.0";

  // Top performers + admissions today (calendar day, not the pill period).
  const todayStr = isoDate(todayStart);
  const tomorrowStr = isoDate(new Date(todayStart.getTime() + 24 * 60 * 60 * 1000));
  const { data: todayAdmissions } = await supabase
    .from("admissions")
    .select("id, student_name, program, admitted_on, followup_by")
    .gte("admitted_on", todayStr)
    .lt("admitted_on", tomorrowStr)
    .order("created_at", { ascending: false })
    .limit(50);
  const byOfficer = new Map<string, number>();
  (todayAdmissions ?? []).forEach((a) => {
    const name = a.followup_by || "Unassigned";
    byOfficer.set(name, (byOfficer.get(name) ?? 0) + 1);
  });
  const topPerformers = [...byOfficer.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  // Follow-up queue: active leads with a follow-up due by end of period.
  const { data: queue } = await supabase
    .from("leads")
    .select("id, name, mobile, next_followup_at, owner_name")
    .not("next_followup_at", "is", null)
    .lt("next_followup_at", endIso)
    .not("stage", "in", '("admitted","rejected_lost")')
    .order("next_followup_at", { ascending: true })
    .limit(50);

  const query = (p: string) => `/tl-desk?period=${p}`;

  return (
    <div className="space-y-4">
      <PageTitle title="TL Admission Desk" subtitle={periodLabel} />

      {/* Date pills */}
      <div className="flex flex-wrap items-center gap-2">
        {PERIODS.map((p) => (
          <Link
            key={p.value}
            href={query(p.value)}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${
              period === p.value
                ? "bg-blue-600 text-white"
                : "bg-white border border-slate-300 text-slate-700"
            }`}
          >
            {p.label}
          </Link>
        ))}
        <form method="get" className="flex flex-wrap items-center gap-2 ml-1">
          <input type="hidden" name="period" value="custom" />
          <label className="text-xs font-semibold text-slate-500" htmlFor="from">
            From
          </label>
          <input
            id="from"
            type="date"
            name="from"
            defaultValue={params.from ?? ""}
            className="rounded-xl border border-slate-300 px-2 py-2 text-sm bg-white"
          />
          <label className="text-xs font-semibold text-slate-500" htmlFor="to">
            To
          </label>
          <input
            id="to"
            type="date"
            name="to"
            defaultValue={params.to ?? ""}
            className="rounded-xl border border-slate-300 px-2 py-2 text-sm bg-white"
          />
          <button type="submit" className={btnGhost}>
            Apply
          </button>
        </form>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <StatCard label="Total Leads" value={fmtNum(totalLeads ?? 0)} sub="all leads" />
        <StatCard
          label="Follow-ups Due"
          value={fmtNum(followupsDue ?? 0)}
          tone="amber"
          sub="due by end of period"
        />
        <StatCard label="New Leads" value={fmtNum(newLeads ?? 0)} sub="in selected period" />
        <StatCard
          label={period === "today" ? "Calls Today" : "Calls"}
          value={fmtNum(calls ?? 0)}
          sub="in selected period"
        />
        <StatCard
          label="Admissions"
          value={fmtNum(admissions)}
          tone="green"
          sub="Target: 500"
        />
        <StatCard label="Conversion Rate" value={`${conversion}%`} tone="green" sub="admissions / new leads" />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        {/* Top performers today */}
        <Card>
          <h2 className="font-bold mb-2">Top Performers Today</h2>
          {topPerformers.length === 0 ? (
            <EmptyState text="No admission data available for today yet." />
          ) : (
            <ol className="divide-y text-sm">
              {topPerformers.map(([name, n], i) => (
                <li key={name} className="py-2 flex items-center justify-between">
                  <span>
                    <span className="font-bold mr-2">#{i + 1}</span>
                    {name}
                  </span>
                  <span className="font-bold">
                    {n} admission{n === 1 ? "" : "s"}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Card>

        {/* Admissions today */}
        <Card>
          <h2 className="font-bold mb-2">Admissions Today</h2>
          {!todayAdmissions || todayAdmissions.length === 0 ? (
            <EmptyState text="No admissions recorded today." />
          ) : (
            <ul className="divide-y text-sm">
              {todayAdmissions.slice(0, 10).map((a) => (
                <li key={a.id} className="py-2 flex items-center justify-between gap-2">
                  <span className="min-w-0">
                    <span className="font-semibold block truncate">{a.student_name}</span>
                    <span className="text-xs text-slate-500">
                      {a.program || "—"} • by {a.followup_by || "Unassigned"}
                    </span>
                  </span>
                  <span className="text-xs text-slate-500 shrink-0">
                    {fmtDate(a.admitted_on)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Follow-up queue */}
      <Card>
        <h2 className="font-bold mb-2">Follow-up Queue</h2>
        {!queue || queue.length === 0 ? (
          <EmptyState text="No follow-ups due in this period." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[640px]">
              <thead>
                <tr className="text-left text-slate-500 border-b">
                  <th className="py-2 pr-2">Lead</th>
                  <th className="py-2 pr-2">Phone</th>
                  <th className="py-2 pr-2">Follow-up Date</th>
                  <th className="py-2 pr-2">Officer</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {queue.map((l) => (
                  <tr key={l.id} className="border-b last:border-0">
                    <td className="py-2 pr-2 font-semibold">{l.name}</td>
                    <td className="py-2 pr-2">{l.mobile}</td>
                    <td className="py-2 pr-2">{fmtDateTime(l.next_followup_at)}</td>
                    <td className="py-2 pr-2">{l.owner_name || "Unassigned"}</td>
                    <td className="py-2 text-right">
                      <Link href={`/leads/${l.id}`} className="text-blue-600 font-semibold">
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
