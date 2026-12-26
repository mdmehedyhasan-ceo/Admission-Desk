import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, DataTableShell, EmptyState, inputCls, btnPrimary, btnGhost } from "@/components/ui";

export const dynamic = "force-dynamic";

/**
 * Employees Mapping — DataBrandix parity layout.
 * No biometric mapping table exists in this CRM yet
 * (no biometric_employee_mappings table), so the list is an honest empty state.
 */
export default async function BiometricMappingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const tab = params.tab === "inactive" ? "inactive" : params.tab === "all" ? "all" : "active";
  const q = params.q ?? "";

  const tabHref = (t: string) => {
    const sp = new URLSearchParams();
    sp.set("tab", t);
    if (q) sp.set("q", q);
    return `/biometric/mapping?${sp.toString()}`;
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Employees Mapping"
        breadcrumb="Biometric • Employees Mapping"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btnGhost}>Refresh Employees List</button>
            <button type="button" className={btnGhost}>Fetch All Biometric Data</button>
          </div>
        }
      />

      <Card>
        <h2 className="font-bold text-slate-900">How mapping works</h2>
        <p className="text-sm text-slate-600 mt-1">
          Map each employee to a Biometric User ID on the device so attendance punches can be matched to the
          right person. An employee is Configured once a Biometric User ID is set and a fingerprint is registered.
          No biometric mapping data is stored in this CRM yet — there is no biometric_employee_mappings table.
        </p>
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            {(["active", "inactive", "all"] as const).map((t) => (
              <Link
                key={t}
                href={tabHref(t)}
                className={`text-sm font-semibold rounded-full px-3 py-1.5 ${tab === t ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700"}`}
              >
                {t === "active" ? "Active Employees" : t === "inactive" ? "Inactive Employees" : "All Employees"}
              </Link>
            ))}
          </div>
          <form method="get" className="flex gap-2">
            <input type="hidden" name="tab" value={tab} />
            <input name="q" defaultValue={q} placeholder="Search employees" className={inputCls} />
            <button type="submit" className={btnPrimary}>Search</button>
          </form>
        </div>
      </Card>

      <DataTableShell>
        <table className="w-full min-w-[900px] text-left text-[13px]">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">Employee Details</th>
              <th className="px-3 py-3 font-semibold">Employee ID</th>
              <th className="px-3 py-3 font-semibold">Biometric User ID</th>
              <th className="px-3 py-3 font-semibold">Status</th>
              <th className="px-3 py-3 font-semibold">Action</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td colSpan={5} className="px-3 py-3">
                <EmptyState text="No employees found." />
              </td>
            </tr>
          </tbody>
        </table>
      </DataTableShell>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btnPrimary}>Save</button>
        <button type="button" className={btnGhost}>Cancel</button>
      </div>

      <p className="text-xs text-slate-500">Showing 0 to 0 of 0 entries.</p>
    </div>
  );
}
