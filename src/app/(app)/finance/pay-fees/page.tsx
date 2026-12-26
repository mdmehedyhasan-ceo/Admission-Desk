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
  isFinanceAdmin,
  statusTone,
  statusLabel,
  type PaymentRow,
} from "../shared";
import { recordFeePayment, deleteFeePayment } from "./actions";

export const dynamic = "force-dynamic";

/**
 * Pay Fees — 404 in DataBrandix for the audited role, so no field list was
 * observable. Records a fee payment against a student (admission /
 * semester / registration fee). Stored as a `payments` row with
 * kind = 'fee', so it also appears in the Payment Report and the Finance
 * Dashboard. Money itself moves outside the CRM (bKash / bank) — this page
 * records the payment only.
 */
export default async function PayFeesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const q = (params.q ?? "").trim().toLowerCase();
  const admin = isFinanceAdmin(session);

  const supabase = await createServerSupabase();
  const { rows, missing } = await loadFinanceTable<PaymentRow>(supabase, "payments");
  const all = rows.filter((r) => r.kind === "fee");
  const filtered = all.filter((r) => {
    if (!q) return true;
    return `${r.client} ${r.project} ${r.order_number}`.toLowerCase().includes(q);
  });
  const total = filtered.reduce((s, r) => s + Number(r.amount || 0), 0);

  return (
    <div className="space-y-4">
      <PageHeader title="Pay Fees" breadcrumb="Finance • Pay Fees" />

      {missing && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          No fee payments yet. The finance tables are not set up in the
          database — the proposal migration
          (20261226-fullaccess-finance.sql) has not been run — so fees cannot
          be recorded from this page yet.
        </div>
      )}
      {!admin && !missing && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          You can view fee payments. Only the Super Admin can record them.
        </div>
      )}

      {admin && !missing && (
        <Card>
          <h2 className="text-sm font-bold text-slate-900 mb-3">Record a Fee Payment</h2>
          <form action={recordFeePayment} className="grid gap-3 sm:grid-cols-3">
            <label className={labelCls}>
              Student *
              <input name="student" required placeholder="Student name" className={inputCls} />
            </label>
            <label className={labelCls}>
              Program
              <input name="program" placeholder="e.g. BSc in CSE" className={inputCls} />
            </label>
            <label className={labelCls}>
              Fee Type
              <select name="fee_type" className={inputCls} defaultValue="Admission Fee">
                <option>Admission Fee</option>
                <option>Semester Fee</option>
                <option>Registration Fee</option>
                <option>Other Fee</option>
              </select>
            </label>
            <label className={labelCls}>
              Amount (৳) *
              <input name="amount" type="number" min="0" step="0.01" required className={inputCls} />
            </label>
            <label className={labelCls}>
              Paid On
              <input name="paid_on" type="date" className={inputCls} />
            </label>
            <label className={labelCls}>
              Payment Gateway
              <input name="payment_gateway" placeholder="e.g. bKash, Bank Transfer" className={inputCls} />
            </label>
            <label className={labelCls}>
              Invoice / Receipt#
              <input name="invoice_number" className={inputCls} />
            </label>
            <label className={labelCls}>
              Status
              <select name="status" className={inputCls} defaultValue="complete">
                <option value="complete">Complete</option>
                <option value="pending">Pending</option>
                <option value="failed">Failed</option>
              </select>
            </label>
            <label className={labelCls}>
              Notes
              <input name="notes" className={inputCls} />
            </label>
            <div className="sm:col-span-3">
              <button type="submit" className={btnPrimary}>
                Record Fee Payment
              </button>
            </div>
          </form>
        </Card>
      )}

      <Card>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Search
            <input type="text" name="q" defaultValue={params.q ?? ""} placeholder="Student, program or fee type" className={inputCls} />
          </label>
          <button type="submit" className={btnPrimary}>
            Filter
          </button>
        </form>
        <p className="mt-3 text-sm text-slate-600">
          Total fees (filtered): <strong className="text-slate-900">{formatMoney(total)}</strong>
        </p>
      </Card>

      <DataTableShell>
        <table className="w-full min-w-[900px] text-left text-[13px]">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">Id</th>
              <th className="px-3 py-3 font-semibold">Student</th>
              <th className="px-3 py-3 font-semibold">Program</th>
              <th className="px-3 py-3 font-semibold">Fee Type</th>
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
                <td colSpan={9} className="px-3 py-3">
                  <EmptyState text="No fee payments recorded yet." />
                </td>
              </tr>
            ) : (
              filtered.map((r, i) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="px-3 py-2.5 text-slate-500">{i + 1}</td>
                  <td className="px-3 py-2.5 font-semibold">{r.client}</td>
                  <td className="px-3 py-2.5">{r.project || "—"}</td>
                  <td className="px-3 py-2.5">{r.order_number || "—"}</td>
                  <td className="px-3 py-2.5 font-semibold">{formatMoney(Number(r.amount || 0))}</td>
                  <td className="px-3 py-2.5">{r.paid_on ? formatDate(r.paid_on) : "—"}</td>
                  <td className="px-3 py-2.5">{r.payment_gateway || "—"}</td>
                  <td className="px-3 py-2.5">
                    <Pill tone={statusTone(r.status)}>{statusLabel(r.status)}</Pill>
                  </td>
                  <td className="px-3 py-2.5">
                    {admin && (
                      <form action={deleteFeePayment} className="inline">
                        <input type="hidden" name="id" value={r.id} />
                        <button type="submit" className="text-red-600 font-semibold">
                          Delete
                        </button>
                      </form>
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
