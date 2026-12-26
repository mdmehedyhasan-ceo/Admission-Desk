import { requireUser } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase/server";
import { PageHeader, Card, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { addOkrScore } from "./actions";

export const dynamic = "force-dynamic";

/**
 * OKR Score — key-result scores by period, from the okr_scores table
 * joined to objectives (DataBrandix: duration selector; the Excel sheet
 * covers the selected date range's objectives and key results scores).
 * No Excel export is built yet — the scores are shown on this page.
 */
export default async function OkrScorePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const from = params.from ?? "2026-12-01";
  const to = params.to ?? "2026-12-25";
  const period = params.period ?? "";
  const supabase = await createServerSupabase();

  let objQuery = supabase.from("objectives").select("id, title, owner_name, department, start_date, end_date, progress, status").order("title").limit(200);
  if (from) objQuery = objQuery.gte("start_date", from);
  if (to) objQuery = objQuery.lte("start_date", to);
  const { data: objectives } = await objQuery;
  const list = objectives ?? [];

  const objectiveIds = list.map((o) => o.id);
  let scoreQuery = supabase.from("okr_scores").select("*, objectives (id, title)").order("created_at", { ascending: false }).limit(500);
  if (objectiveIds.length > 0) scoreQuery = scoreQuery.in("objective_id", objectiveIds);
  if (period) scoreQuery = scoreQuery.eq("period", period);
  const { data: scores } = await scoreQuery;
  const scoreList = scores ?? [];

  const byObjective = new Map<string, typeof scoreList>();
  for (const s of scoreList) {
    const key = s.objective_id as string;
    const arr = byObjective.get(key) ?? [];
    arr.push(s);
    byObjective.set(key, arr);
  }

  const isSuperAdmin = session.profile?.role === "super_admin";

  return (
    <div className="space-y-4">
      <PageHeader title="OKR Score" breadcrumb="Performance • OKR Score" />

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
          <div>
            <label className={labelCls} htmlFor="period">Period</label>
            <input id="period" name="period" defaultValue={period} placeholder="e.g. 2026-12" className={inputCls} />
          </div>
          <button type="submit" className={btnPrimary}>Show</button>
        </form>
        <p className="text-sm text-slate-600 mt-3">
          Scores below cover the objectives and key results for the selected date range
          {period ? ` and period ${period}` : ""}. Excel download is not built yet.
        </p>
      </Card>

      {isSuperAdmin && list.length > 0 && (
        <Card>
          <h2 className="font-bold mb-3">Add Key Result Score</h2>
          <form action={addOkrScore} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-48">
              <label className={labelCls} htmlFor="objective_id">Objective *</label>
              <select id="objective_id" name="objective_id" className={inputCls} required defaultValue="">
                <option value="" disabled>Select an objective</option>
                {list.map((o) => (
                  <option key={o.id} value={o.id}>{o.title}</option>
                ))}
              </select>
            </div>
            <div className="flex-[2] min-w-48">
              <label className={labelCls} htmlFor="key_result">Key Result *</label>
              <input id="key_result" name="key_result" required placeholder="Key result description" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="score">Score (0–1) *</label>
              <input id="score" name="score" type="number" min="0" max="1" step="0.01" defaultValue="0" required className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="period">Period *</label>
              <input id="period" name="period" required placeholder="e.g. 2026-12" className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>Add Score</button>
          </form>
        </Card>
      )}

      {list.length === 0 ? (
        <Card>
          <EmptyState text="No objectives found for the selected date range." />
          <p className="text-xs text-slate-500 mt-2 text-center">
            No objectives are stored yet — add an objective first, then score its key results here.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {list.map((o) => {
            const rows = byObjective.get(o.id) ?? [];
            const avg = rows.length > 0
              ? Math.round((rows.reduce((s, r) => s + (Number(r.score) || 0), 0) / rows.length) * 100) / 100
              : null;
            return (
              <Card key={o.id}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold">{o.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {o.owner_name || "—"} • {o.department || "—"}
                      {o.start_date ? ` • ${formatDate(o.start_date)}` : ""}
                      {o.end_date ? ` → ${formatDate(o.end_date)}` : ""}
                    </p>
                  </div>
                  <p className="text-sm font-semibold whitespace-nowrap">
                    {avg !== null ? `Avg score ${avg}` : "No scores yet"}
                  </p>
                </div>
                {rows.length === 0 ? (
                  <p className="text-sm text-slate-500 mt-3">No key result scores recorded for this objective.</p>
                ) : (
                  <table className="w-full text-sm mt-3">
                    <thead>
                      <tr className="text-left border-b">
                        <th className="py-2 pr-2">Key Result</th>
                        <th className="py-2 pr-2">Period</th>
                        <th className="py-2">Score</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.id} className="border-b">
                          <td className="py-2 pr-2">{r.key_result}</td>
                          <td className="py-2 pr-2">{r.period}</td>
                          <td className="py-2">{Number(r.score)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
