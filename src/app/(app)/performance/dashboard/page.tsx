import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, KpiCard, EmptyState, Pill, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

const STATUS_LABELS: Record<string, string> = {
  on_track: "On Track",
  at_risk: "At Risk",
  off_track: "Off Track",
  completed: "Completed",
};
const STATUS_TONES: Record<string, "green" | "amber" | "red" | "blue"> = {
  on_track: "green",
  at_risk: "amber",
  off_track: "red",
  completed: "blue",
};

/**
 * Performance Dashboard — objectives summary computed from the
 * objectives + okr_scores tables (DataBrandix duration 25-09-2026 to
 * 25-12-2026; Total Objectives, On Track, Off Track, At Risk, Completed).
 */
export default async function PerformanceDashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const from = params.from ?? "2026-09-25";
  const to = params.to ?? "2026-12-25";
  const supabase = await createServerSupabase();

  let query = supabase.from("objectives").select("*").order("start_date", { ascending: true }).limit(200);
  if (from) query = query.gte("start_date", from);
  if (to) query = query.lte("start_date", to);
  const { data: objectives } = await query;

  const list = objectives ?? [];
  const total = list.length;
  const onTrack = list.filter((o) => o.status === "on_track").length;
  const offTrack = list.filter((o) => o.status === "off_track").length;
  const atRisk = list.filter((o) => o.status === "at_risk").length;
  const completed = list.filter((o) => o.status === "completed").length;
  const avgProgress = total > 0 ? Math.round(list.reduce((s, o) => s + (Number(o.progress) || 0), 0) / total) : 0;

  const objectiveIds = list.map((o) => o.id);
  let avgScore: number | null = null;
  if (objectiveIds.length > 0) {
    const { data: scores } = await supabase.from("okr_scores").select("score").in("objective_id", objectiveIds).limit(500);
    const sList = scores ?? [];
    if (sList.length > 0) {
      avgScore = Math.round((sList.reduce((s, r) => s + (Number(r.score) || 0), 0) / sList.length) * 100) / 100;
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Performance Dashboard" breadcrumb="Performance • Performance Dashboard" />

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div>
            <label className={labelCls} htmlFor="from">Duration — From</label>
            <input id="from" name="from" type="date" defaultValue={from} className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="to">To</label>
            <input id="to" name="to" type="date" defaultValue={to} className={inputCls} />
          </div>
          <button type="submit" className={btnPrimary}>Show</button>
        </form>
      </Card>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <KpiCard label="Total Objectives" value={String(total)} accent="blue" />
        <KpiCard label="On Track" value={String(onTrack)} accent="green" />
        <KpiCard label="Off Track" value={String(offTrack)} accent="red" />
        <KpiCard label="At Risk" value={String(atRisk)} accent="amber" />
        <KpiCard label="Completed" value={String(completed)} accent="green" />
      </div>

      <Card>
        <h2 className="font-bold text-slate-900 mb-2">Objective Progress</h2>
        {list.length === 0 ? (
          <>
            <EmptyState text="No record found." />
            <p className="text-xs text-slate-500 mt-2">
              No objectives are stored yet. Add an objective to see progress here.
            </p>
          </>
        ) : (
          <>
            <p className="text-sm text-slate-600 mb-3">
              Average progress {avgProgress}%{avgScore !== null ? ` • Average OKR score ${avgScore}` : ""}
            </p>
            <div className="space-y-3">
              {list.map((o) => (
                <div key={o.id} className="border-b pb-3 last:border-b-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-sm">{o.title}</p>
                    <Pill tone={STATUS_TONES[o.status] ?? "slate"}>{STATUS_LABELS[o.status] ?? o.status}</Pill>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {o.owner_name || "—"} • {o.department || "—"}
                    {o.start_date ? ` • ${formatDate(o.start_date)}` : ""}
                    {o.end_date ? ` → ${formatDate(o.end_date)}` : ""}
                  </p>
                  <div className="mt-2 h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div className="h-full bg-[#2563EB] rounded-full" style={{ width: `${Number(o.progress) || 0}%` }} />
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{Number(o.progress) || 0}% complete</p>
                </div>
              ))}
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
