import { requireRole } from "@/lib/auth";
import { PageHeader, Card, DataTableShell } from "@/components/ui";
import { PROGRAMS } from "@/lib/programs";

export const dynamic = "force-dynamic";

/**
 * Programs — read-only reference of the 23 Sonargaon University programs,
 * exactly as in the owner's program table (SL, Short Code, Program Name,
 * Programs For, Semester Type). Data comes from the central PROGRAMS
 * module (src/lib/programs.ts) — no second copy lives here.
 *
 * Owner rule: the short code is used everywhere else in the CRM; the full
 * program name is used only in individual reports. This page shows both so
 * staff can match a code to its full name at a glance.
 *
 * Lead Admin area: Super Admin / Coordinator only, same guard as the
 * other lead-admin pages (Lead Source, Custom Fields, Lead Label).
 */
export default async function ProgramsPage() {
  await requireRole(["super_admin", "coordinator"]);

  return (
    <div className="space-y-4">
      <PageHeader title="Programs" breadcrumb="Leads • Programs" />

      <Card>
        <p className="text-sm text-slate-600">
          All {PROGRAMS.length} programs offered by Sonargaon University. The{" "}
          <strong>short code</strong> is what appears across the CRM (lead lists,
          filters, lead detail); the <strong>full program name</strong> is what
          individual reports show.
        </p>
      </Card>

      <DataTableShell>
        <table className="w-full text-left text-[13px]">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">SL</th>
              <th className="px-3 py-3 font-semibold">Short Code</th>
              <th className="px-3 py-3 font-semibold">Program Name</th>
              <th className="px-3 py-3 font-semibold">Programs For</th>
              <th className="px-3 py-3 font-semibold">Semester Type</th>
            </tr>
          </thead>
          <tbody>
            {PROGRAMS.map((p, i) => (
              <tr key={p.code} className="border-t border-slate-100">
                <td className="px-3 py-3 text-slate-500">{i + 1}</td>
                <td className="px-3 py-3 font-bold text-slate-900">{p.code}</td>
                <td className="px-3 py-3 font-semibold text-slate-900">{p.name}</td>
                <td className="px-3 py-3 text-slate-600">{p.programsFor}</td>
                <td className="px-3 py-3 text-slate-600">{p.semesterType}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableShell>
    </div>
  );
}
