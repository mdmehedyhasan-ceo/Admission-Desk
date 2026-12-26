import { requireUser } from "@/lib/auth";
import { MODULES, requirePermission, type PermissionAction, type PermissionMatrix } from "@/lib/roles";
import { blankMatrix } from "@/lib/roles-data";
import { BackLink, Card, PageTitle, inputCls, labelCls } from "@/components/ui";
import { btnBlue } from "../../../support-desk/en-format";
import { saveRole } from "../actions";

export const dynamic = "force-dynamic";

const ACTIONS: PermissionAction[] = ["view", "create", "edit", "delete"];
const ACTION_LABELS: Record<PermissionAction, string> = {
  view: "View",
  create: "Create",
  edit: "Edit",
  delete: "Delete",
};

/** Editable permission matrix table (rows = modules, columns = actions). */
function MatrixForm({ matrix }: { matrix: PermissionMatrix }) {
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
                    className="h-4 w-4 accent-blue-600"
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

export default async function NewRolePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  await requirePermission(session, "roles_access", "edit");
  const params = await searchParams;
  const error = params.error;

  return (
    <div className="space-y-4">
      <PageTitle title="Create Role" subtitle="Define a custom role and its permissions." />
      <BackLink href="/admin/roles" label="Roles & Access" />

      {error && (
        <Card className="border-red-200 bg-red-50">
          <p className="text-sm font-semibold text-red-700">{error}</p>
        </Card>
      )}

      <form action={saveRole}>
        <input type="hidden" name="roleId" value="" />
        <Card>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="name" className={labelCls}>
                Role name
              </label>
              <input id="name" name="name" required className={inputCls} placeholder="e.g. Team Lead" />
            </div>
            <div>
              <label htmlFor="description" className={labelCls}>
                Description
              </label>
              <input
                id="description"
                name="description"
                className={inputCls}
                placeholder="What this role is for"
              />
            </div>
          </div>
        </Card>

        <Card className="mt-4">
          <h2 className="font-bold mb-3">Permissions</h2>
          <p className="text-sm text-slate-600 mb-3">
            Tick what this role may do in each module. Unchecked means no access.
          </p>
          <MatrixForm matrix={blankMatrix()} />
          <div className="mt-4">
            <button type="submit" className={btnBlue}>
              Create Role
            </button>
          </div>
        </Card>
      </form>
    </div>
  );
}
