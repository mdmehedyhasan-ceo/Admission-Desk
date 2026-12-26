import { PageHeader, Card, DataTableShell } from "@/components/ui";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * Departments (DataBrandix /account/departments).
 * There is NO departments table in the schema, so this is a read-only list
 * of the 13 departments recorded in the deep-dive spec. Department
 * management needs a departments table before it can be added.
 */
const DEPARTMENTS = [
  "Telecommunication",
  "Public Relation",
  "Marketing",
  "Management",
  "Lead Management",
  "HR",
  "Development",
  "Customer Support Team/CST",
  "Agents Department",
  "Advisory",
  "Admission",
  "Admin",
  "Accounts",
];

export default async function DepartmentsPage() {
  await requireUser();

  return (
    <div className="space-y-4">
      <PageHeader title="Departments" breadcrumb="HR • Departments" />

      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        Departments are shown as a read-only list. There is no departments table
        in the database yet, so departments cannot be added, edited or deleted
        from this page.
      </div>

      <Card className="p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-[13px]">
            <thead>
              <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-3 font-semibold">#</th>
                <th className="px-3 py-3 font-semibold">Name</th>
                <th className="px-3 py-3 font-semibold">Parent Department</th>
                <th className="px-3 py-3 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody>
              {DEPARTMENTS.map((name, i) => (
                <tr key={name} className="border-t border-slate-100 hover:bg-slate-50">
                  <td className="px-3 py-3 text-slate-500">{i + 1}</td>
                  <td className="px-3 py-3 font-semibold text-slate-900">{name}</td>
                  <td className="px-3 py-3 text-slate-500">—</td>
                  <td className="px-3 py-3 text-slate-400">—</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <p className="text-sm text-slate-500">
        Showing 1 to {DEPARTMENTS.length} of {DEPARTMENTS.length} entries
      </p>
    </div>
  );
}
