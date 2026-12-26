import { requireRole } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import LeadImportPreview from "./ImportPreview";

export const dynamic = "force-dynamic";

/**
 * Lead Import — DataBrandix returned 404 for this option (import existed
 * only as a button on the Lead Contact page). This page parses and previews
 * a CSV and imports through the existing /import flow — no second importer
 * is invented.
 * Working version of the /leads/import stub — that stub is left untouched.
 */
export default async function LeadImportPage() {
  await requireRole(["super_admin", "coordinator"]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Lead Import"
        breadcrumb="Lead Admin • Lead Import"
      />
      <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
        Upload a CSV to preview it, then import. Rows are written to the
        leads table through the existing CSV import flow, and rows whose mobile
        number already exists are skipped.
      </div>
      <LeadImportPreview />
    </div>
  );
}
