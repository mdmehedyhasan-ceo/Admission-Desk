import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canSeeAllLeads } from "@/lib/auth";
import { PageTitle, Card, StatCard, EmptyState, inputCls, labelCls, btnGhost } from "@/components/ui";
import {
  MIGRATION_NOTE,
  fmtNum,
  fmtDate,
  pct,
  dhakaToday,
  type SmsLog,
  type EmailCampaign,
} from "../sms/messaging-helpers";

export const dynamic = "force-dynamic";

/* ------------------------------------------------------------------ */
/* Ad Attribution — computed LIVE from this CRM's own data.            */
/* No DataBrandix reference figures remain on this page.               */
/*                                                                     */
/* Sources: leads (source, stage, created_at) + the ad-attribution     */
/* columns leads.ad_name / ad_set_name / campaign_name (added by the    */
/* P4 migration 20261226-fullaccess-messaging.sql; ad_name and         */
/* ad_set_name were first proposed in 20261225-databrandix-parity.sql) */
/* + sms_logs and email_campaigns for the messaging delivery summary.  */
/* Until the migration runs, leads carry no campaign values, so every  */
/* lead groups under "(no campaign recorded)" and the page says so.    */
/* Admissions = leads whose stage is "admitted".                      */
/* ------------------------------------------------------------------ */

const SOURCE_LABELS: Record<string, string> = {
  web: "Website",
  facebook: "Facebook / Meta Ads",
  referral: "Referral",
  walk_in: "Walk-in",
  phone: "Phone Call",
};

type LeadRow = {
  id: string;
  source: string;
  stage: string;
  created_at: string;
  ad_name?: string | null;
  ad_set_name?: string | null;
  campaign_name?: string | null;
};

export default async function AdAttributionPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const session = await requireUser();
  const params = await searchParams;

  const isAdmin = canSeeAllLeads(session);
  if (!isAdmin) {
    return (
      <div className="space-y-4">
        <PageTitle title="Ad Attribution" subtitle="Leads and admissions by source" />
        <Card>
          <h2 className="font-bold mb-2">Not authorised</h2>
          <p className="text-sm text-slate-600">
            Ad Attribution is available to Super Admin and Coordinator roles
            only. Your own numbers are on{" "}
            <Link href="/performance" className="text-blue-600 font-semibold">
              My Performance
            </Link>
            .
          </p>
        </Card>
      </div>
    );
  }

  const supabase = await createServerSupabase();
  const today = dhakaToday();
  const from = /^\d{4}-\d{2}-\d{2}$/.test(params.from ?? "") ? params.from! : today.slice(0, 8) + "01";
  const to = /^\d{4}-\d{2}-\d{2}$/.test(params.to ?? "") ? params.to! : today;

  // Leads with ad-attribution columns when the migration has run; fall back
  // to the base columns when it has not.
  let leadRows: LeadRow[] = [];
  let attributionColumns = false;
  const { data: withAds, error: withAdsError } = await supabase
    .from("leads")
    .select("id, source, stage, created_at, ad_name, ad_set_name, campaign_name")
    .order("created_at", { ascending: false })
    .limit(2000);
  if (withAdsError) {
    const { data: base } = await supabase
      .from("leads")
      .select("id, source, stage, created_at")
      .order("created_at", { ascending: false })
      .limit(2000);
    leadRows = (base ?? []) as LeadRow[];
  } else {
    leadRows = (withAds ?? []) as LeadRow[];
    attributionColumns = true;
  }

  const rangeStart = new Date(from + "T00:00:00+06:00").getTime();
  const rangeEnd = new Date(to + "T23:59:59+06:00").getTime();
  const leads = leadRows.filter((l) => {
    const t = new Date(l.created_at).getTime();
    return t >= rangeStart && t <= rangeEnd;
  });

  const totalLeads = leads.length;
  const admissions = leads.filter((l) => l.stage === "admitted").length;

  const metaLeads = leads.filter((l) => l.source === "facebook").length;
  const metaAdmitted = leads.filter((l) => l.source === "facebook" && l.stage === "admitted").length;
  // This CRM has no Google Ads source value (leads.source only allows
  // web / facebook / referral / walk_in / phone), so Google Ads is 0.
  const googleLeads = 0;

  // Leads by source.
  const bySource = new Map<string, { leads: number; admitted: number }>();
  for (const l of leads) {
    const row = bySource.get(l.source) ?? { leads: 0, admitted: 0 };
    row.leads += 1;
    if (l.stage === "admitted") row.admitted += 1;
    bySource.set(l.source, row);
  }
  const sourceRows = [...bySource.entries()]
    .map(([source, v]) => ({ source, ...v }))
    .sort((a, b) => b.leads - a.leads);

  // Top campaigns: campaign_name, else ad_name, else "(no campaign recorded)".
  const byCampaign = new Map<string, { leads: number; admitted: number }>();
  for (const l of leads) {
    const campaign = (l.campaign_name ?? "").trim() || (l.ad_name ?? "").trim() || "(no campaign recorded)";
    const row = byCampaign.get(campaign) ?? { leads: 0, admitted: 0 };
    row.leads += 1;
    if (l.stage === "admitted") row.admitted += 1;
    byCampaign.set(campaign, row);
  }
  const campaignRows = [...byCampaign.entries()]
    .map(([campaign, v]) => ({ campaign, ...v }))
    .sort((a, b) => b.leads - a.leads)
    .slice(0, 20);

  // Messaging delivery summary (live from sms_logs / email_campaigns).
  const { data: smsRows, error: smsError } = await supabase
    .from("sms_logs")
    .select("status, cost, sent_at")
    .gte("sent_at", from + "T00:00:00+06:00")
    .lte("sent_at", to + "T23:59:59+06:00")
    .limit(2000);
  const { data: emailRows, error: emailError } = await supabase
    .from("email_campaigns")
    .select("sent, delivered, opened, failed, skipped, created_at")
    .order("created_at", { ascending: false })
    .limit(500);
  const messagingMissing = Boolean(smsError || emailError);
  const smsLogs = (smsRows ?? []) as Pick<SmsLog, "status" | "cost" | "sent_at">[];
  const emailCampaigns = (emailRows ?? []) as Pick<EmailCampaign, "sent" | "delivered" | "opened" | "failed" | "skipped" | "created_at">[];
  const smsSent = smsLogs.length;
  const smsDelivered = smsLogs.filter((l) => l.status === "delivered").length;
  const smsFailed = smsLogs.filter((l) => l.status === "failed").length;
  const emailSent = emailCampaigns.reduce((s, c) => s + Number(c.sent || 0), 0);
  const emailDelivered = emailCampaigns.reduce((s, c) => s + Number(c.delivered || 0), 0);
  const emailOpened = emailCampaigns.reduce((s, c) => s + Number(c.opened || 0), 0);
  const emailFailed = emailCampaigns.reduce((s, c) => s + Number(c.failed || 0), 0);

  return (
    <div className="space-y-4">
      <PageTitle
        title="Ad Attribution"
        subtitle={`${fmtDate(from)} to ${fmtDate(to)} — computed live from this CRM's leads`}
        action={
          <Link href="/ad-attribution" className={btnGhost}>
            Refresh Data
          </Link>
        }
      />

      {!attributionColumns && (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
          Campaign columns (ad_name, ad_set_name, campaign_name) are not set
          up on leads yet — {MIGRATION_NOTE} Until then every lead groups
          under “(no campaign recorded)” below.
        </p>
      )}

      <Card>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="from" className={labelCls}>
              Date Range — From
            </label>
            <input
              id="from"
              name="from"
              type="date"
              defaultValue={from}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="to" className={labelCls}>
              To
            </label>
            <input
              id="to"
              name="to"
              type="date"
              defaultValue={to}
              className={inputCls}
            />
          </div>
          <button type="submit" className={btnGhost}>
            Apply
          </button>
        </form>
        <p className="text-xs text-slate-500 mt-3">
          Admissions are leads whose stage is “admitted”. Campaigns come from
          the campaign_name / ad_name recorded on each lead at import — leads
          imported before those columns existed have no campaign.
        </p>
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Total Leads" value={fmtNum(totalLeads)} />
        <StatCard label="Admissions" value={fmtNum(admissions)} tone="green" />
        <StatCard
          label="Conversion Rate"
          value={pct(admissions, totalLeads)}
          tone="green"
        />
        <StatCard
          label="Facebook / Meta Ads"
          value={`${fmtNum(metaLeads)} leads`}
          sub={`${pct(metaAdmitted, metaLeads)} admission`}
        />
        <StatCard label="Google Ads" value={`${fmtNum(googleLeads)} leads`} sub="No Google Ads source" />
      </div>

      <Card>
        <h2 className="font-bold mb-2">Leads by Source</h2>
        {sourceRows.length === 0 ? (
          <EmptyState text="No leads in the selected range." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[560px]">
              <thead>
                <tr className="text-left text-slate-500 border-b">
                  <th className="py-2 pr-2">Source</th>
                  <th className="py-2 pr-2 text-right">Leads</th>
                  <th className="py-2 pr-2 text-right">Admitted</th>
                  <th className="py-2 text-right">Conversion</th>
                </tr>
              </thead>
              <tbody>
                {sourceRows.map((r) => (
                  <tr key={r.source} className="border-b last:border-0">
                    <td className="py-2 pr-2 font-semibold">{SOURCE_LABELS[r.source] ?? r.source}</td>
                    <td className="py-2 pr-2 text-right">{fmtNum(r.leads)}</td>
                    <td className="py-2 pr-2 text-right">{fmtNum(r.admitted)}</td>
                    <td className="py-2 text-right font-bold">{pct(r.admitted, r.leads)}</td>
                  </tr>
                ))}
                <tr className="border-b last:border-0 font-bold bg-slate-50">
                  <td className="py-2 pr-2">Total</td>
                  <td className="py-2 pr-2 text-right">{fmtNum(totalLeads)}</td>
                  <td className="py-2 pr-2 text-right">{fmtNum(admissions)}</td>
                  <td className="py-2 text-right">{pct(admissions, totalLeads)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <h2 className="font-bold mb-2">Top Campaigns</h2>
        {!attributionColumns && (
          <p className="text-xs text-slate-500 mb-3">
            Campaign grouping is unavailable until the P4 migration adds the
            campaign columns to leads.
          </p>
        )}
        {campaignRows.length === 0 ? (
          <EmptyState text="No leads in the selected range." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[560px]">
              <thead>
                <tr className="text-left text-slate-500 border-b">
                  <th className="py-2 pr-2">Campaign</th>
                  <th className="py-2 pr-2 text-right">Leads</th>
                  <th className="py-2 pr-2 text-right">Admissions</th>
                  <th className="py-2 text-right">Conversion</th>
                </tr>
              </thead>
              <tbody>
                {campaignRows.map((r) => (
                  <tr key={r.campaign} className="border-b last:border-0">
                    <td className="py-2 pr-2 font-semibold">{r.campaign}</td>
                    <td className="py-2 pr-2 text-right">{fmtNum(r.leads)}</td>
                    <td className="py-2 pr-2 text-right">{fmtNum(r.admitted)}</td>
                    <td className="py-2 text-right font-bold">{pct(r.admitted, r.leads)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <h2 className="font-bold mb-2">Conversion Health</h2>
        {sourceRows.length === 0 ? (
          <EmptyState text="No leads in the selected range." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[560px]">
              <thead>
                <tr className="text-left text-slate-500 border-b">
                  <th className="py-2 pr-2">Source</th>
                  <th className="py-2 pr-2 text-right">Leads</th>
                  <th className="py-2 pr-2 text-right">Admissions</th>
                  <th className="py-2 text-right">Conversion</th>
                </tr>
              </thead>
              <tbody>
                {sourceRows.map((r) => (
                  <tr key={r.source} className="border-b last:border-0">
                    <td className="py-2 pr-2 font-semibold">{SOURCE_LABELS[r.source] ?? r.source}</td>
                    <td className="py-2 pr-2 text-right">{fmtNum(r.leads)}</td>
                    <td className="py-2 pr-2 text-right">{fmtNum(r.admitted)}</td>
                    <td className="py-2 text-right font-bold">{pct(r.admitted, r.leads)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-slate-500 mt-3">
          Conversion = admitted leads ÷ all leads for that source, in the
          selected range.
        </p>
      </Card>

      <Card>
        <h2 className="font-bold mb-2">Messaging Delivery</h2>
        {messagingMissing ? (
          <EmptyState text="No messaging data yet — messaging tables are not set up. Run the P4 migration to record SMS and email delivery." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[560px]">
              <thead>
                <tr className="text-left text-slate-500 border-b">
                  <th className="py-2 pr-2">Channel</th>
                  <th className="py-2 pr-2 text-right">Sent</th>
                  <th className="py-2 pr-2 text-right">Delivered</th>
                  <th className="py-2 pr-2 text-right">Failed</th>
                  <th className="py-2 text-right">Opened</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b last:border-0">
                  <td className="py-2 pr-2 font-semibold">SMS</td>
                  <td className="py-2 pr-2 text-right">{fmtNum(smsSent)}</td>
                  <td className="py-2 pr-2 text-right">{fmtNum(smsDelivered)}</td>
                  <td className="py-2 pr-2 text-right">{fmtNum(smsFailed)}</td>
                  <td className="py-2 text-right">—</td>
                </tr>
                <tr className="border-b last:border-0">
                  <td className="py-2 pr-2 font-semibold">Email</td>
                  <td className="py-2 pr-2 text-right">{fmtNum(emailSent)}</td>
                  <td className="py-2 pr-2 text-right">{fmtNum(emailDelivered)}</td>
                  <td className="py-2 pr-2 text-right">{fmtNum(emailFailed)}</td>
                  <td className="py-2 text-right">{fmtNum(emailOpened)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-slate-500 mt-3">
          SMS figures are from the SMS log; email figures are the recorded
          totals of all email campaigns. These are delivery records only —
          no messages are sent from this CRM.
        </p>
      </Card>
    </div>
  );
}
