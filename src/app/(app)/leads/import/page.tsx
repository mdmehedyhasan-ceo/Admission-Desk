import { PageHeader, Card, EmptyState } from "@/components/ui";

export const dynamic = "force-dynamic";

/* Role-denied stub: this section was not observable in DataBrandix for
   this role — the route returned 404 — import exists only as a button on the Lead Contact page. No data is invented here. */
export default function LeadImportPage() {
  return (
    <div className="space-y-4">
      <PageHeader title="Lead Import" />
      <Card>
        <EmptyState text="Lead Import was not observable in DataBrandix for this role — the route returned 404 — import exists only as a button on the Lead Contact page. Nothing is shown here yet." />
      </Card>
    </div>
  );
}
