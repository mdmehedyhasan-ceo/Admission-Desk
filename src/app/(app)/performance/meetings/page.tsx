import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, StatCard, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";

export const dynamic = "force-dynamic";

/**
 * 1:1 Meetings — DataBrandix parity layout.
 * No 1:1 meetings table exists in this CRM yet, so every count is honestly 0.
 */
export default async function MeetingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const employee = params.employee ?? "";
  const year = params.year ?? "2026";
  const q = params.q ?? "";
  const view = params.view === "calendar" ? "calendar" : "list";

  const viewHref = (v: string) => {
    const sp = new URLSearchParams();
    if (employee) sp.set("employee", employee);
    sp.set("year", year);
    if (q) sp.set("q", q);
    sp.set("view", v);
    return `/performance/meetings?${sp.toString()}`;
  };

  return (
    <div className="space-y-4">
      <PageHeader title="1:1 Meetings" breadcrumb="Performance • 1:1 Meetings" />

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <StatCard label="Upcoming" value="0" tone="blue" />
        <StatCard label="Pending" value="0" tone="amber" />
        <StatCard label="Recurring" value="0" tone="slate" />
        <StatCard label="Past" value="0" tone="green" />
        <StatCard label="Cancelled" value="0" tone="red" />
      </div>

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div>
            <label className={labelCls} htmlFor="employee">Employee</label>
            <input id="employee" name="employee" defaultValue={employee} placeholder="All employees" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="year">Year</label>
            <select id="year" name="year" defaultValue={year} className={inputCls}>
              <option value="2025">2025</option>
              <option value="2026">2026</option>
              <option value="2027">2027</option>
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="q">Search</label>
            <input id="q" name="q" defaultValue={q} placeholder="Search meetings" className={inputCls} />
          </div>
          <button type="submit" className={btnPrimary}>Filter</button>
          <div className="flex gap-2 ml-auto">
            <Link
              href={viewHref("list")}
              className={`text-sm font-semibold rounded-full px-3 py-1.5 ${view === "list" ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700"}`}
            >
              List
            </Link>
            <Link
              href={viewHref("calendar")}
              className={`text-sm font-semibold rounded-full px-3 py-1.5 ${view === "calendar" ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700"}`}
            >
              Calendar
            </Link>
          </div>
        </form>
      </Card>

      <Card>
        <EmptyState text="No record found." />
        <p className="text-xs text-slate-500 mt-2 text-center">
          No 1:1 meetings are stored in this CRM yet — there is no meetings table.
        </p>
      </Card>
    </div>
  );
}
