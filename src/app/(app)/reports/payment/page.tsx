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
} from "@/components/ui";
import {
  loadFinanceTable,
  statusTone,
  statusLabel,
  toISODate,
  type PaymentRow,
} from "../../finance/shared";

export const dynamic = "force-dynamic";

/**
 * Payment Report — 404 in DataBrandix for the audited role. Period report
 * over the `payments` table (P1 migration, proposal-only): date range,
 * status and type filters, totals, and the payment rows.
 */
export default async function PaymentReportPage({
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
  const status = params.status ?? "";
  const kind = params.kind ?? "";

  const supabase = await createServerSupabase();
  const { rows: all, missing } = await loadFinanceTable<PaymentRow>(supabase, "payments");
  const filtered = all.filter((r) => {
    if (r.paid_on && (r.paid_on < from || r.paid_on > to)) return false;
    if (!r.paid_on) return false;
    if (status && r.status !== status) return false;
    if (kind && r.kind !== kind) return false;
    return true;
  });
  const total = filtered.reduce((s, r) => s + Number(r.amount || 0), 0);
  const completed = filtered
    .filter((r) => r.status === "complete")
    .reduce((s, r) => s + Number(r.amount || 0), 0);

  return (
    <div className="space-y-4">
      <PageHeader title="Payment Report" breadcrumb="Reports • Payment Report" />

      {missing && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          No payment records yet. The finance tables are not set up in the
          database — the proposal migration
          (20261226-fullaccess-finance.sql) has not been run — so this report
          shows no figures.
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
          <div>
            <label className={labelCls} htmlFor="status">Status</label>
            <select id="status" name="status" className={inputCls} defaultValue={status}>
              <option value="">All Status</option>
              <option value="pending">Pending</option>
              <option value="complete">Complete</option>
              <option value="failed">Failed</option>
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="kind">Type</label>
            <select id="kind" name="kind" className={inputCls} defaultValue={kind}>
              <option value="">All Types</option>
              <option value="payment">Payment</option>
              <option value="fee">Fee</option>
            </select>
          </div>
          <button type="submit" className={btnPrimary}>Show</button>
        </form>
        <p className="text-sm text-slate-600 mt-3">
          {formatDate(from)} to {formatDate(to)}
        </p>
        <p className="text-lg font-bold text-slate-900 mt-2">
          Total Payments {formatMoney(total)}
        </p>
        <p className="text-sm text-slate-600 mt-1">
          Completed: {formatMoney(completed)} • {filtered.length} payment(s) in
          the selected period.
        </p>
      </Card>

      <DataTableShell>
        <table className="w-full min-w-[1000px] text-left text-[13px]">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">Code</th>
              <th className="px-3 py-3 font-semibold">Project</th>
              <th className="px-3 py-3 font-semibold">Invoice#</th>
              <th className="px-3 py-3 font-semibold">Client</th>
              <th className="px-3 py-3 font-semibold">Order#</th>
              <th className="px-3 py-3 font-semibold">Amount</th>
              <th className="px-3 py-3 font-semibold">Paid On</th>
              <th className="px-3 py-3 font-semibold">Payment Gateway</th>
              <th className="px-3 py-3 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-3 py-3">
                  <EmptyState text="No payments found for the selected period." />
                </td>
              </tr>
            ) : (
              filtered.map((r) => (
                <tr key={r.id} className="border-t border-slate-100">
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
                </tr>
              ))
            )}
          </tbody>
        </table>
      </DataTableShell>

      <p className="text-xs text-slate-500">
        Showing {filtered.length} of {all.length} entries.
      </p>
    </div>
  );
}
