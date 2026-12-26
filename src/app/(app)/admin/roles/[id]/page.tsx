import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { MODULES, requirePermission, type PermissionAction, type PermissionMatrix } from "@/lib/roles";
import { getRoleWithPermissions, listRolesWithCounts } from "@/lib/roles-data";
import { BackLink, Card, EmptyState, PageTitle, Pill, inputCls, labelCls } from "@/components/ui";
import { btnBlue, btnGhostSmall } from "../../../support-desk/en-format";
import { deleteRole, saveRole } from "../actions";

export const dynamic = "force-dynamic";

const ACTIONS: PermissionAction[] = ["view", "create", "edit", "delete"];
const ACTION_LABELS: Record<PermissionAction, string> = {
  view: "View",
  create: "Create",
  edit: "Edit",
  delete: "Delete",
};

function MatrixTable({ matrix, readOnly }: { matrix: PermissionMatrix; readOnly: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-slate-500 border-b">
            <th className="py-2 pr-2 font-semibold">Module</th>
            {ACTIONS.map((a) => (
              <th key={a} className="py-2 pr-2 font-semibold text-center">
                {ACTION_LABELS[a]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {MODULES.map((m) => (
            <tr key={m.id} className="border-b last:border-0">
              <td className="py-2 pr-2 font-semibold">{m.label}</td>
              {ACTIONS.map((a) => (
                <td key={a} className="py-2 pr-2 text-center">
                  <input
                    type="checkbox"
                    name={`perm:${m.id}:${a}`}
                    defaultChecked={matrix[m.id][a]}
                    disabled={readOnly}
                    className="h-4 w-4 accent-blue-600 disabled:opacity-60"
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function EditRolePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  await requirePermission(session, "roles_access", "view");
  const { id } = await params;
  const query = await searchParams;
  const error = query.error;

  const detail = await getRoleWithPermissions(id);
  if (!detail) notFound();
  const isBuiltin =
    "is_builtin" in detail.role ? detail.role.is_builtin : detail.role.builtin;
  const roleId = "id" in detail.role ? detail.role.id : detail.role.key;

  // Other roles, for reassigning members before a delete.
  const allRoles = isBuiltin ? [] : await listRolesWithCounts();
  const reassignTargets = allRoles.filter((r) => r.id !== roleId);

  return (
    <div className="space-y-4">
      <PageTitle
        title={`Edit Role — ${detail.role.name}`}
        subtitle={isBuiltin ? "Built-in role (system default)." : "Custom role."}
        action={
          isBuiltin ? <Pill tone="blue">Built-in</Pill> : <Pill tone="green">Custom</Pill>
        }
      />
      <BackLink href="/admin/roles" label="Roles & Access" />

      {error && (
        <Card className="border-red-200 bg-red-50">
          <p className="text-sm font-semibold text-red-700">{error}</p>
        </Card>
      )}

      <form action={saveRole}>
        <input type="hidden" name="roleId" value={roleId} />
        <Card>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="name" className={labelCls}>
                Role name
              </label>
              <input
                id="name"
                name="name"
                required
                defaultValue={detail.role.name}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="description" className={labelCls}>
                Description
              </label>
              <input
                id="description"
                name="description"
                defaultValue={detail.role.description}
                className={inputCls}
              />
            </div>
          </div>
          <p className="text-xs text-slate-500 mt-3">
            {detail.member_count} member{detail.member_count === 1 ? "" : "s"} on this role.
          </p>
        </Card>

        <Card className="mt-4">
          <h2 className="font-bold mb-3">Permissions</h2>
          {isBuiltin && (
            <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-3">
              Built-in role — permissions are system defaults. Create a custom role to change them.
            </p>
          )}
          <MatrixTable matrix={detail.matrix} readOnly={isBuiltin} />
          <div className="mt-4">
            <button type="submit" className={btnBlue}>
              Save Changes
            </button>
          </div>
        </Card>
      </form>

      {detail.members.length > 0 && (
        <Card>
          <h2 className="font-bold mb-3">Members ({detail.member_count})</h2>
          <ul className="text-sm space-y-1.5">
            {detail.members.map((m) => (
              <li key={m.id} className="flex justify-between gap-2">
                <span className="font-semibold">{m.full_name}</span>
                <span className="text-slate-500">{m.email}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <h2 className="font-bold mb-2 text-red-700">Delete Role</h2>
        {isBuiltin ? (
          <p className="text-sm text-slate-600">
            Built-in roles cannot be deleted — they are system defaults.
          </p>
        ) : (
          <form action={deleteRole}>
            <input type="hidden" name="roleId" value={roleId} />
            {detail.member_count > 0 ? (
              <>
                <p className="text-sm text-slate-600 mb-3">
                  This role has {detail.member_count} member{detail.member_count === 1 ? "" : "s"}.
                  Choose a role to reassign them to before deleting.
                </p>
                <label htmlFor="reassignTo" className={labelCls}>
                  Reassign members to
                </label>
                <select id="reassignTo" name="reassignTo" required className={`${inputCls} mb-3`}>
                  <option value="">Select a role…</option>
                  {reassignTargets.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                      {r.builtin ? " (Built-in)" : ""}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <p className="text-sm text-slate-600 mb-3">
                This role has no members and can be deleted right away.
              </p>
            )}
            <button
              type="submit"
              className={`${btnGhostSmall} text-red-600 border-red-200`}
            >
              Delete Role
            </button>
          </form>
        )}
      </Card>
    </div>
  );
}
