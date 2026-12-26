import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, DataTableShell, EmptyState, Pill, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

/**
 * Policy Center — read-only listing from the EXISTING policies table.
 * The table only stores title, body, departments and published_at, so the
 * Gender / Designation / Employment Type / Signature Required / Acknowledged /
 * Employee Action columns have no source data and honestly render "—".
 * Status is derived: a published_at date means Published.
 */
export default async function PolicyCenterPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const from = params.from ?? "";
  const to = params.to ?? "";
  const supabase = await createServerSupabase();

  let query = supabase
    .from("policies")
    .select("id, title, departments, published_at, created_at")
    .order("published_at", { ascending: false });
  if (q) query = query.ilike("title", `%${q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`);
  if (from) query = query.gte("published_at", from);
  if (to) query = query.lte("published_at", `${to}T23:59:59`);

  const { data } = await query.limit(200);
  const rows = (data ?? []) as {
    id: string;
    title: string;
    departments: string | null;
    published_at: string | null;
    created_at: string | null;
  }[];

  return (
    <div className="space-y-4">
      <PageHeader title="Policy Center" breadcrumb="Policy Center" />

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
          <div className="flex-1 min-w-[200px]">
            <label className={labelCls} htmlFor="q">Search</label>
            <input id="q" name="q" defaultValue={q} placeholder="Search policies" className={inputCls} />
          </div>
          <button type="submit" className={btnPrimary}>Filter</button>
        </form>
        <p className="text-xs text-slate-500 mt-3">
          {rows.length} {rows.length === 1 ? "policy" : "policies"}. Gender, Designation, Employment Type,
          Signature Required, Acknowledged and Employee Action are not stored in the policies table, so they
          show &quot;—&quot;.
        </p>
      </Card>

      {rows.length === 0 ? (
        <Card>
          <EmptyState text="No policies found." />
        </Card>
      ) : (
        <DataTableShell>
          <table className="w-full min-w-[1200px] text-left text-[13px]">
            <thead>
              <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-3 font-semibold">#</th>
                <th className="px-3 py-3 font-semibold">Policy Title</th>
                <th className="px-3 py-3 font-semibold">Published Date</th>
                <th className="px-3 py-3 font-semibold">Gender</th>
                <th className="px-3 py-3 font-semibold">Department</th>
                <th className="px-3 py-3 font-semibold">Designation</th>
                <th className="px-3 py-3 font-semibold">Employment Type</th>
                <th className="px-3 py-3 font-semibold">Employee Signature Required</th>
                <th className="px-3 py-3 font-semibold">Acknowledged</th>
                <th className="px-3 py-3 font-semibold">Employee Action</th>
                <th className="px-3 py-3 font-semibold">Status</th>
                <th className="px-3 py-3 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p, i) => (
                <tr key={p.id} className="border-t border-slate-100 hover:bg-slate-50">
                  <td className="px-3 py-3 text-slate-500">{i + 1}</td>
                  <td className="px-3 py-3 font-semibold">{p.title}</td>
                  <td className="px-3 py-3 whitespace-nowrap">{formatDate(p.published_at ?? p.created_at)}</td>
                  <td className="px-3 py-3">—</td>
                  <td className="px-3 py-3">{p.departments || "—"}</td>
                  <td className="px-3 py-3">—</td>
                  <td className="px-3 py-3">—</td>
                  <td className="px-3 py-3">—</td>
                  <td className="px-3 py-3">—</td>
                  <td className="px-3 py-3">—</td>
                  <td className="px-3 py-3">
                    <Pill tone="green">Published</Pill>
                  </td>
                  <td className="px-3 py-3">
                    <Link href={`/policies/${p.id}`} className="font-semibold text-blue-600 hover:underline">
                      View
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      )}

      <p className="text-xs text-slate-500">Showing 1 to {rows.length} of {rows.length} entries.</p>
    </div>
  );
}
