import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { formatMoney, formatDate } from "@/lib/format";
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
  statusTone,
  statusLabel,
  type InvoiceRow,
} from "../shared";
import { createInvoice, updateInvoice, setInvoiceStatus, deleteInvoice } from "./actions";

export const dynamic = "force-dynamic";

/**
 * Invoices — 403 in DataBrandix for the audited role, so no column list was
 * observable; columns follow the same conventions as Payments (number,
 * client, project, amount, dates, status). Reads/writes the `invoices`
 * table (P1 migration, proposal-only).
 */
export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const q = (params.q ?? "").trim().toLowerCase();
  const status = params.status ?? "";
  const editId = params.edit ?? "";
  const admin = isFinanceAdmin(session);

  const supabase = await createServerSupabase();
  const { rows: all, missing } = await loadFinanceTable<InvoiceRow>(supabase, "invoices");
  const filtered = all.filter((r) => {
    if (q && !`${r.invoice_number ?? ""} ${r.client} ${r.project}`.toLowerCase().includes(q)) return false;
    if (status && r.status !== status) return false;
    return true;
  });
  const editRow = editId ? all.find((r) => r.id === editId) : undefined;
  const total = filtered.reduce((s, r) => s + Number(r.amount || 0), 0);
  const unpaid = filtered
    .filter((r) => r.status !== "paid" && r.status !== "cancelled")
    .reduce((s, r) => s + Number(r.amount || 0), 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Invoices"
        breadcrumb="Finance • Invoices"
        actions={
          admin && !missing ? (
            <a href="/finance/invoices?new=1" className={btnPrimary}>
              Add Invoice
            </a>
          ) : undefined
        }
      />

      {missing && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          No invoice records yet. The finance tables are not set up in the
          database — the proposal migration
          (20261226-fullaccess-finance.sql) has not been run — so invoices
          cannot be added or listed from this page yet.
        </div>
      )}
      {!admin && !missing && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          You can view invoices. Only the Super Admin can add, edit or delete
          them.
        </div>
      )}

      <Card>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Search
            <input type="text" name="q" defaultValue={params.q ?? ""} placeholder="Invoice#, client or project" className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Status
            <select name="status" className={inputCls} defaultValue={status}>
              <option value="">All Status</option>
              <option value="draft">Draft</option>
              <option value="sent">Sent</option>
              <option value="paid">Paid</option>
              <option value="overdue">Overdue</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </label>
          <button type="submit" className={btnPrimary}>
            Filter
          </button>
        </form>
        <p className="mt-3 text-sm text-slate-600">
          Total (filtered): <strong className="text-slate-900">{formatMoney(total)}</strong>
          {" • "}Unpaid: <strong className="text-slate-900">{formatMoney(unpaid)}</strong>
        </p>
      </Card>

      {admin && !missing && (params.new === "1" || editRow) && (
        <Card>
          <h2 className="text-sm font-bold text-slate-900 mb-3">
            {editRow ? "Edit Invoice" : "Add Invoice"}
          </h2>
          <form action={editRow ? updateInvoice : createInvoice} className="grid gap-3 sm:grid-cols-3">
            {editRow && <input type="hidden" name="id" value={editRow.id} />}
            <label className={labelCls}>
              Invoice#
              <input name="invoice_number" defaultValue={editRow?.invoice_number ?? ""} placeholder="Auto-generated if blank" className={inputCls} />
            </label>
            <label className={labelCls}>
              Client *
              <input name="client" required defaultValue={editRow?.client ?? ""} className={inputCls} />
            </label>
            <label className={labelCls}>
              Project
              <input name="project" defaultValue={editRow?.project ?? ""} className={inputCls} />
            </label>
            <label className={labelCls}>
              Amount (৳) *
              <input name="amount" type="number" min="0" step="0.01" required defaultValue={editRow?.amount ?? ""} className={inputCls} />
            </label>
            <label className={labelCls}>
              Issued Date
              <input name="issued_date" type="date" defaultValue={editRow?.issued_date ?? ""} className={inputCls} />
            </label>
            <label className={labelCls}>
              Due Date
              <input name="due_date" type="date" defaultValue={editRow?.due_date ?? ""} className={inputCls} />
            </label>
            <label className={labelCls}>
              Status
              <select name="status" defaultValue={editRow?.status ?? "draft"} className={inputCls}>
                <option value="draft">Draft</option>
                <option value="sent">Sent</option>
                <option value="paid">Paid</option>
                <option value="overdue">Overdue</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </label>
            <label className={`${labelCls} sm:col-span-2`}>
              Notes
              <input name="notes" defaultValue={editRow?.notes ?? ""} className={inputCls} />
            </label>
            <div className="sm:col-span-3 flex gap-2">
              <button type="submit" className={btnPrimary}>
                {editRow ? "Save Changes" : "Add Invoice"}
              </button>
              <a href="/finance/invoices" className={btnGhost}>
                Cancel
              </a>
            </div>
          </form>
        </Card>
      )}

      <DataTableShell>
        <table className="w-full min-w-[900px] text-left text-[13px]">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">Id</th>
              <th className="px-3 py-3 font-semibold">Invoice#</th>
              <th className="px-3 py-3 font-semibold">Client</th>
              <th className="px-3 py-3 font-semibold">Project</th>
              <th className="px-3 py-3 font-semibold">Amount</th>
              <th className="px-3 py-3 font-semibold">Issued Date</th>
              <th className="px-3 py-3 font-semibold">Due Date</th>
              <th className="px-3 py-3 font-semibold">Status</th>
              <th className="px-3 py-3 font-semibold">Action</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-3 py-3">
                  <EmptyState text="No data available in table" />
                </td>
              </tr>
            ) : (
              filtered.map((r, i) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="px-3 py-2.5 text-slate-500">{i + 1}</td>
                  <td className="px-3 py-2.5 font-semibold">{r.invoice_number ?? "—"}</td>
                  <td className="px-3 py-2.5">{r.client}</td>
                  <td className="px-3 py-2.5">{r.project || "—"}</td>
                  <td className="px-3 py-2.5 font-semibold">{formatMoney(Number(r.amount || 0))}</td>
                  <td className="px-3 py-2.5">{r.issued_date ? formatDate(r.issued_date) : "—"}</td>
                  <td className="px-3 py-2.5">{r.due_date ? formatDate(r.due_date) : "—"}</td>
                  <td className="px-3 py-2.5">
                    <Pill tone={statusTone(r.status)}>{statusLabel(r.status)}</Pill>
                  </td>
                  <td className="px-3 py-2.5">
                    {admin && (
                      <span className="flex flex-wrap items-center gap-2">
                        <a href={`/finance/invoices?edit=${r.id}`} className="text-blue-600 font-semibold">
                          Edit
                        </a>
                        {r.status !== "paid" && (
                          <form action={setInvoiceStatus} className="inline">
                            <input type="hidden" name="id" value={r.id} />
                            <input type="hidden" name="status" value="paid" />
                            <button type="submit" className="text-green-700 font-semibold">
                              Mark Paid
                            </button>
                          </form>
                        )}
                        <form action={deleteInvoice} className="inline">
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

      <p className="text-sm text-slate-500">
        Showing {filtered.length} of {all.length} entries
      </p>
    </div>
  );
}
