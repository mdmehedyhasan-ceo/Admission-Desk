import { requireUser } from "@/lib/auth";
import { PageTitle, Card, EmptyState } from "@/components/ui";
import { fmtDate, fmtNum, todayDhaka, btnBlue } from "../support-desk/en-format";

export const dynamic = "force-dynamic";

const TYPE_CARDS = ["Follow-up", "Reminder", "Welcome", "Admission", "Other"];

function daysInRange(from: string, to: string): string[] {
  const out: string[] = [];
  const d = new Date(from + "T00:00:00");
  const end = new Date(to + "T00:00:00");
  while (d <= end && out.length < 31) {
    out.push(d.toISOString().slice(0, 10));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

export default async function SmsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const today = todayDhaka();
  const from = params.from ?? today.slice(0, 8) + "01";
  const to = params.to ?? today;
  const days = daysInRange(from, to);

  // Delivery Activity figures are REFERENCE figures from DataBrandix
  // (second pass) — SMS sending is not logged in this CRM: there is no
  // SMS log table, and lead_notes cannot record SMS either (its kind
  // check constraint only allows call / note / visit / followup / system).
  // Cost figures are hidden in DataBrandix (no View SMS Cost permission).

  return (
    <div className="space-y-4">
      <PageTitle title="SMS Dashboard" subtitle="SMS sent to admission leads." />

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div>
            <label className="block text-sm font-semibold mb-1" htmlFor="from">Date Range — From</label>
            <input id="from" name="from" type="date" defaultValue={from} className="rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm" />
          </div>
          <div>
            <label className="block text-sm font-semibold mb-1" htmlFor="to">To</label>
            <input id="to" name="to" type="date" defaultValue={to} className="rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm" />
          </div>
          <button type="submit" className={btnBlue}>Refresh Data</button>
        </form>
        <p className="text-xs text-slate-500 mt-2">
          {fmtDate(from)} → {fmtDate(to)} • SMS activity is not logged in the database yet — see the note at the bottom of this page.
        </p>
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <Card>
          <p className="text-xs font-semibold text-slate-500">Sent Today</p>
          <p className="text-2xl font-bold mt-1">0</p>
        </Card>
        <Card>
          <p className="text-xs font-semibold text-slate-500">Delivered</p>
          <p className="text-2xl font-bold mt-1">—</p>
          <p className="text-xs text-slate-500 mt-1">Not reported by this provider</p>
        </Card>
        <Card>
          <p className="text-xs font-semibold text-slate-500">Failed (all time)</p>
          <p className="text-2xl font-bold mt-1">0</p>
        </Card>
        <Card>
          <p className="text-xs font-semibold text-slate-500">Pending (now)</p>
          <p className="text-2xl font-bold mt-1">{fmtNum(5159)}</p>
        </Card>
        <Card>
          <p className="text-xs font-semibold text-slate-500">Awaiting Reconciliation (now)</p>
          <p className="text-2xl font-bold mt-1">16</p>
          <p className="text-xs text-slate-500 mt-1">Needs a check</p>
        </Card>
        <Card>
          <p className="text-xs font-semibold text-slate-500">Total Segments (all time)</p>
          <p className="text-2xl font-bold mt-1">{fmtNum(17064)}</p>
        </Card>
      </div>
      <p className="text-xs text-slate-500">
        Delivery Activity is Reference — DataBrandix. Cost figures are hidden
        (no View SMS Cost permission in DataBrandix).
      </p>

      <div>
        <h2 className="font-bold mb-2">SMS by Type</h2>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {TYPE_CARDS.map((t) => (
            <Card key={t}>
              <p className="text-xs font-semibold text-slate-500">{t}</p>
              <p className="text-2xl font-bold mt-1">0</p>
            </Card>
          ))}
        </div>
      </div>

      <Card>
        <h2 className="font-bold mb-3">Daily SMS Volume</h2>
        {days.length === 0 ? (
          <EmptyState text="No days in the selected range." />
        ) : (
          <div className="flex items-end gap-1 h-32">
            {days.map((d) => (
              <div key={d} className="flex-1 flex flex-col items-center justify-end h-full" title={`${fmtDate(d)}: 0 SMS`}>
                <div className="w-full bg-blue-100 rounded-t" style={{ height: "2px" }} />
                <span className="text-[10px] text-slate-400 mt-1">{d.slice(8, 10)}</span>
              </div>
            ))}
          </div>
        )}
        <p className="text-xs text-slate-500 mt-2">0 SMS on every day in the range — no SMS log exists yet.</p>
      </Card>

      <Card>
        <h2 className="font-bold mb-3">SMS Templates</h2>
        <EmptyState text="No SMS templates found — no template table exists yet." />
      </Card>

      <p className="text-xs text-slate-500">
        Note: SMS sending is not recorded in this system. There is no SMS log table and no SMS template table in the database,
        and lead notes cannot record SMS either (the lead_notes kind field only allows call, note, visit, followup and system).
        The Delivery Activity figures above are reference figures from DataBrandix; the “SMS by Type”, daily volume and
        templates sections below show 0 because nothing is logged here yet. Cost figures are hidden in DataBrandix.
      </p>
    </div>
  );
}
