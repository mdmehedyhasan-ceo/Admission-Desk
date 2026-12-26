import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { PageHeader, Card, EmptyState, inputCls, labelCls, btnPrimary, btnGhost } from "@/components/ui";
import { createLeadSource, updateLeadSource, deleteLeadSource } from "../actions";

export const dynamic = "force-dynamic";

interface LeadSource {
  id: string;
  name: string;
  category: string;
  is_active: boolean;
  created_at: string;
}

/**
 * Lead Source — DataBrandix /account/admission-lead-settings, "Lead Source"
 * tab. Sources recorded in the deep dive: Web, Phone, Email, Referral,
 * Walk-in, Facebook, WhatsApp. Second card: Source Mapping
 * (Lead Source -> Source Category).
 * Working version of the /leads/sources stub — that stub is left untouched.
 */
export default async function LeadSourcesPage({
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
    .from("lead_sources")
    .select("id, name, category, is_active, created_at")
    .order("name", { ascending: true })
    .limit(200);
  const sources = (data ?? []) as LeadSource[];
  const editing = sources.find((s) => s.id === editId);
  const deleting = sources.find((s) => s.id === deleteId);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Lead Sources"
        breadcrumb="Lead Admin • Lead Sources"
        actions={
          isSuperAdmin ? (
            <Link href="/lead-admin/sources?add=1" className={btnPrimary}>
              Add Lead Source
            </Link>
          ) : undefined
        }
      />

      <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
        Lead sources and their source categories. Only a Super Admin can add,
        edit or delete a source. Until the lead-admin migration runs, this list
        is empty — no sources are invented here.
      </div>

      {params.add === "1" && isSuperAdmin && (
        <Card>
          <h2 className="font-bold mb-3">Add Lead Source</h2>
          <form action={createLeadSource} className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls} htmlFor="name">Source name</label>
              <input id="name" name="name" required className={inputCls} placeholder="e.g. Facebook" />
            </div>
            <div>
              <label className={labelCls} htmlFor="category">Source Category</label>
              <input id="category" name="category" className={inputCls} placeholder="e.g. Facebook (leave blank to use the source name)" />
            </div>
            <div className="sm:col-span-2 flex gap-2">
              <button type="submit" className={btnPrimary}>Save Source</button>
              <Link href="/lead-admin/sources" className={btnGhost}>Cancel</Link>
            </div>
          </form>
        </Card>
      )}

      {editing && isSuperAdmin && (
        <Card>
          <h2 className="font-bold mb-3">Edit Lead Source</h2>
          <form action={updateLeadSource} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="id" value={editing.id} />
            <div>
              <label className={labelCls} htmlFor="edit-name">Source name</label>
              <input id="edit-name" name="name" required defaultValue={editing.name} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="edit-category">Source Category</label>
              <input id="edit-category" name="category" defaultValue={editing.category} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="edit-active">Status</label>
              <select id="edit-active" name="is_active" defaultValue={editing.is_active ? "true" : "false"} className={inputCls}>
                <option value="true">Active</option>
                <option value="false">Inactive</option>
              </select>
            </div>
            <div className="sm:col-span-2 flex gap-2">
              <button type="submit" className={btnPrimary}>Save Changes</button>
              <Link href="/lead-admin/sources" className={btnGhost}>Cancel</Link>
            </div>
          </form>
        </Card>
      )}

      {deleting && isSuperAdmin && (
        <Card>
          <h2 className="font-bold mb-2">Delete Lead Source</h2>
          <p className="text-sm text-slate-600">
            Delete the source “{deleting.name}”? Leads already stored keep
            their own source value; only the source list entry is removed.
          </p>
          <form action={deleteLeadSource} className="flex gap-2 mt-3">
            <input type="hidden" name="id" value={deleting.id} />
            <button type="submit" className="inline-block bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg px-4 py-2.5 text-center">
              Delete
            </button>
            <Link href="/lead-admin/sources" className={btnGhost}>Cancel</Link>
          </form>
        </Card>
      )}

      <Card className="p-0 overflow-hidden">
        {sources.length === 0 ? (
          <EmptyState text="No lead sources yet." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-[13px]">
              <thead>
                <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-3 font-semibold">#</th>
                  <th className="px-3 py-3 font-semibold">Source</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                  <th className="px-3 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {sources.map((s, i) => (
                  <tr key={s.id} className="border-t border-slate-100 hover:bg-slate-50">
                    <td className="px-3 py-3 text-slate-500">{i + 1}</td>
                    <td className="px-3 py-3 font-semibold text-slate-900">{s.name}</td>
                    <td className="px-3 py-3">
                      <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${s.is_active ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                        {s.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      {isSuperAdmin ? (
                        <span className="flex gap-3 text-sm font-semibold">
                          <Link href={`/lead-admin/sources?edit=${s.id}`} className="text-blue-600">Edit</Link>
                          <Link href={`/lead-admin/sources?delete=${s.id}`} className="text-red-600">Delete</Link>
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

      <Card>
        <h2 className="font-bold mb-3">Source Mapping (Lead Source → Source Category)</h2>
        {sources.length === 0 ? (
          <EmptyState text="No source mappings yet — add a lead source first." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-500 border-b">
                  <th className="py-2 pr-2 font-semibold">Lead Source</th>
                  <th className="py-2 font-semibold">Source Category</th>
                </tr>
              </thead>
              <tbody>
                {sources.map((s) => (
                  <tr key={s.id} className="border-b last:border-0">
                    <td className="py-2.5 pr-2">{s.name}</td>
                    <td className="py-2.5">{s.category || s.name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-slate-500 mt-3">
          Note: the leads table only stores web, facebook, referral, walk-in
          and phone as source values. Sources such as Email and WhatsApp map to
          themselves here as display categories only.
        </p>
      </Card>

      <p className="text-sm text-slate-500">
        Showing {sources.length} of {sources.length} entries
      </p>
    </div>
  );
}
