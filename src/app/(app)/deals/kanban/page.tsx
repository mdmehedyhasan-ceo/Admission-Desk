import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import {
  PageHeader,
  Card,
  EmptyState,
  inputCls,
  btnPrimary,
  btnGhost,
} from "@/components/ui";
import { formatDate, formatMoney } from "@/lib/format";
import {
  DEAL_STAGES,
  DEAL_STAGE_NAMES,
  type DealRow,
  type DealStageRow,
} from "../deal-lib";
import { createDealStage, moveDealStage } from "../actions";

export const dynamic = "force-dynamic";

/**
 * Deals Kanban (DataBrandix /account/leadboards).
 * Columns come from the `deal_stages` table (seeded with the seven
 * DataBrandix stages); the hardcoded list is the fallback when the
 * migration has not run yet. Deals show a per-card stage menu instead
 * of drag-and-drop. Until the migration runs, every column is honestly
 * 0 deals / ৳0.00.
 */
export default async function DealsKanbanPage() {
  const session = await requireUser();
  const isSuperAdmin = session.profile?.role === "super_admin";
  const supabase = await createServerSupabase();

  const { data: stagesData, error: stagesError } = await supabase
    .from("deal_stages")
    .select("id, name, pipeline, stage_order, colour")
    .eq("pipeline", "sales")
    .order("stage_order", { ascending: true });
  const tableMissing = Boolean(stagesError);
  const stages: DealStageRow[] =
    !tableMissing && stagesData && stagesData.length > 0
      ? (stagesData as DealStageRow[])
      : DEAL_STAGES.map((s, i) => ({
          id: s.name,
          name: s.name,
          pipeline: "sales",
          stage_order: i + 1,
          colour: s.colour,
        }));

  const { data: dealsData } = await supabase
    .from("deals")
    .select(
      "id, name, lead_id, lead_name, contact_name, email, mobile, value, close_date, next_followup_at, agent_id, agent_name, watcher_id, watcher_name, stage, pipeline, category, product, created_at",
    )
    .eq("pipeline", "sales")
    .order("created_at", { ascending: false })
    .limit(500);
  const deals = (dealsData ?? []) as DealRow[];

  const byStage = new Map<string, DealRow[]>();
  for (const d of deals) {
    const list = byStage.get(d.stage) ?? [];
    list.push(d);
    byStage.set(d.stage, list);
  }
  const totalValue = deals.reduce((sum, d) => sum + Number(d.value || 0), 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Deals"
        breadcrumb="Leads • Deals Kanban"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/deals" className={btnGhost}>
              List View
            </Link>
            {isSuperAdmin && !tableMissing && (
              <Link href="/deals" className={btnPrimary}>
                Add Deal
              </Link>
            )}
          </div>
        }
      />

      {tableMissing && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          The deals table has not been set up yet. Ask the coordinator to run
          supabase/migrations/20261226-fullaccess-deals.sql — until then every
          stage shows 0 deals and ৳0.00.
        </div>
      )}

      <p className="text-sm text-slate-500">
        {deals.length} {deals.length === 1 ? "deal" : "deals"} • Total value{" "}
        {formatMoney(totalValue)}
      </p>

      <div className="flex gap-3 overflow-x-auto pb-2">
        {stages.map((stage) => {
          const stageDeals = byStage.get(stage.name) ?? [];
          const stageValue = stageDeals.reduce(
            (sum, d) => sum + Number(d.value || 0),
            0,
          );
          return (
            <Card key={stage.id} className="w-72 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: stage.colour }}
                  />
                  {stage.name}
                </h2>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                  {stageDeals.length}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {formatMoney(stageValue)}
              </p>
              <div className="mt-3 space-y-2">
                {stageDeals.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-6 text-center text-xs text-slate-400">
                    No deals in this stage
                  </div>
                ) : (
                  stageDeals.map((d) => (
                    <div
                      key={d.id}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 shadow-sm"
                    >
                      <p className="text-[13px] font-bold text-slate-900">
                        {d.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {d.lead_name || "No lead"}
                        {d.agent_name ? ` • ${d.agent_name}` : ""}
                      </p>
                      <p className="mt-1 flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700">
                          {formatMoney(Number(d.value || 0))}
                        </span>
                        <span className="text-slate-400">
                          {d.close_date ? formatDate(d.close_date) : "No close date"}
                        </span>
                      </p>
                      {isSuperAdmin && (
                        <form
                          action={moveDealStage}
                          className="mt-2 flex items-center gap-1"
                        >
                          <input type="hidden" name="id" value={d.id} />
                          <select
                            name="stage"
                            defaultValue={d.stage}
                            className={`${inputCls} !py-1.5 text-xs`}
                            aria-label="Move deal to stage"
                          >
                            {DEAL_STAGE_NAMES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                          <button
                            type="submit"
                            className="shrink-0 rounded-lg bg-[#2563EB] px-2.5 py-1.5 text-xs font-semibold text-white"
                          >
                            Move
                          </button>
                        </form>
                      )}
                    </div>
                  ))
                )}
              </div>
            </Card>
          );
        })}
      </div>

      {isSuperAdmin && !tableMissing && (
        <Card>
          <h2 className="mb-3 text-sm font-bold text-slate-900">Add Stage</h2>
          <form action={createDealStage} className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
              Stage Name
              <input
                name="name"
                required
                placeholder="e.g. Negotiation"
                className={inputCls}
              />
            </label>
            <input type="hidden" name="pipeline" value="sales" />
            <button type="submit" className={btnPrimary}>
              Add Stage
            </button>
          </form>
        </Card>
      )}

      {deals.length === 0 && !tableMissing && (
        <EmptyState text="No deals yet. Add a deal from the Deals list to see it on the board." />
      )}
    </div>
  );
}
