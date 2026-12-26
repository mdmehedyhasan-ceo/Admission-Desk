import { requireUser } from "@/lib/auth";
import { requirePermission, BUILTIN_ROLES, BUILTIN_ROLE_KEYS } from "@/lib/roles";
import { ROLE_LABELS } from "@/lib/constants";
import { createServerSupabase } from "@/lib/supabase/server";
import { PageTitle, Card, DataTableShell, Pill, EmptyState } from "@/components/ui";
import { formatDate } from "@/lib/format";
import RoleForm, { type RoleOption } from "./role-form";

export const dynamic = "force-dynamic";

/**
 * Employees — Super Admin only.
 *
 * Lists every profile with their effective role (a custom role name when
 * profiles.role_id is set, otherwise the built-in role label) and lets the
 * Super Admin change roles from the dropdown. Registration approval is
 * untouched here — approvals still happen from the Panel, exactly as before.
 */
export default async function AdminEmployeesPage() {
  const session = await requireUser();
  await requirePermission(session, "roles_access", "view");

  const supabase = await createServerSupabase();
  const { data: employees } = await supabase
    .from("profiles")
    .select("*")
    .order("created_at", { ascending: true });

  // Custom roles, when the Roles & Access migration is live. On any error
  // (tables do not exist yet) we fall back to built-in roles only.
  let customRoles: { id: string; key: string; name: string }[] = [];
  try {
    const { data, error } = await supabase
      .from("roles")
      .select("id, key, name")
      .order("name", { ascending: true });
    if (!error && data) customRoles = data as { id: string; key: string; name: string }[];
  } catch {
    customRoles = [];
  }
  const customById = new Map(customRoles.map((r) => [r.id, r]));

  const roleOptions: RoleOption[] = [
    ...BUILTIN_ROLE_KEYS.map((key) => ({
      value: key,
      label: BUILTIN_ROLES[key].name,
    })),
    ...customRoles.map((r) => ({ value: r.id, label: `${r.name} (custom)` })),
  ];

  const rows = (employees ?? []) as Record<string, unknown>[];

  return (
    <div className="space-y-4">
      <PageTitle
        title="Employees"
        subtitle="All users and their roles. Only the Super Admin can change roles here."
      />

      {customRoles.length === 0 && (
        <Card>
          <p className="text-sm text-slate-600">
            Custom roles are not available yet — the Roles &amp; Access migration has not been run,
            so only the four built-in roles can be assigned. The built-in roles work as normal.
          </p>
        </Card>
      )}

      <Card>
        {rows.length === 0 ? (
          <EmptyState text="No employees found. New users appear here after they register." />
        ) : (
          <DataTableShell>
            <table className="w-full text-left">
              <thead>
                <tr className="text-slate-500 border-b border-slate-200 bg-slate-50">
                  <th className="py-2.5 px-3 font-semibold">Employee ID</th>
                  <th className="py-2.5 px-3 font-semibold">Name</th>
                  <th className="py-2.5 px-3 font-semibold">Email</th>
                  <th className="py-2.5 px-3 font-semibold">Designation / Department</th>
                  <th className="py-2.5 px-3 font-semibold">Current role</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold">Joined</th>
                  <th className="py-2.5 px-3 font-semibold">Change role</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const id = String(row.id ?? "");
                  const roleId = (row as { role_id?: string | null }).role_id ?? null;
                  const custom = roleId ? customById.get(roleId) : undefined;
                  const builtinKey = String(row.role ?? "officer");
                  const effectiveName = custom
                    ? custom.name
                    : (ROLE_LABELS[builtinKey] ?? builtinKey);
                  const currentValue = custom ? custom.id : builtinKey;
                  const approved = row.approved === true;
                  const employeeCode = (row as { employee_code?: string | null })
                    .employee_code ?? null;
                  const designation = String(row.designation ?? "").trim();
                  const department = String(row.department ?? "").trim();
                  return (
                    <tr key={id} className="border-b border-slate-100 last:border-0">
                      <td className="py-2.5 px-3 font-semibold text-slate-900">
                        {employeeCode || "—"}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">
                        {String(row.full_name ?? "—")}
                        {id === session.authId && (
                          <span className="ml-2 text-xs font-normal text-slate-500">(you)</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{String(row.email ?? "—")}</td>
                      <td className="py-2.5 px-3 text-slate-700">
                        {designation || "—"}
                        {department && (
                          <span className="block text-xs text-slate-500">{department}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <Pill tone={custom ? "purple" : "blue"}>{effectiveName}</Pill>
                        {custom && (
                          <span className="block text-xs text-slate-500 mt-0.5">
                            Custom role
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        {approved ? (
                          <Pill tone="green">Approved</Pill>
                        ) : (
                          <Pill tone="amber">Pending approval</Pill>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">
                        {formatDate(String(row.created_at ?? ""))}
                      </td>
                      <td className="py-2.5 px-3">
                        <RoleForm
                          employeeId={id}
                          employeeName={String(row.full_name ?? "")}
                          currentValue={currentValue}
                          options={roleOptions}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </DataTableShell>
        )}
        <p className="text-xs text-slate-500 mt-3">
          Changing a role takes effect immediately. A custom role keeps Admission Officer as its
          built-in fallback. Registration approvals are managed from the Panel, not from this page.
        </p>
      </Card>
    </div>
  );
}
