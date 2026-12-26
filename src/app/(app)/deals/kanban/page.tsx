import { PageHeader, Card, btnGhost } from "@/components/ui";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Kanban columns as shown in DataBrandix (/account/leadboards). */
const STAGES = [
  "Lead Generated",
  "Call Touch",
  "Initial Contact",
  "Schedule Appointment",
  "Proposal Sent",
  "Win",
  "Lost",
];

/**
 * Deals Kanban (DataBrandix /account/leadboards).
 * There is NO deals table in the schema, so every column is honestly 0 deals
 * / ৳0.00. Columns become live once a deals table exists.
 */
export default async function DealsKanbanPage() {
  await requireUser();

  return (
    <div className="space-y-4">
      <PageHeader
        title="Deals"
        breadcrumb="Leads • Deals Kanban"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btnGhost} disabled title="Adding a deal needs a deals table, which does not exist yet.">
              Add Deal
            </button>
            <button type="button" className={btnGhost} disabled title="Adding a stage needs a deals table, which does not exist yet.">
              Add Stage
            </button>
          </div>
        }
      />

      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        No deal records yet. There is no deals table in the database, so every
        stage shows 0 deals and ৳0.00.
      </div>

      <div className="flex gap-3 overflow-x-auto pb-2">
        {STAGES.map((stage) => (
          <Card key={stage} className="w-64 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">{stage}</h2>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                0
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">৳0.00</p>
            <div className="mt-3 rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-6 text-center text-xs text-slate-400">
              No deals in this stage
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
