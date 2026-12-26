import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { formatMoney, formatDate } from "@/lib/format";
import {
  PageHeader,
  Card,
  KpiCard,
  DataTableShell,
  EmptyState,
  Pill,
} from "@/components/ui";
import {
  loadFinanceTable,
  statusTone,
  statusLabel,
  type PaymentRow,
  type InvoiceRow,
  type ExpenseRow,
  type ProposalRow,
} from "../shared";

export const dynamic = "force-dynamic";

/**
 * Finance Dashboard — 404 in DataBrandix for the audited role, so no
 * DataBrandix layout was observable. Summary over the live finance tables:
 * payments received, expenses, outstanding invoices, net balance, plus the
 * most recent payments, invoices and expenses. Honest empty states when
 * there is no data.
 */
export default async function FinanceDashboardPage() {
  await requireUser();
  const supabase = await createServerSupabase();
  const [payments, invoices, expenses, proposals] = await Promise.all([
    loadFinanceTable<PaymentRow>(supabase, "payments"),
    loadFinanceTable<InvoiceRow>(supabase, "invoices"),
    loadFinanceTable<ExpenseRow>(supabase, "expenses"),
    loadFinanceTable<ProposalRow>(supabase, "proposals"),
  ]);
  const missing =
    payments.missing || invoices.missing || expenses.missing || proposals.missing;

  const payRows = payments.rows;
  const invRows = invoices.rows;
  const expRows = expenses.rows;
  const propRows = proposals.rows;

  const received = payRows
    .filter((r) => r.status === "complete")
    .reduce((s, r) => s + Number(r.amount || 0), 0);
  const pendingPayments = payRows.filter((r) => r.status === "pending").length;
  const spent = expRows
    .filter((r) => r.status === "approved")
    .reduce((s, r) => s + Number(r.price || 0), 0);
  const pendingExpenses = expRows.filter((r) => r.status === "pending").length;
  const outstanding = invRows
    .filter((r) => r.status !== "paid" && r.status !== "cancelled")
    .reduce((s, r) => s + Number(r.amount || 0), 0);
  const overdueCount = invRows.filter((r) => r.status === "overdue").length;
  const waitingProposals = propRows.filter((r) => r.status === "waiting").length;

  return (
    <div className="space-y-4">
      <PageHeader title="Finance Dashboard" breadcrumb="Finance • Finance Dashboard" />

      {missing && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          The finance tables are not set up in the database yet — the proposal
          migration (20261226-fullaccess-finance.sql) has not been run — so
          this dashboard shows no figures. Add payments, invoices and expenses
          once the migration is run.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Payments Received" value={formatMoney(received)} sub={`${pendingPayments} payment(s) pending`} accent="green" />
        <KpiCard label="Expenses (Approved)" value={formatMoney(spent)} sub={`${pendingExpenses} expense(s) pending approval`} accent="red" />
        <KpiCard label="Outstanding Invoices" value={formatMoney(outstanding)} sub={`${overdueCount} overdue`} accent="amber" />
        <KpiCard label="Net Balance" value={formatMoney(received - spent)} sub="Received minus approved expenses" accent="blue" />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-slate-900">Recent Payments</h2>
            <Link href="/finance/payments" className="text-sm font-semibold text-blue-600">
              View all
            </Link>
          </div>
          {payRows.length === 0 ? (
            <EmptyState text="No payments yet." />
          ) : (
            <DataTableShell>
              <table className="w-full text-left text-[13px]">
                <thead>
                  <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <th className="px-3 py-2 font-semibold">Client</th>
                    <th className="px-3 py-2 font-semibold">Amount</th>
                    <th className="px-3 py-2 font-semibold">Paid On</th>
                    <th className="px-3 py-2 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {payRows.slice(0, 5).map((r) => (
                    <tr key={r.id} className="border-t border-slate-100">
                      <td className="px-3 py-2">{r.client}</td>
                      <td className="px-3 py-2 font-semibold">{formatMoney(Number(r.amount || 0))}</td>
                      <td className="px-3 py-2">{r.paid_on ? formatDate(r.paid_on) : "—"}</td>
                      <td className="px-3 py-2">
                        <Pill tone={statusTone(r.status)}>{statusLabel(r.status)}</Pill>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataTableShell>
          )}
        </Card>

        <Card>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-slate-900">Recent Expenses</h2>
            <Link href="/finance/expenses" className="text-sm font-semibold text-blue-600">
              View all
            </Link>
          </div>
          {expRows.length === 0 ? (
            <EmptyState text="No expenses yet." />
          ) : (
            <DataTableShell>
              <table className="w-full text-left text-[13px]">
                <thead>
                  <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <th className="px-3 py-2 font-semibold">Item</th>
                    <th className="px-3 py-2 font-semibold">Price</th>
                    <th className="px-3 py-2 font-semibold">Purchase Date</th>
                    <th className="px-3 py-2 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {expRows.slice(0, 5).map((r) => (
                    <tr key={r.id} className="border-t border-slate-100">
                      <td className="px-3 py-2">{r.item_name}</td>
                      <td className="px-3 py-2 font-semibold">{formatMoney(Number(r.price || 0))}</td>
                      <td className="px-3 py-2">{r.purchase_date ? formatDate(r.purchase_date) : "—"}</td>
                      <td className="px-3 py-2">
                        <Pill tone={statusTone(r.status)}>{statusLabel(r.status)}</Pill>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataTableShell>
          )}
        </Card>

        <Card>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-slate-900">Open Invoices</h2>
            <Link href="/finance/invoices" className="text-sm font-semibold text-blue-600">
              View all
            </Link>
          </div>
          {invRows.filter((r) => r.status !== "paid" && r.status !== "cancelled").length === 0 ? (
            <EmptyState text="No open invoices." />
          ) : (
            <DataTableShell>
              <table className="w-full text-left text-[13px]">
                <thead>
                  <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <th className="px-3 py-2 font-semibold">Invoice#</th>
                    <th className="px-3 py-2 font-semibold">Client</th>
                    <th className="px-3 py-2 font-semibold">Amount</th>
                    <th className="px-3 py-2 font-semibold">Due Date</th>
                  </tr>
                </thead>
                <tbody>
                  {invRows
                    .filter((r) => r.status !== "paid" && r.status !== "cancelled")
                    .slice(0, 5)
                    .map((r) => (
                      <tr key={r.id} className="border-t border-slate-100">
                        <td className="px-3 py-2 font-semibold">{r.invoice_number ?? "—"}</td>
                        <td className="px-3 py-2">{r.client}</td>
                        <td className="px-3 py-2 font-semibold">{formatMoney(Number(r.amount || 0))}</td>
                        <td className="px-3 py-2">{r.due_date ? formatDate(r.due_date) : "—"}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </DataTableShell>
          )}
        </Card>

        <Card>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-slate-900">Proposals</h2>
            <Link href="/proposals" className="text-sm font-semibold text-blue-600">
              View all
            </Link>
          </div>
          {propRows.length === 0 ? (
            <EmptyState text="No proposals yet." />
          ) : (
            <div className="space-y-2 text-sm">
              <p className="text-slate-600">
                Waiting: <strong className="text-slate-900">{waitingProposals}</strong>
                {" • "}Accepted:{" "}
                <strong className="text-slate-900">
                  {propRows.filter((r) => r.status === "accepted").length}
                </strong>
                {" • "}Declined:{" "}
                <strong className="text-slate-900">
                  {propRows.filter((r) => r.status === "declined").length}
                </strong>
              </p>
              <p className="text-slate-600">
                Total proposal value:{" "}
                <strong className="text-slate-900">
                  {formatMoney(propRows.reduce((s, r) => s + Number(r.total || 0), 0))}
                </strong>
              </p>
              <p className="text-slate-600">
                Accepted value:{" "}
                <strong className="text-slate-900">
                  {formatMoney(
                    propRows
                      .filter((r) => r.status === "accepted")
                      .reduce((s, r) => s + Number(r.total || 0), 0)
                  )}
                </strong>
              </p>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
