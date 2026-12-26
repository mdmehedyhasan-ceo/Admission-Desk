import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, DataTableShell, Pill, EmptyState } from "@/components/ui";

export const dynamic = "force-dynamic";

/** One row in the roster, normalised from either the directory or the fallback. */
type EmployeeRow = {
  key: string;
  employeeId: string;
  name: string | null;
  email: string | null;
  designation: string | null;
  department: string | null;
  reportingTo: string | null;
  status: string;
  databrandixId: string | null;
};

export default async function EmployeesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const supabase = await createServerSupabase();

  // 1) Employee directory (public.employees). The migration that creates this
  // table is proposal-only and has not been run yet, so this query is expected
  // to fail until then — see the fallback below.
  let directoryQuery = supabase
    .from("employees")
    .select(
      "id, employee_code, full_name, email, designation, department, reporting_to, databrandix_id, status, profile_id, created_at"
    )
    .order("employee_code", { ascending: true })
    .limit(50);
  if (q) {
    directoryQuery = directoryQuery.or(
      `full_name.ilike.%${q}%,email.ilike.%${q}%`
    );
  }
  const { data: directoryRows, error: directoryError } = await directoryQuery;

  let rows: EmployeeRow[] = [];
  let directoryReady = false;

  if (!directoryError && directoryRows) {
    directoryReady = true;
    rows = directoryRows.map((e) => ({
      key: e.id,
      employeeId: e.employee_code ?? "—",
      name: e.full_name,
      email: e.email,
      designation: e.designation,
      department: e.department,
      reportingTo: e.reporting_to,
      status: e.status ?? "Active",
      databrandixId: e.databrandix_id,
    }));
  } else {
    // 2) Pre-migration fallback: the directory table does not exist yet, so
    // show registered users from profiles exactly as before. No directory
    // rows are faked.
    let query = supabase
      .from("profiles")
      .select("id, full_name, email, mobile, role, designation, department, approved, created_at")
      .order("created_at", { ascending: true })
      .limit(50);
    if (q) query = query.ilike("full_name", `%${q}%`);
    const { data: profileRows } = await query;
    rows = (profileRows ?? []).map((e) => ({
      key: e.id,
      employeeId: e.id.slice(0, 8).toUpperCase(),
      name: e.full_name,
      email: e.email,
      designation: e.designation,
      department: e.department,
      reportingTo: null,
      status: e.approved ? "Active" : "Pending approval",
      databrandixId: null,
    }));
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Employees"
        breadcrumb="HR • Employees"
        actions={
          <form method="get" className="flex items-center gap-2">
            <input
              name="q"
              defaultValue={q}
              placeholder="Search by name or email"
              className="rounded-lg border border-slate-300 px-3 py-2 text-[13px] focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
            />
            <button type="submit" className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold rounded-lg px-4 py-2 text-[13px]">
              Search
            </button>
          </form>
        }
      />

      {!directoryReady && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 shadow-sm">
          <p className="text-sm text-amber-800">
            <span className="font-semibold">Employee directory migration not run yet.</span>{" "}
            This list shows registered users only. Directory rows will appear
            here once the migration is run.
          </p>
        </div>
      )}

      <Card>
        {rows.length === 0 ? (
          <EmptyState
            text={
              directoryReady
                ? "No employees found in the directory yet. Directory rows appear here once employees are added."
                : "No employees found. New users appear here after they register and are approved."
            }
          />
        ) : (
          <DataTableShell>
            <table className="w-full text-left">
              <thead>
                <tr className="text-slate-500 border-b border-slate-200 bg-slate-50">
                  <th className="py-2.5 px-3 font-semibold">Employee ID</th>
                  <th className="py-2.5 px-3 font-semibold">Name</th>
                  <th className="py-2.5 px-3 font-semibold">Email</th>
                  <th className="py-2.5 px-3 font-semibold">Designation</th>
                  <th className="py-2.5 px-3 font-semibold">Department</th>
                  <th className="py-2.5 px-3 font-semibold">Reporting To</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold">DataBrandix ID</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.key} className="border-b border-slate-100 last:border-0">
                    <td className="py-2.5 px-3 text-slate-500">{e.employeeId}</td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900">{e.name}</td>
                    <td className="py-2.5 px-3">{e.email}</td>
                    <td className="py-2.5 px-3">{e.designation}</td>
                    <td className="py-2.5 px-3">{e.department}</td>
                    <td className="py-2.5 px-3">{e.reportingTo ?? "—"}</td>
                    <td className="py-2.5 px-3">
                      <Pill
                        tone={
                          e.status === "Active"
                            ? "green"
                            : e.status === "Pending approval" || e.status === "Inactive"
                              ? "amber"
                              : "slate"
                        }
                      >
                        {e.status}
                      </Pill>
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">{e.databrandixId ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableShell>
        )}
      </Card>
      <p className="text-xs text-slate-500">
        {directoryReady
          ? `Showing ${rows.length} employees from the directory. Registered users appear here after approval; directory rows appear once the migration is run.`
          : `Showing ${rows.length} registered users. The employee directory migration has not been run yet — directory rows will appear here once it is run.`}
      </p>
    </div>
  );
}
