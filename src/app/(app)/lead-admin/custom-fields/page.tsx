import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { PageHeader, Card, EmptyState, inputCls, labelCls, btnPrimary, btnGhost } from "@/components/ui";
import { createCustomField, updateCustomField, deleteCustomField } from "../actions";

export const dynamic = "force-dynamic";

interface CustomField {
  id: string;
  name: string;
  entity: string;
  field_type: string;
  options: string[];
  is_required: boolean;
  is_active: boolean;
}

const FIELD_TYPE_LABELS: Record<string, string> = {
  text: "Text",
  textarea: "Long Text",
  number: "Number",
  date: "Date",
  dropdown: "Dropdown",
  checkbox: "Checkbox",
};

const ENTITY_LABELS: Record<string, string> = {
  lead: "Lead",
  admission: "Admission",
  contact: "Contact",
};

/**
 * Manage Custom Fields — DataBrandix returned 404 for this option, so no
 * field list was observable. This page provides the standard custom-field
 * attributes (name, entity, type, options, required) so fields can be
 * defined once the table exists.
 * Working version of the /leads/custom-fields stub — that stub is untouched.
 */
export default async function CustomFieldsPage({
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
    .from("custom_fields")
    .select("id, name, entity, field_type, options, is_required, is_active")
    .order("entity", { ascending: true })
    .order("name", { ascending: true })
    .limit(200);
  const fields = (data ?? []) as CustomField[];
  const editing = fields.find((f) => f.id === editId);
  const deleting = fields.find((f) => f.id === deleteId);

  const form = (field?: CustomField, action?: (formData: FormData) => Promise<void>) => (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      {field && <input type="hidden" name="id" value={field.id} />}
      <div>
        <label className={labelCls} htmlFor="cf-name">Field name</label>
        <input id="cf-name" name="name" required defaultValue={field?.name ?? ""} className={inputCls} placeholder="e.g. Guardian Occupation" />
      </div>
      <div>
        <label className={labelCls} htmlFor="cf-entity">Applies to</label>
        <select id="cf-entity" name="entity" defaultValue={field?.entity ?? "lead"} className={inputCls}>
          <option value="lead">Lead</option>
          <option value="admission">Admission</option>
          <option value="contact">Contact</option>
        </select>
      </div>
      <div>
        <label className={labelCls} htmlFor="cf-type">Field type</label>
        <select id="cf-type" name="field_type" defaultValue={field?.field_type ?? "text"} className={inputCls}>
          <option value="text">Text</option>
          <option value="textarea">Long Text</option>
          <option value="number">Number</option>
          <option value="date">Date</option>
          <option value="dropdown">Dropdown</option>
          <option value="checkbox">Checkbox</option>
        </select>
      </div>
      <div>
        <label className={labelCls} htmlFor="cf-options">Options (dropdown only, comma separated)</label>
        <input id="cf-options" name="options" defaultValue={field ? (field.options ?? []).join(", ") : ""} className={inputCls} placeholder="e.g. Yes, No" />
      </div>
      <div className="flex items-center gap-4">
        <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
          <input type="checkbox" name="is_required" value="true" defaultChecked={field?.is_required ?? false} />
          Required
        </label>
        {field && (
          <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
            <input type="checkbox" name="is_active" value="true" defaultChecked={field.is_active} />
            Active
          </label>
        )}
      </div>
      <div className="sm:col-span-2 flex gap-2">
        <button type="submit" className={btnPrimary}>{field ? "Save Changes" : "Save Field"}</button>
        <Link href="/lead-admin/custom-fields" className={btnGhost}>Cancel</Link>
      </div>
    </form>
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Manage Custom Fields"
        breadcrumb="Lead Admin • Custom Fields"
        actions={
          isSuperAdmin ? (
            <Link href="/lead-admin/custom-fields?add=1" className={btnPrimary}>
              Add Custom Field
            </Link>
          ) : undefined
        }
      />

      <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
        Extra fields that can be collected on leads, admissions and contacts.
        Only a Super Admin can add, edit or delete a field. Until the
        lead-admin migration runs, this list is empty — no fields are invented
        here.
      </div>

      {params.add === "1" && isSuperAdmin && (
        <Card>
          <h2 className="font-bold mb-3">Add Custom Field</h2>
          {form(undefined, createCustomField)}
        </Card>
      )}

      {editing && isSuperAdmin && (
        <Card>
          <h2 className="font-bold mb-3">Edit Custom Field</h2>
          {form(editing, updateCustomField)}
        </Card>
      )}

      {deleting && isSuperAdmin && (
        <Card>
          <h2 className="font-bold mb-2">Delete Custom Field</h2>
          <p className="text-sm text-slate-600">
            Delete the field “{deleting.name}”? Values already collected under
            this field are not stored in this table and are not removed by
            deleting the definition.
          </p>
          <form action={deleteCustomField} className="flex gap-2 mt-3">
            <input type="hidden" name="id" value={deleting.id} />
            <button type="submit" className="inline-block bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg px-4 py-2.5 text-center">
              Delete
            </button>
            <Link href="/lead-admin/custom-fields" className={btnGhost}>Cancel</Link>
          </form>
        </Card>
      )}

      <Card className="p-0 overflow-hidden">
        {fields.length === 0 ? (
          <EmptyState text="No custom fields yet." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-[13px]">
              <thead>
                <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-3 font-semibold">#</th>
                  <th className="px-3 py-3 font-semibold">Field Name</th>
                  <th className="px-3 py-3 font-semibold">Applies To</th>
                  <th className="px-3 py-3 font-semibold">Type</th>
                  <th className="px-3 py-3 font-semibold">Options</th>
                  <th className="px-3 py-3 font-semibold">Required</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                  <th className="px-3 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {fields.map((f, i) => (
                  <tr key={f.id} className="border-t border-slate-100 hover:bg-slate-50">
                    <td className="px-3 py-3 text-slate-500">{i + 1}</td>
                    <td className="px-3 py-3 font-semibold text-slate-900">{f.name}</td>
                    <td className="px-3 py-3">{ENTITY_LABELS[f.entity] ?? f.entity}</td>
                    <td className="px-3 py-3">{FIELD_TYPE_LABELS[f.field_type] ?? f.field_type}</td>
                    <td className="px-3 py-3 text-slate-500">{(f.options ?? []).join(", ") || "—"}</td>
                    <td className="px-3 py-3">{f.is_required ? "Yes" : "No"}</td>
                    <td className="px-3 py-3">
                      <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${f.is_active ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                        {f.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      {isSuperAdmin ? (
                        <span className="flex gap-3 text-sm font-semibold">
                          <Link href={`/lead-admin/custom-fields?edit=${f.id}`} className="text-blue-600">Edit</Link>
                          <Link href={`/lead-admin/custom-fields?delete=${f.id}`} className="text-red-600">Delete</Link>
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
        Showing {fields.length} of {fields.length} entries
      </p>
    </div>
  );
}
