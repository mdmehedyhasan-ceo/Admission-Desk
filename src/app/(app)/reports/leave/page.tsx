import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, DataTableShell, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

interface LeaveRow {
  user_name: string;
  status: string;
}

/** Leave Report — from the EXISTING leaves table. */
export default async function LeaveReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const from = params.from ?? "2026-12-01";
  const to = params.to ?? "2026-12-25";
  const supabase = await createServerSupabase();

  const { data } = await supabase
    .from("leaves")
    .select("user_name, status")
    .gte("start_date", from)
    .lte("start_date", to)
    .order("user_name")
    .limit(5000);
  const rows = (data ?? []) as LeaveRow[];

  const byEmployee = new Map<string, { approved: number; pending: number }>();
  for (const r of rows) {
    const s = byEmployee.get(r.user_name) ?? { approved: 0, pending: 0 };
    if (r.status === "approved") s.approved += 1;
    if (r.status === "pending") s.pending += 1;
    byEmployee.set(r.user_name, s);
  }
  const employees = [...byEmployee.entries()].sort((a, b) => a[0].localeCompare(b[0]));

  return (
    <div className="space-y-4">
      <PageHeader title="Leave Report" breadcrumb="Reports • Leave Report" />

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div>
            <label className={labelCls} htmlFor="from">Duration — From</label>
            <input id="from" name="from" type="date" defaultValue={from} className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="to">To</label>
            <input id="to" name="to" type="date" defaultValue={to} className={inputCls} />
          </div>
          <button type="submit" className={btnPrimary}>Show</button>
        </form>
        <p className="text-sm text-slate-600 mt-3">
          {formatDate(from)} to {formatDate(to)} — {employees.length} {employees.length === 1 ? "employee" : "employees"} with
          leave records.
        </p>
      </Card>

      {employees.length === 0 ? (
        <Card>
          <EmptyState text="No leave records found for the selected period." />
        </Card>
      ) : (
        <DataTableShell>
          <table className="w-full min-w-[700px] text-left text-[13px]">
            <thead>
              <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-3 font-semibold">Employee</th>
                <th className="px-3 py-3 font-semibold">Approved</th>
                <th className="px-3 py-3 font-semibold">Pending</th>
                <th className="px-3 py-3 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody>
              {employees.map(([name, s]) => (
                <tr key={name} className="border-t border-slate-100 hover:bg-slate-50">
                  <td className="px-3 py-3 font-semibold">{name}</td>
                  <td className="px-3 py-3">{s.approved}</td>
                  <td className="px-3 py-3">{s.pending}</td>
                  <td className="px-3 py-3">
                    <Link href="/hr/leaves" className="font-semibold text-blue-600 hover:underline">
                      View
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      )}
    </div>
  );
}
