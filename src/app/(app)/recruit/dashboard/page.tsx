import { PageHeader, Card, EmptyState } from "@/components/ui";

export const dynamic = "force-dynamic";

/* Role-denied stub: this section was not observable in DataBrandix for
   this role — the route returned 403 (Permission Denied) for this role. No data is invented here. */
export default function RecruitDashboardPage() {
  return (
    <div className="space-y-4">
      <PageHeader title="Recruit Dashboard" />
      <Card>
        <EmptyState text="Recruit Dashboard was not observable in DataBrandix for this role — the route returned 403 (Permission Denied) for this role. Nothing is shown here yet." />
      </Card>
    </div>
  );
}
