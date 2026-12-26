import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, EmptyState, inputCls, labelCls, btnPrimary, btnGhost } from "@/components/ui";
import { createDepartment, updateDepartment, deleteDepartment } from "./actions";

export const dynamic = "force-dynamic";

interface Department {
  id: string;
  name: string;
  parent_department_id: string | null;
  is_active: boolean;
}

/**
 * Departments (DataBrandix /account/departments). Previously a read-only
 * static list of the 13 departments from the deep dive; now reads and
 * writes the `departments` table (lead-admin migration). The 13 recorded
 * departments are shown as a reference below the live table until the
 * migration runs and the table is filled.
 */
const RECORDED_DEPARTMENTS = [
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

export default async function DepartmentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const editId = params.edit ?? "";
  const deleteId = params.delete ?? "";
  const isSuperAdmin = session.profile?.role === "super_admin";
  const supabase = await createServerSupabase();

  const { data } = await supabase
    .from("departments")
    .select("id, name, parent_department_id, is_active")
    .order("name", { ascending: true })
    .limit(200);
  const departments = (data ?? []) as Department[];
  const byId = new Map(departments.map((d) => [d.id, d.name]));
  const editing = departments.find((d) => d.id === editId);
  const deleting = departments.find((d) => d.id === deleteId);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Departments"
        breadcrumb="HR • Departments"
        actions={
          isSuperAdmin ? (
            <Link href="/hr/departments?add=1" className={btnPrimary}>
              Add Department
            </Link>
          ) : undefined
        }
      />

      <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
        Departments are stored in the departments table. Only a Super Admin
        can add, edit or delete a department. Until the lead-admin migration
        runs, this table is empty — the 13 departments recorded in DataBrandix
        are listed below as a reference, not as live data.
      </div>

      {params.add === "1" && isSuperAdmin && (
        <Card>
          <h2 className="font-bold mb-3">Add Department</h2>
          <form action={createDepartment} className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls} htmlFor="dept-name">Department name</label>
              <input id="dept-name" name="name" required className={inputCls} placeholder="e.g. Admission" />
            </div>
            <div>
              <label className={labelCls} htmlFor="dept-parent">Parent Department</label>
              <select id="dept-parent" name="parent_department_id" defaultValue="" className={inputCls}>
                <option value="">None (top-level department)</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2 flex gap-2">
              <button type="submit" className={btnPrimary}>Save Department</button>
              <Link href="/hr/departments" className={btnGhost}>Cancel</Link>
            </div>
          </form>
        </Card>
      )}

      {editing && isSuperAdmin && (
        <Card>
          <h2 className="font-bold mb-3">Edit Department</h2>
          <form action={updateDepartment} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="id" value={editing.id} />
            <div>
              <label className={labelCls} htmlFor="edit-dept-name">Department name</label>
              <input id="edit-dept-name" name="name" required defaultValue={editing.name} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="edit-dept-parent">Parent Department</label>
              <select id="edit-dept-parent" name="parent_department_id" defaultValue={editing.parent_department_id ?? ""} className={inputCls}>
                <option value="">None (top-level department)</option>
                {departments.filter((d) => d.id !== editing.id).map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="edit-dept-active">Status</label>
              <select id="edit-dept-active" name="is_active" defaultValue={editing.is_active ? "true" : "false"} className={inputCls}>
                <option value="true">Active</option>
                <option value="false">Inactive</option>
              </select>
            </div>
            <div className="sm:col-span-2 flex gap-2">
              <button type="submit" className={btnPrimary}>Save Changes</button>
              <Link href="/hr/departments" className={btnGhost}>Cancel</Link>
            </div>
          </form>
        </Card>
      )}

      {deleting && isSuperAdmin && (
        <Card>
          <h2 className="font-bold mb-2">Delete Department</h2>
          <p className="text-sm text-slate-600">
            Delete the department “{deleting.name}”? Sub-departments keep
            their records with no parent afterwards.
          </p>
          <form action={deleteDepartment} className="flex gap-2 mt-3">
            <input type="hidden" name="id" value={deleting.id} />
            <button type="submit" className="inline-block bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg px-4 py-2.5 text-center">
              Delete
            </button>
            <Link href="/hr/departments" className={btnGhost}>Cancel</Link>
          </form>
        </Card>
      )}

      <Card className="p-0 overflow-hidden">
        {departments.length === 0 ? (
          <EmptyState text="No departments yet — the departments table is empty." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-[13px]">
              <thead>
                <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-3 font-semibold">#</th>
                  <th className="px-3 py-3 font-semibold">Name</th>
                  <th className="px-3 py-3 font-semibold">Parent Department</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                  <th className="px-3 py-3 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody>
                {departments.map((d, i) => (
                  <tr key={d.id} className="border-t border-slate-100 hover:bg-slate-50">
                    <td className="px-3 py-3 text-slate-500">{i + 1}</td>
                    <td className="px-3 py-3 font-semibold text-slate-900">{d.name}</td>
                    <td className="px-3 py-3 text-slate-500">
                      {d.parent_department_id ? (byId.get(d.parent_department_id) ?? "—") : "—"}
                    </td>
                    <td className="px-3 py-3">
                      <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${d.is_active ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                        {d.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      {isSuperAdmin ? (
                        <span className="flex gap-3 text-sm font-semibold">
                          <Link href={`/hr/departments?edit=${d.id}`} className="text-blue-600">Edit</Link>
                          <Link href={`/hr/departments?delete=${d.id}`} className="text-red-600">Delete</Link>
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <p className="text-sm text-slate-500">
        Showing {departments.length} of {departments.length} entries
      </p>

      <Card>
        <h2 className="font-bold mb-2">Departments recorded in DataBrandix (reference)</h2>
        <p className="text-sm text-slate-600 mb-3">
          The 13 departments from the DataBrandix deep dive, all with Parent
          Department “—”. These are reference values only — add them to the
          table above once the migration has run.
        </p>
        <div className="flex flex-wrap gap-2">
          {RECORDED_DEPARTMENTS.map((name) => (
            <span key={name} className="inline-block rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
              {name}
            </span>
          ))}
        </div>
      </Card>
    </div>
  );
}
