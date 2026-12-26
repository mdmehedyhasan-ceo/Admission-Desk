import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { formatMoney } from "@/lib/format";
import { PageHeader, Card, EmptyState, btnGhost } from "@/components/ui";
import {
  loadFinanceTable,
  toISODate,
  monthLabel,
  type PaymentRow,
  type InvoiceRow,
  type ExpenseRow,
  type PayrollRow,
} from "../shared";

export const dynamic = "force-dynamic";

interface CalEvent {
  label: string;
  detail: string;
  tone: string;
}

/**
 * Finance Calendar — 404 in DataBrandix for the audited role, so no
 * DataBrandix layout was observable. A month grid built from the live
 * finance tables: payments on their paid date, invoices on their due date,
 * expenses on their purchase date, payroll on its paid date. Empty days
 * stay empty — no invented events.
 */
export default async function FinanceCalendarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const now = new Date();
  const monthParam = params.month ?? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const [year, monthNum] = monthParam.split("-").map(Number);
  const safeYear = Number.isFinite(year) ? year : now.getFullYear();
  const safeMonth = Number.isFinite(monthNum) && monthNum >= 1 && monthNum <= 12 ? monthNum : now.getMonth() + 1;
  const ym = `${safeYear}-${String(safeMonth).padStart(2, "0")}`;

  const prev = new Date(safeYear, safeMonth - 2, 1);
  const next = new Date(safeYear, safeMonth, 1);
  const prevYm = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}`;
  const nextYm = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`;

  const supabase = await createServerSupabase();
  const [payments, invoices, expenses, payroll] = await Promise.all([
    loadFinanceTable<PaymentRow>(supabase, "payments"),
    loadFinanceTable<InvoiceRow>(supabase, "invoices"),
    loadFinanceTable<ExpenseRow>(supabase, "expenses"),
    loadFinanceTable<PayrollRow>(supabase, "payroll_records"),
  ]);
  const missing =
    payments.missing || invoices.missing || expenses.missing || payroll.missing;

  const byDay = new Map<string, CalEvent[]>();
  const add = (date: string | null | undefined, ev: CalEvent) => {
    if (!date || !date.startsWith(ym)) return;
    const list = byDay.get(date) ?? [];
    list.push(ev);
    byDay.set(date, list);
  };
  for (const r of payments.rows) {
    add(r.paid_on, {
      label: `Payment — ${r.client}`,
      detail: formatMoney(Number(r.amount || 0)),
      tone: "bg-green-100 text-green-800",
    });
  }
  for (const r of invoices.rows) {
    if (r.status === "paid" || r.status === "cancelled") continue;
    add(r.due_date, {
      label: `Invoice due — ${r.client}`,
      detail: `${r.invoice_number ?? ""} • ${formatMoney(Number(r.amount || 0))}`,
      tone: "bg-amber-100 text-amber-800",
    });
  }
  for (const r of expenses.rows) {
    add(r.purchase_date, {
      label: `Expense — ${r.item_name}`,
      detail: formatMoney(Number(r.price || 0)),
      tone: "bg-red-100 text-red-800",
    });
  }
  for (const r of payroll.rows) {
    add(r.paid_on, {
      label: `Payroll paid — ${r.employee}`,
      detail: formatMoney(Number(r.net_salary || 0)),
      tone: "bg-blue-100 text-blue-800",
    });
  }

  const daysInMonth = new Date(safeYear, safeMonth, 0).getDate();
  const firstWeekday = new Date(safeYear, safeMonth - 1, 1).getDay(); // 0 = Sunday
  const cells: (string | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) =>
      toISODate(new Date(safeYear, safeMonth - 1, i + 1))
    ),
  ];
  const eventCount = [...byDay.values()].reduce((s, l) => s + l.length, 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Finance Calendar"
        breadcrumb="Finance • Finance Calendar"
        actions={
          <div className="flex items-center gap-2">
            <Link href={`/finance/calendar?month=${prevYm}`} className={btnGhost}>
              ← Prev
            </Link>
            <Link href={`/finance/calendar?month=${nextYm}`} className={btnGhost}>
              Next →
            </Link>
          </div>
        }
      />

      {missing && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          The finance tables are not set up in the database yet — the proposal
          migration (20261226-fullaccess-finance.sql) has not been run — so
          this calendar shows no events.
        </div>
      )}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-base font-bold text-slate-900">{monthLabel(ym)}</h2>
          <p className="text-sm text-slate-500">
            {eventCount === 0
              ? "No finance events this month."
              : `${eventCount} finance event(s) this month.`}
          </p>
        </div>
        <div className="flex flex-wrap gap-3 text-xs text-slate-600 mb-3">
          <span className="inline-flex items-center gap-1">
            <span className="inline-block w-3 h-3 rounded bg-green-100 border border-green-200" /> Payment
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block w-3 h-3 rounded bg-amber-100 border border-amber-200" /> Invoice due
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block w-3 h-3 rounded bg-red-100 border border-red-200" /> Expense
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block w-3 h-3 rounded bg-blue-100 border border-blue-200" /> Payroll paid
          </span>
        </div>
        {eventCount === 0 && !missing ? (
          <EmptyState text={`No finance events in ${monthLabel(ym)} yet.`} />
        ) : (
          <div className="grid grid-cols-7 gap-1 text-[12px]">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div key={d} className="px-2 py-1 font-semibold text-slate-500 uppercase tracking-wide">
                {d}
              </div>
            ))}
            {cells.map((iso, i) => {
              if (!iso) return <div key={`blank-${i}`} className="min-h-[72px] rounded-lg bg-slate-50" />;
              const day = Number(iso.slice(8, 10));
              const events = byDay.get(iso) ?? [];
              const isToday = iso === toISODate(new Date());
              return (
                <div
                  key={iso}
                  className={`min-h-[72px] rounded-lg border p-1.5 ${
                    isToday ? "border-blue-500 bg-blue-50/50" : "border-slate-200 bg-white"
                  }`}
                >
                  <p className={`font-bold ${isToday ? "text-blue-700" : "text-slate-700"}`}>{day}</p>
                  <div className="mt-1 space-y-1">
                    {events.map((e, j) => (
                      <p key={j} className={`rounded px-1 py-0.5 leading-tight ${e.tone}`} title={e.detail}>
                        {e.label}
                        <span className="block font-semibold">{e.detail}</span>
                      </p>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
