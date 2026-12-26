import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, StatCard, EmptyState, Pill, inputCls, labelCls, btnPrimary, btnGhost } from "@/components/ui";
import { saveTemplate, logSms } from "./actions";
import {
  SMS_TYPES,
  MIGRATION_NOTE,
  isSuperAdmin,
  fmtNum,
  fmtMoney,
  fmtDate,
  fmtDateTime,
  pct,
  dhakaToday,
  smsStatusTone,
  type SmsLog,
  type SmsTemplate,
} from "./messaging-helpers";

export const dynamic = "force-dynamic";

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
  const session = await requireUser();
  const params = await searchParams;
  const admin = isSuperAdmin(session);
  const supabase = await createServerSupabase();

  const today = dhakaToday();
  const from = params.from ?? today.slice(0, 8) + "01";
  const to = params.to ?? today;
  const days = daysInRange(from, to);
  const editId = params.edit ?? "";
  const showLogForm = params.log === "1";

  // Live data from sms_logs / sms_templates. If the P4 migration has not
  // run yet these queries fail and the page falls back to empty lists.
  const { data: logRows, error: logError } = await supabase
    .from("sms_logs")
    .select("*")
    .order("sent_at", { ascending: false })
    .limit(1000);
  const { data: templateRows, error: templateError } = await supabase
    .from("sms_templates")
    .select("*")
    .order("name", { ascending: true })
    .limit(200);
  const tablesMissing = Boolean(logError || templateError);
  const allLogs = (logRows ?? []) as SmsLog[];
  const templates = (templateRows ?? []) as SmsTemplate[];

  const rangeStart = new Date(from + "T00:00:00+06:00").getTime();
  const rangeEnd = new Date(to + "T23:59:59+06:00").getTime();
  const logs = allLogs.filter((l) => {
    const t = new Date(l.sent_at).getTime();
    return t >= rangeStart && t <= rangeEnd;
  });

  const sent = logs.length;
  const delivered = logs.filter((l) => l.status === "delivered").length;
  const failed = logs.filter((l) => l.status === "failed").length;
  const cost = logs.reduce((s, l) => s + Number(l.cost || 0), 0);
  const uniqueRecipients = new Set(logs.map((l) => l.recipient)).size;

  const byType: Record<string, number> = {};
  for (const t of SMS_TYPES) byType[t] = 0;
  for (const l of logs) {
    if (l.type in byType) byType[l.type] += 1;
    else byType.Other += 1;
  }

  const perDay: Record<string, number> = {};
  for (const d of days) perDay[d] = 0;
  for (const l of logs) {
    const day = new Date(l.sent_at).toISOString().slice(0, 10);
    if (day in perDay) perDay[day] += 1;
  }
  const maxDay = Math.max(1, ...Object.values(perDay));

  const templateMap = new Map(templates.map((t) => [t.id, t]));
  const perTemplate = templates.map((t) => {
    const rows = logs.filter((l) => l.template_id === t.id);
    const d = rows.filter((l) => l.status === "delivered").length;
    return {
      template: t,
      sent: rows.length,
      delivered: d,
      cost: rows.reduce((s, l) => s + Number(l.cost || 0), 0),
    };
  });

  const editTemplate = editId ? templates.find((t) => t.id === editId) : undefined;

  // Recent leads for the "Log SMS" form (optional lead link).
  const { data: leadRows } = await supabase
    .from("leads")
    .select("id, name, mobile")
    .order("created_at", { ascending: false })
    .limit(100);
  const leads = (leadRows ?? []) as { id: string; name: string; mobile: string }[];

  return (
    <div className="space-y-4">
      <PageTitle
        title="SMS Dashboard"
        subtitle="SMS sent to admission leads — records only. No SMS sending provider is configured, so nothing on this page sends a message."
        action={
          admin ? (
            <a href="/sms?log=1" className={btnPrimary}>
              Log SMS
            </a>
          ) : undefined
        }
      />

      {tablesMissing && (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
          {MIGRATION_NOTE}
        </p>
      )}

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div>
            <label className={labelCls} htmlFor="from">Date Range — From</label>
            <input id="from" name="from" type="date" defaultValue={from} className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="to">To</label>
            <input id="to" name="to" type="date" defaultValue={to} className={inputCls} />
          </div>
          <button type="submit" className={btnPrimary}>Refresh Data</button>
        </form>
        <p className="text-xs text-slate-500 mt-2">
          {fmtDate(from)} → {fmtDate(to)} • Figures below are computed from the SMS log for this range.
        </p>
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <StatCard label="Total SMS Sent" value={fmtNum(sent)} />
        <StatCard label="Delivery Rate" value={pct(delivered, sent)} tone="green" />
        <StatCard label="Delivery Success" value={fmtNum(delivered)} tone="green" />
        <StatCard label="Failed" value={fmtNum(failed)} tone={failed > 0 ? "red" : "slate"} />
        <StatCard label="SMS Cost" value={fmtMoney(cost)} sub="৳0.50 per SMS by default" />
        <StatCard label="Unique Recipients" value={fmtNum(uniqueRecipients)} />
      </div>

      <div>
        <h2 className="font-bold mb-2">SMS by Type</h2>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {SMS_TYPES.map((t) => (
            <Card key={t}>
              <p className="text-xs font-semibold text-slate-500">{t}</p>
              <p className="text-2xl font-bold mt-1">{fmtNum(byType[t])}</p>
            </Card>
          ))}
        </div>
      </div>

      <Card>
        <h2 className="font-bold mb-3">Daily SMS Volume</h2>
        {days.length === 0 ? (
          <EmptyState text="No days in the selected range." />
        ) : sent === 0 ? (
          <EmptyState text="No SMS logged in this range." />
        ) : (
          <div className="flex items-end gap-1 h-32">
            {days.map((d) => (
              <div key={d} className="flex-1 flex flex-col items-center justify-end h-full" title={`${fmtDate(d)}: ${perDay[d]} SMS`}>
                <div
                  className="w-full bg-blue-500 rounded-t"
                  style={{ height: `${Math.max(2, (perDay[d] / maxDay) * 100)}%` }}
                />
                <span className="text-[10px] text-slate-400 mt-1">{d.slice(8, 10)}</span>
              </div>
            ))}
          </div>
        )}
        <p className="text-xs text-slate-500 mt-2">
          {fmtNum(sent)} SMS logged in the selected range.
        </p>
      </Card>

      {admin && showLogForm && (
        <Card>
          <h2 className="font-bold mb-2">Log SMS</h2>
          <p className="text-sm text-slate-600 mb-3">
            Record an SMS that was already sent outside this CRM. This only
            saves a log entry — it does not send anything.
          </p>
          <form action={logSms} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="lead_id">Lead (optional)</label>
              <select id="lead_id" name="lead_id" className={inputCls} defaultValue="">
                <option value="">No lead linked</option>
                {leads.map((l) => (
                  <option key={l.id} value={l.id}>{l.name} — {l.mobile}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="recipient">Recipient phone *</label>
              <input id="recipient" name="recipient" required placeholder="01XXXXXXXXX" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="template_id">Template</label>
              <select id="template_id" name="template_id" className={inputCls} defaultValue="">
                <option value="">No template</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>{t.name} ({t.type})</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="type">Type</label>
              <select id="type" name="type" className={inputCls} defaultValue="Other">
                {SMS_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="status">Status</label>
              <select id="status" name="status" className={inputCls} defaultValue="sent">
                <option value="sent">Sent</option>
                <option value="delivered">Delivered</option>
                <option value="failed">Failed</option>
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="cost">Cost (৳)</label>
              <input id="cost" name="cost" type="number" step="0.01" min="0" defaultValue="0.50" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="sent_at">Sent at</label>
              <input id="sent_at" name="sent_at" type="datetime-local" className={inputCls} />
            </div>
            <div className="sm:col-span-2 flex gap-2">
              <button type="submit" className={btnPrimary}>Save Log Entry</button>
              <a href="/sms" className={btnGhost}>Cancel</a>
            </div>
          </form>
        </Card>
      )}

      {admin && (
        <Card>
          <h2 className="font-bold mb-2">{editTemplate ? "Edit Template" : "New Template"}</h2>
          <form action={saveTemplate} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {editTemplate && <input type="hidden" name="id" value={editTemplate.id} />}
            <div>
              <label className={labelCls} htmlFor="name">Template name *</label>
              <input id="name" name="name" required defaultValue={editTemplate?.name ?? ""} placeholder="Welcome Message" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="ttype">Type</label>
              <select id="ttype" name="type" className={inputCls} defaultValue={editTemplate?.type ?? "Other"}>
                {SMS_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls} htmlFor="body">Message text *</label>
              <textarea id="body" name="body" required rows={3} defaultValue={editTemplate?.body ?? ""} placeholder="Dear {name}, welcome to Sonargaon University…" className={inputCls} />
            </div>
            <div className="sm:col-span-2 flex gap-2">
              <button type="submit" className={btnPrimary}>{editTemplate ? "Save Changes" : "Create Template"}</button>
              {editTemplate && <a href="/sms" className={btnGhost}>Cancel</a>}
            </div>
          </form>
        </Card>
      )}

      <Card>
        <h2 className="font-bold mb-3">SMS Templates</h2>
        {templates.length === 0 ? (
          <EmptyState text="No SMS templates found. Super Admin can create one above." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[640px]">
              <thead>
                <tr className="text-left text-slate-500 border-b">
                  <th className="py-2 pr-2">Template</th>
                  <th className="py-2 pr-2">Type</th>
                  <th className="py-2 pr-2 text-right">Sent</th>
                  <th className="py-2 pr-2 text-right">Delivered</th>
                  <th className="py-2 pr-2 text-right">Delivery Rate</th>
                  <th className="py-2 pr-2 text-right">Cost</th>
                  {admin && <th className="py-2 text-right">Action</th>}
                </tr>
              </thead>
              <tbody>
                {perTemplate.map((r) => (
                  <tr key={r.template.id} className="border-b last:border-0">
                    <td className="py-2 pr-2 font-semibold">{r.template.name}</td>
                    <td className="py-2 pr-2">{r.template.type}</td>
                    <td className="py-2 pr-2 text-right">{fmtNum(r.sent)}</td>
                    <td className="py-2 pr-2 text-right">{fmtNum(r.delivered)}</td>
                    <td className="py-2 pr-2 text-right font-bold">{pct(r.delivered, r.sent)}</td>
                    <td className="py-2 pr-2 text-right">{fmtMoney(r.cost)}</td>
                    {admin && (
                      <td className="py-2 text-right">
                        <a href={`/sms?edit=${r.template.id}`} className="text-blue-600 font-semibold">Edit</a>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-slate-500 mt-3">
          Sent / Delivered / Cost per template are computed from the SMS log for the selected date range.
        </p>
      </Card>

      <Card>
        <h2 className="font-bold mb-3">Recent SMS Logs</h2>
        {logs.length === 0 ? (
          <EmptyState text="No SMS logged in this range." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[640px]">
              <thead>
                <tr className="text-left text-slate-500 border-b">
                  <th className="py-2 pr-2">Recipient</th>
                  <th className="py-2 pr-2">Template</th>
                  <th className="py-2 pr-2">Type</th>
                  <th className="py-2 pr-2">Status</th>
                  <th className="py-2 pr-2 text-right">Cost</th>
                  <th className="py-2 text-right">Sent At</th>
                </tr>
              </thead>
              <tbody>
                {logs.slice(0, 25).map((l) => (
                  <tr key={l.id} className="border-b last:border-0">
                    <td className="py-2 pr-2 font-semibold">{l.recipient}</td>
                    <td className="py-2 pr-2">{l.template_id ? templateMap.get(l.template_id)?.name ?? "—" : "—"}</td>
                    <td className="py-2 pr-2">{l.type}</td>
                    <td className="py-2 pr-2"><Pill tone={smsStatusTone(l.status)}>{l.status}</Pill></td>
                    <td className="py-2 pr-2 text-right">{fmtMoney(Number(l.cost || 0))}</td>
                    <td className="py-2 text-right">{fmtDateTime(l.sent_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <p className="text-xs text-slate-500">
        Note: SMS sending is not recorded automatically — there is no SMS
        provider connected to this CRM. Super Admin records SMS that were
        sent outside the system here, with the delivery status the provider
        reported. No figure on this page comes from DataBrandix.
      </p>
    </div>
  );
}
