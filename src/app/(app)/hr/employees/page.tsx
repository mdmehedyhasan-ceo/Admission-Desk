import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, DataTableShell, Pill, EmptyState } from "@/components/ui";
import { formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

const ROLE_LABELS: Record<string, string> = {
  super_admin: "Super Admin",
  coordinator: "Coordinator",
  officer: "Admission Officer",
  viewer: "Viewer",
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

  let query = supabase
    .from("profiles")
    .select("id, full_name, email, mobile, role, designation, department, approved, created_at")
    .order("created_at", { ascending: true })
    .limit(50);
  if (q) query = query.ilike("full_name", `%${q}%`);
  const { data: employees } = await query;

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
              placeholder="Search by name"
              className="rounded-lg border border-slate-300 px-3 py-2 text-[13px] focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
            />
            <button type="submit" className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold rounded-lg px-4 py-2 text-[13px]">
              Search
            </button>
          </form>
        }
      />

      <Card>
        {!employees || employees.length === 0 ? (
          <EmptyState text="No employees found. New users appear here after they register and are approved." />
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
                  <th className="py-2.5 px-3 font-semibold">Role</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold">Joined</th>
                </tr>
              </thead>
              <tbody>
                {employees.map((e) => (
                  <tr key={e.id} className="border-b border-slate-100 last:border-0">
                    <td className="py-2.5 px-3 text-slate-500">{e.id.slice(0, 8).toUpperCase()}</td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900">{e.full_name}</td>
                    <td className="py-2.5 px-3">{e.email}</td>
                    <td className="py-2.5 px-3">{e.designation}</td>
                    <td className="py-2.5 px-3">{e.department}</td>
                    <td className="py-2.5 px-3">{ROLE_LABELS[e.role] ?? e.role}</td>
                    <td className="py-2.5 px-3">
                      <Pill tone={e.approved ? "green" : "amber"}>
                        {e.approved ? "Active" : "Pending approval"}
                      </Pill>
                    </td>
                    <td className="py-2.5 px-3">{formatDate(e.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableShell>
        )}
      </Card>
      <p className="text-xs text-slate-500">
        Showing {employees?.length ?? 0} employees. New users register from the login page and appear here once approved by a Super Admin.
      </p>
    </div>
  );
}
