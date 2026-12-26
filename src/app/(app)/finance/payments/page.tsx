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
  type PaymentRow,
} from "../shared";
import { createPayment, updatePayment, setPaymentStatus, deletePayment } from "./actions";

export const dynamic = "force-dynamic";

/**
 * Payments (DataBrandix /account/payments).
 * Columns, buttons and filters mirror the deep dive: Id, Code, Project,
 * Invoice#, Client, Order#, Amount, Paid On, Payment Gateway, Status,
 * Action; filters Duration / Client / Project / Status (Pending / Complete /
 * Failed). Reads/writes the `payments` table (P1 migration, proposal-only).
 */
export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const from = params.from ?? "";
  const to = params.to ?? "";
  const client = (params.client ?? "").trim().toLowerCase();
  const project = (params.project ?? "").trim().toLowerCase();
  const status = params.status ?? "";
  const editId = params.edit ?? "";
  const admin = isFinanceAdmin(session);

  const supabase = await createServerSupabase();
  const { rows, missing } = await loadFinanceTable<PaymentRow>(supabase, "payments");
  const all = rows.filter((r) => r.kind !== "fee");
  const filtered = all.filter((r) => {
    if (from && r.paid_on && r.paid_on < from) return false;
    if (to && r.paid_on && r.paid_on > to) return false;
    if (client && !r.client.toLowerCase().includes(client)) return false;
    if (project && !r.project.toLowerCase().includes(project)) return false;
    if (status && r.status !== status) return false;
    return true;
  });
  const editRow = editId ? all.find((r) => r.id === editId) : undefined;
  const total = filtered.reduce((s, r) => s + Number(r.amount || 0), 0);
  const completed = filtered
    .filter((r) => r.status === "complete")
    .reduce((s, r) => s + Number(r.amount || 0), 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Payments"
        breadcrumb="Finance • Payments"
        actions={
          admin && !missing ? (
            <a href="/finance/payments?new=1" className={btnPrimary}>
              Add Payment
            </a>
          ) : undefined
        }
      />

      {missing && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          No payment records yet. The finance tables are not set up in the
          database — the proposal migration
          (20261226-fullaccess-finance.sql) has not been run — so payments
          cannot be added or listed from this page yet.
        </div>
      )}
      {!admin && !missing && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          You can view payments. Only the Super Admin can add, edit or delete
          them.
        </div>
      )}

      <Card>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Duration — From
            <input type="date" name="from" defaultValue={from} className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            To
            <input type="date" name="to" defaultValue={to} className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Client
            <input type="text" name="client" defaultValue={params.client ?? ""} placeholder="Search client" className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Project
            <input type="text" name="project" defaultValue={params.project ?? ""} placeholder="Search project" className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Status
            <select name="status" className={inputCls} defaultValue={status}>
              <option value="">All Status</option>
              <option value="pending">Pending</option>
              <option value="complete">Complete</option>
              <option value="failed">Failed</option>
            </select>
          </label>
          <button type="submit" className={btnPrimary}>
            Filter
          </button>
        </form>
        <p className="mt-3 text-sm text-slate-600">
          Total (filtered): <strong className="text-slate-900">{formatMoney(total)}</strong>
          {" • "}Completed: <strong className="text-slate-900">{formatMoney(completed)}</strong>
        </p>
      </Card>

      {admin && !missing && (params.new === "1" || editRow) && (
        <Card>
          <h2 className="text-sm font-bold text-slate-900 mb-3">
            {editRow ? "Edit Payment" : "Add Payment"}
          </h2>
          <form action={editRow ? updatePayment : createPayment} className="grid gap-3 sm:grid-cols-3">
            {editRow && <input type="hidden" name="id" value={editRow.id} />}
            <label className={labelCls}>
              Code
              <input name="code" defaultValue={editRow?.code ?? ""} placeholder="Auto-generated if blank" className={inputCls} />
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
              Invoice#
              <input name="invoice_number" defaultValue={editRow?.invoice_number ?? ""} className={inputCls} />
            </label>
            <label className={labelCls}>
              Order#
              <input name="order_number" defaultValue={editRow?.order_number ?? ""} className={inputCls} />
            </label>
            <label className={labelCls}>
              Amount (৳) *
              <input name="amount" type="number" min="0" step="0.01" required defaultValue={editRow?.amount ?? ""} className={inputCls} />
            </label>
            <label className={labelCls}>
              Paid On
              <input name="paid_on" type="date" defaultValue={editRow?.paid_on ?? ""} className={inputCls} />
            </label>
            <label className={labelCls}>
              Payment Gateway
              <input name="payment_gateway" defaultValue={editRow?.payment_gateway ?? ""} placeholder="e.g. bKash, Bank Transfer" className={inputCls} />
            </label>
            <label className={labelCls}>
              Status
              <select name="status" defaultValue={editRow?.status ?? "pending"} className={inputCls}>
                <option value="pending">Pending</option>
                <option value="complete">Complete</option>
                <option value="failed">Failed</option>
              </select>
            </label>
            <label className={`${labelCls} sm:col-span-3`}>
              Notes
              <input name="notes" defaultValue={editRow?.notes ?? ""} className={inputCls} />
            </label>
            <div className="sm:col-span-3 flex gap-2">
              <button type="submit" className={btnPrimary}>
                {editRow ? "Save Changes" : "Add Payment"}
              </button>
              <a href="/finance/payments" className={btnGhost}>
                Cancel
              </a>
            </div>
          </form>
        </Card>
      )}

      <DataTableShell>
        <table className="w-full min-w-[1000px] text-left text-[13px]">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">Id</th>
              <th className="px-3 py-3 font-semibold">Code</th>
              <th className="px-3 py-3 font-semibold">Project</th>
              <th className="px-3 py-3 font-semibold">Invoice#</th>
              <th className="px-3 py-3 font-semibold">Client</th>
              <th className="px-3 py-3 font-semibold">Order#</th>
              <th className="px-3 py-3 font-semibold">Amount</th>
              <th className="px-3 py-3 font-semibold">Paid On</th>
              <th className="px-3 py-3 font-semibold">Payment Gateway</th>
              <th className="px-3 py-3 font-semibold">Status</th>
              <th className="px-3 py-3 font-semibold">Action</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={11} className="px-3 py-3">
                  <EmptyState text="No data available in table" />
                </td>
              </tr>
            ) : (
              filtered.map((r, i) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="px-3 py-2.5 text-slate-500">{i + 1}</td>
                  <td className="px-3 py-2.5 font-semibold">{r.code ?? "—"}</td>
                  <td className="px-3 py-2.5">{r.project || "—"}</td>
                  <td className="px-3 py-2.5">{r.invoice_number || "—"}</td>
                  <td className="px-3 py-2.5">{r.client}</td>
                  <td className="px-3 py-2.5">{r.order_number || "—"}</td>
                  <td className="px-3 py-2.5 font-semibold">{formatMoney(Number(r.amount || 0))}</td>
                  <td className="px-3 py-2.5">{r.paid_on ? formatDate(r.paid_on) : "—"}</td>
                  <td className="px-3 py-2.5">{r.payment_gateway || "—"}</td>
                  <td className="px-3 py-2.5">
                    <Pill tone={statusTone(r.status)}>{statusLabel(r.status)}</Pill>
                  </td>
                  <td className="px-3 py-2.5">
                    {admin && (
                      <span className="flex flex-wrap items-center gap-2">
                        <a href={`/finance/payments?edit=${r.id}`} className="text-blue-600 font-semibold">
                          Edit
                        </a>
                        {r.status !== "complete" && (
                          <form action={setPaymentStatus} className="inline">
                            <input type="hidden" name="id" value={r.id} />
                            <input type="hidden" name="status" value="complete" />
                            <button type="submit" className="text-green-700 font-semibold">
                              Complete
                            </button>
                          </form>
                        )}
                        <form action={deletePayment} className="inline">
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
