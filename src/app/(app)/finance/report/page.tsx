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
  inputCls,
  labelCls,
  btnPrimary,
} from "@/components/ui";
import {
  loadFinanceTable,
  statusTone,
  statusLabel,
  toISODate,
  type PaymentRow,
  type InvoiceRow,
  type ExpenseRow,
  type PayrollRow,
} from "../shared";

export const dynamic = "force-dynamic";

/**
 * Finance Report — 403 in DataBrandix for the audited role, so no
 * DataBrandix layout was observable. Period summary over the live finance
 * tables: payments received, fee payments, expenses, invoices issued and
 * payroll paid, with the underlying rows for the selected period.
 */
export default async function FinanceReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const now = new Date();
  const defaultFrom = toISODate(new Date(now.getFullYear(), now.getMonth(), 1));
  const defaultTo = toISODate(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  const from = params.from ?? defaultFrom;
  const to = params.to ?? defaultTo;

  const supabase = await createServerSupabase();
  const [payments, invoices, expenses, payroll] = await Promise.all([
    loadFinanceTable<PaymentRow>(supabase, "payments"),
    loadFinanceTable<InvoiceRow>(supabase, "invoices"),
    loadFinanceTable<ExpenseRow>(supabase, "expenses"),
    loadFinanceTable<PayrollRow>(supabase, "payroll_records"),
  ]);
  const missing =
    payments.missing || invoices.missing || expenses.missing || payroll.missing;

  const inRange = (d: string | null | undefined) => !!d && d >= from && d <= to;
  const periodPayments = payments.rows.filter((r) => inRange(r.paid_on));
  const periodFees = periodPayments.filter((r) => r.kind === "fee");
  const periodExpenses = expenses.rows.filter((r) => inRange(r.purchase_date));
  const periodInvoices = invoices.rows.filter((r) => inRange(r.issued_date));
  const periodPayroll = payroll.rows.filter((r) => inRange(r.paid_on));

  const received = periodPayments
    .filter((r) => r.status === "complete")
    .reduce((s, r) => s + Number(r.amount || 0), 0);
  const fees = periodFees
    .filter((r) => r.status === "complete")
    .reduce((s, r) => s + Number(r.amount || 0), 0);
  const spent = periodExpenses
    .filter((r) => r.status === "approved")
    .reduce((s, r) => s + Number(r.price || 0), 0);
  const invoiced = periodInvoices.reduce((s, r) => s + Number(r.amount || 0), 0);
  const payrollPaid = periodPayroll
    .filter((r) => r.status === "paid")
    .reduce((s, r) => s + Number(r.net_salary || 0), 0);

  return (
    <div className="space-y-4">
      <PageHeader title="Finance Report" breadcrumb="Finance • Finance Report" />

      {missing && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          The finance tables are not set up in the database yet — the proposal
          migration (20261226-fullaccess-finance.sql) has not been run — so
          this report shows no figures.
        </div>
      )}

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div>
            <label className={labelCls} htmlFor="from">Duration — From</label>
            <input id="from" name="from" type="date" defaultValue={from} className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="to">To</label>
            <input id="to" name="to" type="date" defaultValue={to} className={inputCls} />
          </div>
          <button type="submit" className={btnPrimary}>Show</button>
        </form>
        <p className="text-sm text-slate-600 mt-3">
          {formatDate(from)} to {formatDate(to)}
        </p>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard label="Payments Received" value={formatMoney(received)} sub={`${periodPayments.length} payment(s)`} accent="green" />
        <KpiCard label="Fee Payments" value={formatMoney(fees)} sub={`${periodFees.length} fee payment(s)`} accent="green" />
        <KpiCard label="Expenses (Approved)" value={formatMoney(spent)} sub={`${periodExpenses.length} expense(s)`} accent="red" />
        <KpiCard label="Invoices Issued" value={formatMoney(invoiced)} sub={`${periodInvoices.length} invoice(s)`} accent="amber" />
        <KpiCard label="Payroll Paid" value={formatMoney(payrollPaid)} sub={`${periodPayroll.length} record(s)`} accent="blue" />
      </div>

      <Card>
        <p className="text-sm text-slate-700">
          Net for the period (received − approved expenses − payroll paid):{" "}
          <strong className="text-slate-900">
            {formatMoney(received - spent - payrollPaid)}
          </strong>
        </p>
      </Card>

      <Card>
        <h2 className="text-sm font-bold text-slate-900 mb-3">Payments in Period</h2>
        {periodPayments.length === 0 ? (
          <EmptyState text="No payments in the selected period." />
        ) : (
          <DataTableShell>
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-2 font-semibold">Client</th>
                  <th className="px-3 py-2 font-semibold">Type</th>
                  <th className="px-3 py-2 font-semibold">Amount</th>
                  <th className="px-3 py-2 font-semibold">Paid On</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {periodPayments.map((r) => (
                  <tr key={r.id} className="border-t border-slate-100">
                    <td className="px-3 py-2">{r.client}</td>
                    <td className="px-3 py-2">{r.kind === "fee" ? "Fee" : "Payment"}</td>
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
        <h2 className="text-sm font-bold text-slate-900 mb-3">Expenses in Period</h2>
        {periodExpenses.length === 0 ? (
          <EmptyState text="No expenses in the selected period." />
        ) : (
          <DataTableShell>
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-2 font-semibold">Item</th>
                  <th className="px-3 py-2 font-semibold">Employee</th>
                  <th className="px-3 py-2 font-semibold">Price</th>
                  <th className="px-3 py-2 font-semibold">Purchase Date</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {periodExpenses.map((r) => (
                  <tr key={r.id} className="border-t border-slate-100">
                    <td className="px-3 py-2">{r.item_name}</td>
                    <td className="px-3 py-2">{r.employee || "—"}</td>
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
    </div>
  );
}
