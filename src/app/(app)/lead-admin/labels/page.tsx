import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { PageHeader, Card, EmptyState, inputCls, labelCls, btnPrimary, btnGhost } from "@/components/ui";
import { createLeadLabel, updateLeadLabel, deleteLeadLabel } from "../actions";

export const dynamic = "force-dynamic";

interface LeadLabel {
  id: string;
  name: string;
  colour: string;
  is_active: boolean;
}

/**
 * Lead Label — DataBrandix returned 404 for this option, so no label list
 * was observable. Labels are named, coloured tags for leads.
 * Working version of the /leads/labels stub — that stub is left untouched.
 */
export default async function LeadLabelsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireRole(["super_admin", "coordinator"]);
  const params = await searchParams;
  const editId = params.edit ?? "";
  const deleteId = params.delete ?? "";
  const isSuperAdmin = session.profile?.role === "super_admin";
  const supabase = await createServerSupabase();

  const { data } = await supabase
    .from("lead_labels")
    .select("id, name, colour, is_active")
    .order("name", { ascending: true })
    .limit(200);
  const labels = (data ?? []) as LeadLabel[];
  const editing = labels.find((l) => l.id === editId);
  const deleting = labels.find((l) => l.id === deleteId);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Lead Labels"
        breadcrumb="Lead Admin • Lead Labels"
        actions={
          isSuperAdmin ? (
            <Link href="/lead-admin/labels?add=1" className={btnPrimary}>
              Add Lead Label
            </Link>
          ) : undefined
        }
      />

      <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
        Coloured labels for tagging leads. Only a Super Admin can add, edit or
        delete a label. Until the lead-admin migration runs, this list is empty
        — no labels are invented here.
      </div>

      {params.add === "1" && isSuperAdmin && (
        <Card>
          <h2 className="font-bold mb-3">Add Lead Label</h2>
          <form action={createLeadLabel} className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls} htmlFor="label-name">Label name</label>
              <input id="label-name" name="name" required className={inputCls} placeholder="e.g. Priority" />
            </div>
            <div>
              <label className={labelCls} htmlFor="label-colour">Colour</label>
              <input id="label-colour" name="colour" type="color" defaultValue="#2563EB" className="h-11 w-20 rounded-lg border border-slate-300 bg-white px-1" />
            </div>
            <div className="sm:col-span-2 flex gap-2">
              <button type="submit" className={btnPrimary}>Save Label</button>
              <Link href="/lead-admin/labels" className={btnGhost}>Cancel</Link>
            </div>
          </form>
        </Card>
      )}

      {editing && isSuperAdmin && (
        <Card>
          <h2 className="font-bold mb-3">Edit Lead Label</h2>
          <form action={updateLeadLabel} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="id" value={editing.id} />
            <div>
              <label className={labelCls} htmlFor="edit-label-name">Label name</label>
              <input id="edit-label-name" name="name" required defaultValue={editing.name} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="edit-label-colour">Colour</label>
              <input id="edit-label-colour" name="colour" type="color" defaultValue={editing.colour} className="h-11 w-20 rounded-lg border border-slate-300 bg-white px-1" />
            </div>
            <div>
              <label className={labelCls} htmlFor="edit-label-active">Status</label>
              <select id="edit-label-active" name="is_active" defaultValue={editing.is_active ? "true" : "false"} className={inputCls}>
                <option value="true">Active</option>
                <option value="false">Inactive</option>
              </select>
            </div>
            <div className="sm:col-span-2 flex gap-2">
              <button type="submit" className={btnPrimary}>Save Changes</button>
              <Link href="/lead-admin/labels" className={btnGhost}>Cancel</Link>
            </div>
          </form>
        </Card>
      )}

      {deleting && isSuperAdmin && (
        <Card>
          <h2 className="font-bold mb-2">Delete Lead Label</h2>
          <p className="text-sm text-slate-600">
            Delete the label “{deleting.name}”? The label definition is
            removed; leads are not deleted.
          </p>
          <form action={deleteLeadLabel} className="flex gap-2 mt-3">
            <input type="hidden" name="id" value={deleting.id} />
            <button type="submit" className="inline-block bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg px-4 py-2.5 text-center">
              Delete
            </button>
            <Link href="/lead-admin/labels" className={btnGhost}>Cancel</Link>
          </form>
        </Card>
      )}

      <Card className="p-0 overflow-hidden">
        {labels.length === 0 ? (
          <EmptyState text="No lead labels yet." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-[13px]">
              <thead>
                <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-3 font-semibold">#</th>
                  <th className="px-3 py-3 font-semibold">Label</th>
                  <th className="px-3 py-3 font-semibold">Colour</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                  <th className="px-3 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {labels.map((l, i) => (
                  <tr key={l.id} className="border-t border-slate-100 hover:bg-slate-50">
                    <td className="px-3 py-3 text-slate-500">{i + 1}</td>
                    <td className="px-3 py-3">
                      <span
                        className="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold"
                        style={{ backgroundColor: `${l.colour}1f`, color: l.colour }}
                      >
                        {l.name}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-slate-500">{l.colour}</td>
                    <td className="px-3 py-3">
                      <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${l.is_active ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                        {l.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      {isSuperAdmin ? (
                        <span className="flex gap-3 text-sm font-semibold">
                          <Link href={`/lead-admin/labels?edit=${l.id}`} className="text-blue-600">Edit</Link>
                          <Link href={`/lead-admin/labels?delete=${l.id}`} className="text-red-600">Delete</Link>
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
        Showing {labels.length} of {labels.length} entries
      </p>
    </div>
  );
}
