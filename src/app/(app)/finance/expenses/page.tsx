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
  type ExpenseRow,
} from "../shared";
import { createExpense, updateExpense, setExpenseStatus, deleteExpense } from "./actions";

export const dynamic = "force-dynamic";

/**
 * Expenses (DataBrandix /account/expenses — 59 entries in the deep dive,
 * all by Md. Mehedy Hasan, all Pending).
 * Columns: Id, Item Name, Price, Employees, Purchased From, Purchase Date,
 * Status, Phone Number / Mobile Banking, Action; filters Duration / Status /
 * Employee / Project / Category. Reads/writes the `expenses` table
 * (P1 migration, proposal-only).
 */
export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const from = params.from ?? "";
  const to = params.to ?? "";
  const status = params.status ?? "";
  const employee = (params.employee ?? "").trim().toLowerCase();
  const project = (params.project ?? "").trim().toLowerCase();
  const category = (params.category ?? "").trim().toLowerCase();
  const editId = params.edit ?? "";
  const admin = isFinanceAdmin(session);

  const supabase = await createServerSupabase();
  const { rows: all, missing } = await loadFinanceTable<ExpenseRow>(supabase, "expenses");
  const categories = [...new Set(all.map((r) => r.category).filter(Boolean))].sort();
  const filtered = all.filter((r) => {
    if (from && r.purchase_date && r.purchase_date < from) return false;
    if (to && r.purchase_date && r.purchase_date > to) return false;
    if (status && r.status !== status) return false;
    if (employee && !r.employee.toLowerCase().includes(employee)) return false;
    if (project && !r.project.toLowerCase().includes(project)) return false;
    if (category && r.category.toLowerCase() !== category) return false;
    return true;
  });
  const editRow = editId ? all.find((r) => r.id === editId) : undefined;
  const total = filtered.reduce((s, r) => s + Number(r.price || 0), 0);
  const pending = filtered.filter((r) => r.status === "pending").length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Expenses"
        breadcrumb="Finance • Expenses"
        actions={
          admin && !missing ? (
            <a href="/finance/expenses?new=1" className={btnPrimary}>
              Add Expense
            </a>
          ) : undefined
        }
      />

      {missing && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          No expense records yet. The finance tables are not set up in the
          database — the proposal migration
          (20261226-fullaccess-finance.sql) has not been run — so expenses
          cannot be added or listed from this page yet.
        </div>
      )}
      {!admin && !missing && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          You can view expenses. Only the Super Admin can add, edit, approve
          or delete them.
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
            Status
            <select name="status" className={inputCls} defaultValue={status}>
              <option value="">All Status</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Employee
            <input type="text" name="employee" defaultValue={params.employee ?? ""} placeholder="Search employee" className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Project
            <input type="text" name="project" defaultValue={params.project ?? ""} placeholder="Search project" className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Category
            <select name="category" className={inputCls} defaultValue={params.category ?? ""}>
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className={btnPrimary}>
            Filter
          </button>
        </form>
        <p className="mt-3 text-sm text-slate-600">
          Total (filtered): <strong className="text-slate-900">{formatMoney(total)}</strong>
          {" • "}Pending approval: <strong className="text-slate-900">{pending}</strong>
        </p>
      </Card>

      {admin && !missing && (params.new === "1" || editRow) && (
        <Card>
          <h2 className="text-sm font-bold text-slate-900 mb-3">
            {editRow ? "Edit Expense" : "Add Expense"}
          </h2>
          <form action={editRow ? updateExpense : createExpense} className="grid gap-3 sm:grid-cols-3">
            {editRow && <input type="hidden" name="id" value={editRow.id} />}
            <label className={labelCls}>
              Item Name *
              <input name="item_name" required defaultValue={editRow?.item_name ?? ""} className={inputCls} />
            </label>
            <label className={labelCls}>
              Price (৳) *
              <input name="price" type="number" min="0" step="0.01" required defaultValue={editRow?.price ?? ""} className={inputCls} />
            </label>
            <label className={labelCls}>
              Employee
              <input name="employee" defaultValue={editRow?.employee ?? ""} className={inputCls} />
            </label>
            <label className={labelCls}>
              Purchased From
              <input name="purchased_from" defaultValue={editRow?.purchased_from ?? ""} className={inputCls} />
            </label>
            <label className={labelCls}>
              Purchase Date
              <input name="purchase_date" type="date" defaultValue={editRow?.purchase_date ?? ""} className={inputCls} />
            </label>
            <label className={labelCls}>
              Category
              <input name="category" defaultValue={editRow?.category ?? ""} className={inputCls} />
            </label>
            <label className={labelCls}>
              Project
              <input name="project" defaultValue={editRow?.project ?? ""} className={inputCls} />
            </label>
            <label className={labelCls}>
              Phone Number
              <input name="phone" defaultValue={editRow?.phone ?? ""} className={inputCls} />
            </label>
            <label className={labelCls}>
              Mobile Banking
              <input name="mobile_banking" defaultValue={editRow?.mobile_banking ?? ""} placeholder="e.g. bKash 01XXXXXXXXX" className={inputCls} />
            </label>
            <label className={labelCls}>
              Bank Account
              <input name="bank_account" defaultValue={editRow?.bank_account ?? ""} className={inputCls} />
            </label>
            <label className={labelCls}>
              Bill
              <input name="bill" defaultValue={editRow?.bill ?? ""} placeholder="Bill / receipt reference" className={inputCls} />
            </label>
            <label className={labelCls}>
              Status
              <select name="status" defaultValue={editRow?.status ?? "pending"} className={inputCls}>
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </select>
            </label>
            <div className="sm:col-span-3 flex gap-2">
              <button type="submit" className={btnPrimary}>
                {editRow ? "Save Changes" : "Add Expense"}
              </button>
              <a href="/finance/expenses" className={btnGhost}>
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
              <th className="px-3 py-3 font-semibold">Item Name</th>
              <th className="px-3 py-3 font-semibold">Price</th>
              <th className="px-3 py-3 font-semibold">Employees</th>
              <th className="px-3 py-3 font-semibold">Purchased From</th>
              <th className="px-3 py-3 font-semibold">Purchase Date</th>
              <th className="px-3 py-3 font-semibold">Status</th>
              <th className="px-3 py-3 font-semibold">Phone Number / Mobile Banking</th>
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
                  <td className="px-3 py-2.5 font-semibold">{r.item_name}</td>
                  <td className="px-3 py-2.5 font-semibold">{formatMoney(Number(r.price || 0))}</td>
                  <td className="px-3 py-2.5">{r.employee || "—"}</td>
                  <td className="px-3 py-2.5">{r.purchased_from || "—"}</td>
                  <td className="px-3 py-2.5">{r.purchase_date ? formatDate(r.purchase_date) : "—"}</td>
                  <td className="px-3 py-2.5">
                    <Pill tone={statusTone(r.status)}>{statusLabel(r.status)}</Pill>
                  </td>
                  <td className="px-3 py-2.5">
                    {r.phone || r.mobile_banking
                      ? [r.phone, r.mobile_banking].filter(Boolean).join(" • ")
                      : "—"}
                  </td>
                  <td className="px-3 py-2.5">
                    {admin && (
                      <span className="flex flex-wrap items-center gap-2">
                        <a href={`/finance/expenses?edit=${r.id}`} className="text-blue-600 font-semibold">
                          Edit
                        </a>
                        {r.status === "pending" && (
                          <>
                            <form action={setExpenseStatus} className="inline">
                              <input type="hidden" name="id" value={r.id} />
                              <input type="hidden" name="status" value="approved" />
                              <button type="submit" className="text-green-700 font-semibold">
                                Approve
                              </button>
                            </form>
                            <form action={setExpenseStatus} className="inline">
                              <input type="hidden" name="id" value={r.id} />
                              <input type="hidden" name="status" value="rejected" />
                              <button type="submit" className="text-red-600 font-semibold">
                                Reject
                              </button>
                            </form>
                          </>
                        )}
                        <form action={deleteExpense} className="inline">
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
