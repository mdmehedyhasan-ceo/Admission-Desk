import { PageHeader, Card, EmptyState } from "@/components/ui";

export const dynamic = "force-dynamic";

/* Role-denied stub: this section was not observable in DataBrandix for
   this role — the route returned 404 and it is not in this role's sidebar. No data is invented here. */
export default function RecruitCandidatesPage() {
  return (
    <div className="space-y-4">
      <PageHeader title="Recruit Candidates" />
      <Card>
        <EmptyState text="Recruit Candidates was not observable in DataBrandix for this role — the route returned 404 and it is not in this role's sidebar. Nothing is shown here yet." />
      </Card>
    </div>
  );
}
