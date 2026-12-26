import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { requirePermission, type PermissionMatrix } from "@/lib/roles";
import { listRolesWithCounts, rolesTablesAvailable } from "@/lib/roles-data";
import { BackLink, Card, EmptyState, PageTitle, Pill } from "@/components/ui";
import { btnBlue, btnGhostSmall } from "../../support-desk/en-format";
import { deleteRole } from "./actions";

export const dynamic = "force-dynamic";

/** "Full access" for an all-true matrix, else "View 12 · Create 8 · Edit 8". */
function summarizeMatrix(matrix: PermissionMatrix): string {
  const counts = { view: 0, create: 0, edit: 0, delete: 0 };
  let total = 0;
  let granted = 0;
  for (const m of Object.values(matrix)) {
    total++;
    if (m.view) counts.view++;
    if (m.create) counts.create++;
    if (m.edit) counts.edit++;
    if (m.delete) counts.delete++;
    if (m.view && m.create && m.edit && m.delete) granted++;
  }
  if (granted === total) return "Full access";
  const parts: string[] = [];
  if (counts.view) parts.push(`View ${counts.view}`);
  if (counts.create) parts.push(`Create ${counts.create}`);
  if (counts.edit) parts.push(`Edit ${counts.edit}`);
  if (counts.delete) parts.push(`Delete ${counts.delete}`);
  return parts.length ? parts.join(" · ") : "No access";
}

export default async function RolesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  await requirePermission(session, "roles_access", "view");
  const params = await searchParams;
  const error = params.error;
  const tablesLive = await rolesTablesAvailable();
  const roles = await listRolesWithCounts();

  return (
    <div className="space-y-4">
      <PageTitle
        title="Roles & Access"
        subtitle="Who can open and change each part of the admission desk."
        action={
          <span className="flex gap-2">
            <Link href="/admin/employees" className={btnGhostSmall}>
              Employees
            </Link>
            <Link
              href="/admin/roles/new"
              className={tablesLive ? btnBlue : `${btnBlue} opacity-50 pointer-events-none`}
              aria-disabled={!tablesLive}
            >
              Create Role
            </Link>
          </span>
        }
      />
      <BackLink href="/settings" label="Settings" />

      {error && (
        <Card className="border-red-200 bg-red-50">
          <p className="text-sm font-semibold text-red-700">{error}</p>
        </Card>
      )}

      {!tablesLive && (
        <Card className="border-amber-200 bg-amber-50">
          <p className="text-sm font-semibold text-amber-800">Custom roles are not available yet</p>
          <p className="text-sm text-amber-700 mt-1">
            Custom roles need the database migration (supabase/migrations/20261226-roles-access.sql) — it has not
            been run yet, so only the 5 built-in roles are available.
          </p>
        </Card>
      )}

      <Card>
        {roles.length === 0 ? (
          <EmptyState text="No roles found." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-500 border-b">
                  <th className="py-2 pr-2 font-semibold">Role</th>
                  <th className="py-2 pr-2 font-semibold">Description</th>
                  <th className="py-2 pr-2 font-semibold">Type</th>
                  <th className="py-2 pr-2 font-semibold">Members</th>
                  <th className="py-2 pr-2 font-semibold">Permissions</th>
                  <th className="py-2 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {roles.map((r) => {
                  return (
                    <tr key={r.id} className="border-b last:border-0">
                      <td className="py-2.5 pr-2 font-semibold">{r.name}</td>
                      <td className="py-2.5 pr-2 text-slate-600">{r.description || "—"}</td>
                      <td className="py-2.5 pr-2">
                        {r.builtin ? <Pill tone="blue">Built-in</Pill> : <Pill tone="green">Custom</Pill>}
                      </td>
                      <td className="py-2.5 pr-2">{r.member_count}</td>
                      <td className="py-2.5 pr-2 text-slate-600">{summarizeMatrix(r.matrix)}</td>
                      <td className="py-2.5">
                        <span className="flex gap-2">
                          <Link href={`/admin/roles/${r.id}`} className={btnGhostSmall}>
                            Edit
                          </Link>
                          {r.builtin ? (
                            <button
                              type="button"
                              disabled
                              title="Built-in roles cannot be deleted"
                              className={`${btnGhostSmall} opacity-50 cursor-not-allowed`}
                            >
                              Delete
                            </button>
                          ) : (
                            <form action={deleteRole}>
                              <input type="hidden" name="roleId" value={r.id} />
                              <button
                                type="submit"
                                title={r.member_count > 0 ? "This role has members — reassign them from the edit page first" : "Delete this role"}
                                className={`${btnGhostSmall} text-red-600 border-red-200`}
                              >
                                Delete
                              </button>
                            </form>
                          )}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-slate-500 mt-3">
          Built-in roles are the system defaults — their permissions cannot be changed. Create a custom role to
          define a different set of permissions.
        </p>
      </Card>
    </div>
  );
}
