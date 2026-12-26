import Link from "next/link";
import type { DeskProps } from "./desk-data";
import { formatDateDMY, formatTime12 } from "./desk-data";

/* ------------------------------------------------------------------ */
/* §1 — My Admission Desk hero.                                        */
/*                                                                     */
/* "Generate Report Card": HONEST GAP — no report-card generation      */
/* exists anywhere in this codebase. Grep for "report card" /          */
/* "report-card" finds nothing; the only related pages are             */
/* /reports/team?tab=my (timelog/task-based "My Reports") and          */
/* /work/report (timelog/task-based Work Report) — neither generates   */
/* an admission report card from desk data, and DataBrandix's own     */
/* Work Reports page says the daily report comes from the card         */
/* generated on My Desk. The button therefore links to the existing    */
/* /work/report page (the Work Reports area) so it never 404s — it    */
/* does NOT pretend the card feature exists.                           */
/* ------------------------------------------------------------------ */

export default async function DeskHero({ session: _session, teamScope: _teamScope, sp: _sp }: DeskProps) {
  const now = new Date();
  return (
    <div className="bg-gradient-to-r from-blue-50 via-indigo-50 to-blue-50 rounded-2xl border border-blue-100 shadow-sm p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <span className="shrink-0 w-11 h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center text-xl font-bold shadow-sm">
            ▦
          </span>
          <div className="min-w-0">
            <h1 className="text-xl font-bold leading-tight text-slate-900">
              My Admission Desk
            </h1>
            <p className="text-sm text-slate-600 mt-1 max-w-2xl">
              Your own leads, visits and period performance in one place.
              Read-only — every figure comes from the same source your
              Performance page uses.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-full px-3 py-1.5 text-xs font-semibold text-slate-600">
            <span className="w-2 h-2 rounded-full bg-green-500 inline-block" />
            Updated {formatDateDMY(now)}, {formatTime12(now)}
          </span>
          <Link
            href="/work/report"
            title="Report Card generation is not built yet — this opens the Work Reports area where the card will live."
            className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg px-4 py-2 text-sm shadow-sm"
          >
            ▤ Generate Report Card
          </Link>
          <Link
            href="/performance"
            className="inline-flex items-center gap-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold rounded-lg px-4 py-2 text-sm"
          >
            ↗ Open My Performance
          </Link>
        </div>
      </div>
      <p className="text-xs text-slate-500 mt-3">
        Report Card generation is not available yet — the button above opens
        the Work Reports area, where the daily admission report card will
        live once it is built.
      </p>
    </div>
  );
}
