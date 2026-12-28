import Link from "next/link";
import { Card } from "@/components/ui";
import { EXPORT_HEADER_COLORS, LEAD_EXPORT_COLUMNS } from "@/lib/leads-export";

/**
 * Export preview, shown on the leads list page directly under the filters.
 * A CSV cannot carry colours, so the owner's purple/teal/orange header
 * grouping from the screenshot is reproduced HERE only — as a preview of the
 * column order — and the note under it says so plainly. The Download button
 * points at /leads/export with the list's current filters, so it exports
 * exactly the filtered list shown on the page (same role scope as the list).
 * Header colours are approximations from the screenshot.
 */
export function LeadExportPreview({
  exportHref,
  filteredCount,
}: {
  exportHref: string;
  filteredCount: number;
}) {
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold">Export preview — CSV columns</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Exports the currently filtered list ({filteredCount} {filteredCount === 1 ? "lead" : "leads"})
            with the same role scope as this list. The downloaded CSV itself has
            no colours — the colours below only preview the column order.
          </p>
        </div>
        <Link
          href={exportHref}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700"
        >
          Download CSV
        </Link>
      </div>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-[13px]">
          <thead>
            <tr>
              {LEAD_EXPORT_COLUMNS.map((c) => (
                <th
                  key={c.header}
                  scope="col"
                  className="px-3 py-3 font-bold text-white first:rounded-l-lg last:rounded-r-lg"
                  style={{ backgroundColor: EXPORT_HEADER_COLORS[c.group] }}
                >
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-slate-100 text-slate-400">
              {LEAD_EXPORT_COLUMNS.map((c) => (
                <td key={c.header} className="px-3 py-2 text-xs">
                  {c.source}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </Card>
  );
}
