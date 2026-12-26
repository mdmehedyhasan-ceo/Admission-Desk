import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, StatCard, EmptyState, Pill, inputCls, labelCls, btnPrimary, btnGhost } from "@/components/ui";
import { createEmailCampaign, markEmailCampaignSent, cancelEmailCampaign } from "./actions";
import {
  CAMPAIGN_TYPES,
  CAMPAIGN_STATUSES,
  MIGRATION_NOTE,
  isSuperAdmin,
  fmtNum,
  fmtDate,
  fmtDateTime,
  pct,
  campaignStatusTone,
  type EmailCampaign,
} from "../sms/messaging-helpers";

export const dynamic = "force-dynamic";

export default async function EmailCampaignsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const admin = isSuperAdmin(session);
  const supabase = await createServerSupabase();

  const q = (params.q ?? "").trim().toLowerCase();
  const status = params.status ?? "";
  const type = params.type ?? "";
  const showForm = params.create === "1";

  const { data: campaignRows, error } = await supabase
    .from("email_campaigns")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);
  const tablesMissing = Boolean(error);
  const all = (campaignRows ?? []) as EmailCampaign[];

  const campaigns = all.filter((c) => {
    if (q && !c.name.toLowerCase().includes(q)) return false;
    if (status && c.status !== status) return false;
    if (type && c.type !== type) return false;
    return true;
  });

  const active = all.filter((c) => c.status === "Scheduled" || c.status === "Sending").length;
  const totalSent = all.reduce((s, c) => s + Number(c.sent || 0), 0);
  const totalOpened = all.reduce((s, c) => s + Number(c.opened || 0), 0);

  return (
    <div className="space-y-4">
      <PageTitle
        title="Email Campaigns"
        subtitle="Bulk email campaigns to admission leads — records only. No email sending provider is configured, so creating a campaign never sends an email."
        action={
          admin ? (
            <a href="/email-campaigns?create=1" className={btnPrimary}>
              Create Campaign
            </a>
          ) : undefined
        }
      />

      {tablesMissing && (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
          {MIGRATION_NOTE}
        </p>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Total Campaigns" value={fmtNum(all.length)} />
        <StatCard label="Active Campaigns" value={fmtNum(active)} tone="blue" />
        <StatCard label="Total Emails Sent" value={fmtNum(totalSent)} />
        <StatCard label="Open Rate" value={pct(totalOpened, totalSent)} tone="green" />
      </div>

      {admin && showForm && (
        <Card>
          <h2 className="font-bold mb-2">Create Campaign</h2>
          <p className="text-sm text-slate-600 mb-3">
            This records a campaign plan only. Nothing is sent — there is no
            email provider connected. When the emails have actually gone out
            through the provider, use “Mark as sent” on the campaign row to
            record the result. Note: most leads have no usable email address,
            so audiences are usually small.
          </p>
          <form action={createEmailCampaign} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="name">Campaign name *</label>
              <input id="name" name="name" required placeholder="Spring 2027 Admission Offer" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="type">Type</label>
              <select id="type" name="type" className={inputCls} defaultValue="Promotional">
                {CAMPAIGN_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="template">Template</label>
              <input id="template" name="template" placeholder="Admission Offer — Spring 2027" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="audience">Audience</label>
              <input id="audience" name="audience" placeholder="All Spring 2027 leads with email" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="status">Status</label>
              <select id="status" name="status" className={inputCls} defaultValue="Draft">
                {CAMPAIGN_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="recipients">Recipients</label>
              <input id="recipients" name="recipients" type="number" min="0" defaultValue="0" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="scheduled_at">Scheduled for</label>
              <input id="scheduled_at" name="scheduled_at" type="datetime-local" className={inputCls} />
            </div>
            <div className="sm:col-span-2 flex gap-2">
              <button type="submit" className={btnPrimary}>Create Campaign</button>
              <a href="/email-campaigns" className={btnGhost}>Cancel</a>
            </div>
          </form>
        </Card>
      )}

      <Card>
        <form method="get" className="flex flex-wrap gap-2">
          <input
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Search campaigns"
            className="flex-1 min-w-48 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <select name="status" defaultValue={status} className="rounded-lg border border-slate-300 px-2 py-2 bg-white text-sm">
            <option value="">All Status</option>
            {CAMPAIGN_STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select name="type" defaultValue={type} className="rounded-lg border border-slate-300 px-2 py-2 bg-white text-sm">
            <option value="">All Types</option>
            {CAMPAIGN_TYPES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          <button type="submit" className={btnPrimary}>Filter</button>
        </form>
      </Card>

      <Card>
        <h2 className="font-bold mb-3">Campaigns</h2>
        {campaigns.length === 0 ? (
          <EmptyState text={tablesMissing ? "No campaigns found — messaging tables are not set up yet." : "No campaigns found. Super Admin can create one with the Create Campaign button."} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[860px]">
              <thead>
                <tr className="text-left text-slate-500 border-b">
                  <th className="py-2 pr-2">Campaign Name</th>
                  <th className="py-2 pr-2">Template</th>
                  <th className="py-2 pr-2">Status</th>
                  <th className="py-2 pr-2">Audience</th>
                  <th className="py-2 pr-2 text-right">Sent</th>
                  <th className="py-2 pr-2 text-right">Delivered</th>
                  <th className="py-2 pr-2 text-right">Opened</th>
                  <th className="py-2 pr-2 text-right">Open Rate</th>
                  <th className="py-2 pr-2">Scheduled / Started</th>
                  <th className="py-2 pr-2">Created At</th>
                  {admin && <th className="py-2 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {campaigns.map((c) => (
                  <tr key={c.id} className="border-b last:border-0">
                    <td className="py-2 pr-2 font-semibold">{c.name}</td>
                    <td className="py-2 pr-2">{c.template || "—"}</td>
                    <td className="py-2 pr-2"><Pill tone={campaignStatusTone(c.status)}>{c.status}</Pill></td>
                    <td className="py-2 pr-2">{c.audience || "—"}</td>
                    <td className="py-2 pr-2 text-right">{fmtNum(c.sent)}</td>
                    <td className="py-2 pr-2 text-right">{fmtNum(c.delivered)}</td>
                    <td className="py-2 pr-2 text-right">{fmtNum(c.opened)}</td>
                    <td className="py-2 pr-2 text-right font-bold">{pct(Number(c.opened || 0), Number(c.sent || 0))}</td>
                    <td className="py-2 pr-2">{c.started_at ? fmtDateTime(c.started_at) : c.scheduled_at ? fmtDateTime(c.scheduled_at) : "—"}</td>
                    <td className="py-2 pr-2">{fmtDate(c.created_at)}</td>
                    {admin && (
                      <td className="py-2 text-right whitespace-nowrap">
                        {c.status !== "Sent" && c.status !== "Cancelled" && (
                          <form action={markEmailCampaignSent} className="inline">
                            <input type="hidden" name="id" value={c.id} />
                            <button type="submit" className="text-blue-600 font-semibold mr-3" title="Records the campaign as sent. Does not send any email.">
                              Mark as sent
                            </button>
                          </form>
                        )}
                        {c.status !== "Cancelled" && c.status !== "Sent" && (
                          <form action={cancelEmailCampaign} className="inline">
                            <input type="hidden" name="id" value={c.id} />
                            <button type="submit" className="text-red-600 font-semibold">Cancel</button>
                          </form>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-slate-500 mt-3">
          “Mark as sent” only records the campaign status — it does not send
          any email. Sent / Delivered / Opened counts are the numbers recorded
          for each campaign after the provider run. Failed / skipped counts
          are stored per campaign in the database.
        </p>
      </Card>
    </div>
  );
}
