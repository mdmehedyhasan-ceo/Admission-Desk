import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import {
  PageHeader,
  Card,
  DataTableShell,
  EmptyState,
  Pill,
  inputCls,
  labelCls,
  btnPrimary,
  btnGhost,
} from "@/components/ui";
import {
  loadFinanceTable,
  isFinanceAdmin,
  type FinanceSettingRow,
} from "../shared";
import { saveSetting, deleteSetting } from "./actions";

export const dynamic = "force-dynamic";

/**
 * Finance Settings — 404 in DataBrandix for the audited role, so no field
 * list was observable. Key/value settings (currency, tax, payment gateways,
 * …) stored in the `finance_settings` table (P1 migration, proposal-only).
 * No defaults are seeded — the Super Admin adds the settings the office
 * needs.
 */
export default async function FinanceSettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const editId = params.edit ?? "";
  const admin = isFinanceAdmin(session);

  const supabase = await createServerSupabase();
  const { rows: all, missing } = await loadFinanceTable<FinanceSettingRow>(
    supabase,
    "finance_settings"
  );
  const editRow = editId ? all.find((r) => r.id === editId) : undefined;
  const categories = [...new Set(all.map((r) => r.category).filter(Boolean))].sort();

  return (
    <div className="space-y-4">
      <PageHeader title="Finance Settings" breadcrumb="Finance • Finance Settings" />

      {missing && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          No finance settings yet. The finance tables are not set up in the
          database — the proposal migration
          (20261226-fullaccess-finance.sql) has not been run — so settings
          cannot be added or listed from this page yet.
        </div>
      )}
      {!admin && !missing && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          You can view finance settings. Only the Super Admin can add, edit or
          delete them.
        </div>
      )}

      {admin && !missing && (
        <Card>
          <h2 className="text-sm font-bold text-slate-900 mb-3">
            {editRow ? "Edit Setting" : "Add Setting"}
          </h2>
          <form action={saveSetting} className="grid gap-3 sm:grid-cols-4">
            {editRow && <input type="hidden" name="id" value={editRow.id} />}
            <label className={labelCls}>
              Key *
              <input name="key" required defaultValue={editRow?.key ?? ""} placeholder="e.g. currency" className={inputCls} />
            </label>
            <label className={labelCls}>
              Label
              <input name="label" defaultValue={editRow?.label ?? ""} placeholder="e.g. Currency" className={inputCls} />
            </label>
            <label className={labelCls}>
              Value *
              <input name="value" required defaultValue={editRow?.value ?? ""} placeholder="e.g. BDT" className={inputCls} />
            </label>
            <label className={labelCls}>
              Category
              <input name="category" defaultValue={editRow?.category ?? "general"} list="finance-setting-categories" className={inputCls} />
              <datalist id="finance-setting-categories">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </label>
            <div className="sm:col-span-4 flex gap-2">
              <button type="submit" className={btnPrimary}>
                {editRow ? "Save Changes" : "Add Setting"}
              </button>
              {editRow && (
                <a href="/finance/settings" className={btnGhost}>
                  Cancel
                </a>
              )}
            </div>
          </form>
          <p className="mt-3 text-xs text-slate-500">
            Suggested settings: currency (BDT), default payment gateway, tax
            rate, invoice prefix, receipt footer note. Saving a key that
            already exists updates its value.
          </p>
        </Card>
      )}

      <DataTableShell>
        <table className="w-full min-w-[700px] text-left text-[13px]">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">Key</th>
              <th className="px-3 py-3 font-semibold">Label</th>
              <th className="px-3 py-3 font-semibold">Value</th>
              <th className="px-3 py-3 font-semibold">Category</th>
              <th className="px-3 py-3 font-semibold">Action</th>
            </tr>
          </thead>
          <tbody>
            {all.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-3">
                  <EmptyState text="No finance settings yet. Add the first setting above." />
                </td>
              </tr>
            ) : (
              all.map((r) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="px-3 py-2.5 font-mono text-xs">{r.key}</td>
                  <td className="px-3 py-2.5">{r.label || "—"}</td>
                  <td className="px-3 py-2.5 font-semibold">{r.value}</td>
                  <td className="px-3 py-2.5">
                    <Pill tone="blue">{r.category}</Pill>
                  </td>
                  <td className="px-3 py-2.5">
                    {admin && (
                      <span className="flex flex-wrap items-center gap-2">
                        <a href={`/finance/settings?edit=${r.id}`} className="text-blue-600 font-semibold">
                          Edit
                        </a>
                        <form action={deleteSetting} className="inline">
                          <input type="hidden" name="id" value={r.id} />
                          <button type="submit" className="text-red-600 font-semibold">
                            Delete
                          </button>
                        </form>
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </DataTableShell>

      <p className="text-sm text-slate-500">Showing {all.length} entries</p>
    </div>
  );
}
