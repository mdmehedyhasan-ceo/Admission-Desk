import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, StatCard, EmptyState, btnPrimary } from "@/components/ui";

export const dynamic = "force-dynamic";

/**
 * Monitor Analytics — DataBrandix parity layout.
 * No monitoring tables exist in this CRM yet, so the figures are the honest
 * zero-activity state from the spec.
 */
export default async function MonitorAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const tab = params.tab === "departments" ? "departments" : params.tab === "compliance" ? "compliance" : params.tab === "project" ? "project" : "scores";

  const tabHref = (t: string) => `/monitor/analytics?tab=${t}`;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Analytics"
        breadcrumb="Monitor Center • Analytics"
        actions={<button type="button" className={btnPrimary}>Export CSV</button>}
      />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="Employees" value="1 of 1" tone="slate" />
        <StatCard label="Online Now" value="0" tone="blue" />
        <StatCard label="Team Average Productivity" value="0%" tone="amber" />
        <StatCard label="Active Time" value="0m" tone="green" />
      </div>

      <Card>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["scores", "Scores & Ranking"],
              ["departments", "Departments"],
              ["compliance", "Compliance"],
              ["project", "Project Time"],
            ] as const
          ).map(([t, label]) => (
            <Link
              key={t}
              href={tabHref(t)}
              className={`text-sm font-semibold rounded-full px-3 py-1.5 ${tab === t ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700"}`}
            >
              {label}
            </Link>
          ))}
        </div>
        <div className="mt-4">
          <EmptyState text="No analytics data yet." />
          <p className="text-xs text-slate-500 mt-2 text-center">
            No monitoring data is stored in this CRM yet — there are no monitor tables.
          </p>
        </div>
      </Card>
    </div>
  );
}
