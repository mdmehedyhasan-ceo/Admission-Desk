import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { formatMoney } from "@/lib/format";
import {
  PageHeader,
  Card,
  DataTableShell,
  EmptyState,
  KpiCard,
} from "@/components/ui";
import {
  loadFinanceTable,
  monthLabel,
  type PaymentRow,
  type ExpenseRow,
  type InvoiceRow,
} from "../shared";

export const dynamic = "force-dynamic";

/**
 * Finance Analytics — 404 in DataBrandix for the audited role, so no
 * DataBrandix layout was observable. Computed from the live finance
 * tables: monthly payments vs expenses, payment-gateway breakdown, top
 * clients and top expense categories. Simple bar rows (widths are shares
 * of the largest value) — no invented figures, empty states when there is
 * no data.
 */
export default async function FinanceAnalyticsPage() {
  await requireUser();
  const supabase = await createServerSupabase();
  const [payments, expenses, invoices] = await Promise.all([
    loadFinanceTable<PaymentRow>(supabase, "payments"),
    loadFinanceTable<ExpenseRow>(supabase, "expenses"),
    loadFinanceTable<InvoiceRow>(supabase, "invoices"),
  ]);
  const missing = payments.missing || expenses.missing || invoices.missing;

  const completedPayments = payments.rows.filter((r) => r.status === "complete");
  const approvedExpenses = expenses.rows.filter((r) => r.status === "approved");

  // Monthly totals (by paid_on / purchase_date month).
  const months = new Map<string, { received: number; spent: number }>();
  for (const r of completedPayments) {
    if (!r.paid_on) continue;
    const key = r.paid_on.slice(0, 7);
    const m = months.get(key) ?? { received: 0, spent: 0 };
    m.received += Number(r.amount || 0);
    months.set(key, m);
  }
  for (const r of approvedExpenses) {
    if (!r.purchase_date) continue;
    const key = r.purchase_date.slice(0, 7);
    const m = months.get(key) ?? { received: 0, spent: 0 };
    m.spent += Number(r.price || 0);
    months.set(key, m);
  }
  const monthRows = [...months.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 12);
  const maxMonthly = Math.max(
    1,
    ...monthRows.map(([, v]) => Math.max(v.received, v.spent))
  );

  // Gateway breakdown (completed payments).
  const gateways = new Map<string, { count: number; total: number }>();
  for (const r of completedPayments) {
    const g = r.payment_gateway || "Not specified";
    const cur = gateways.get(g) ?? { count: 0, total: 0 };
    cur.count += 1;
    cur.total += Number(r.amount || 0);
    gateways.set(g, cur);
  }
  const gatewayRows = [...gateways.entries()].sort((a, b) => b[1].total - a[1].total);
  const maxGateway = Math.max(1, ...gatewayRows.map(([, v]) => v.total));

  // Top clients by completed payments.
  const clients = new Map<string, number>();
  for (const r of completedPayments) {
    clients.set(r.client, (clients.get(r.client) ?? 0) + Number(r.amount || 0));
  }
  const clientRows = [...clients.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);

  // Top expense categories.
  const categories = new Map<string, number>();
  for (const r of approvedExpenses) {
    const c = r.category || "Uncategorised";
    categories.set(c, (categories.get(c) ?? 0) + Number(r.price || 0));
  }
  const categoryRows = [...categories.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const maxCategory = Math.max(1, ...categoryRows.map(([, v]) => v));

  const totalReceived = completedPayments.reduce((s, r) => s + Number(r.amount || 0), 0);
  const totalSpent = approvedExpenses.reduce((s, r) => s + Number(r.price || 0), 0);
  const totalInvoiced = invoices.rows.reduce((s, r) => s + Number(r.amount || 0), 0);

  return (
    <div className="space-y-4">
      <PageHeader title="Finance Analytics" breadcrumb="Finance • Finance Analytics" />

      {missing && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          The finance tables are not set up in the database yet — the proposal
          migration (20261226-fullaccess-finance.sql) has not been run — so
          analytics shows no figures.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard label="Total Received" value={formatMoney(totalReceived)} sub={`${completedPayments.length} completed payment(s)`} accent="green" />
        <KpiCard label="Total Spent" value={formatMoney(totalSpent)} sub={`${approvedExpenses.length} approved expense(s)`} accent="red" />
        <KpiCard label="Total Invoiced" value={formatMoney(totalInvoiced)} sub={`${invoices.rows.length} invoice(s)`} accent="amber" />
      </div>

      <Card>
        <h2 className="text-sm font-bold text-slate-900 mb-3">Monthly Payments vs Expenses</h2>
        {monthRows.length === 0 ? (
          <EmptyState text="Not enough data — no dated payments or expenses yet." />
        ) : (
          <DataTableShell>
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-2 font-semibold">Month</th>
                  <th className="px-3 py-2 font-semibold">Received</th>
                  <th className="px-3 py-2 font-semibold">Spent</th>
                  <th className="px-3 py-2 font-semibold">Net</th>
                  <th className="px-3 py-2 font-semibold">Trend</th>
                </tr>
              </thead>
              <tbody>
                {monthRows.map(([key, v]) => (
                  <tr key={key} className="border-t border-slate-100">
                    <td className="px-3 py-2 font-semibold">{monthLabel(key)}</td>
                    <td className="px-3 py-2">{formatMoney(v.received)}</td>
                    <td className="px-3 py-2">{formatMoney(v.spent)}</td>
                    <td className="px-3 py-2 font-semibold">{formatMoney(v.received - v.spent)}</td>
                    <td className="px-3 py-2">
                      <div className="flex flex-col gap-1 w-40">
                        <div className="h-2 rounded bg-slate-100 overflow-hidden">
                          <div className="h-full bg-green-500" style={{ width: `${Math.round((v.received / maxMonthly) * 100)}%` }} />
                        </div>
                        <div className="h-2 rounded bg-slate-100 overflow-hidden">
                          <div className="h-full bg-red-400" style={{ width: `${Math.round((v.spent / maxMonthly) * 100)}%` }} />
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableShell>
        )}
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <h2 className="text-sm font-bold text-slate-900 mb-3">Payments by Gateway</h2>
          {gatewayRows.length === 0 ? (
            <EmptyState text="Not enough data — no completed payments yet." />
          ) : (
            <div className="space-y-3">
              {gatewayRows.map(([g, v]) => (
                <div key={g}>
                  <div className="flex justify-between text-sm">
                    <span className="font-semibold text-slate-800">{g}</span>
                    <span className="text-slate-500">
                      {v.count} payment(s) • {formatMoney(v.total)}
                    </span>
                  </div>
                  <div className="h-2 rounded bg-slate-100 overflow-hidden mt-1">
                    <div className="h-full bg-blue-600" style={{ width: `${Math.round((v.total / maxGateway) * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <h2 className="text-sm font-bold text-slate-900 mb-3">Top Expense Categories</h2>
          {categoryRows.length === 0 ? (
            <EmptyState text="Not enough data — no approved expenses yet." />
          ) : (
            <div className="space-y-3">
              {categoryRows.map(([c, total]) => (
                <div key={c}>
                  <div className="flex justify-between text-sm">
                    <span className="font-semibold text-slate-800">{c}</span>
                    <span className="text-slate-500">{formatMoney(total)}</span>
                  </div>
                  <div className="h-2 rounded bg-slate-100 overflow-hidden mt-1">
                    <div className="h-full bg-amber-500" style={{ width: `${Math.round((total / maxCategory) * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card>
        <h2 className="text-sm font-bold text-slate-900 mb-3">Top Clients by Payments Received</h2>
        {clientRows.length === 0 ? (
          <EmptyState text="Not enough data — no completed payments yet." />
        ) : (
          <DataTableShell>
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-2 font-semibold">#</th>
                  <th className="px-3 py-2 font-semibold">Client</th>
                  <th className="px-3 py-2 font-semibold">Total Received</th>
                </tr>
              </thead>
              <tbody>
                {clientRows.map(([client, total], i) => (
                  <tr key={client} className="border-t border-slate-100">
                    <td className="px-3 py-2 text-slate-500">{i + 1}</td>
                    <td className="px-3 py-2">{client}</td>
                    <td className="px-3 py-2 font-semibold">{formatMoney(total)}</td>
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
