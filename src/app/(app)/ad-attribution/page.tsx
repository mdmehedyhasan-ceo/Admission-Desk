import Link from "next/link";
import { requireUser, canSeeAllLeads } from "@/lib/auth";
import { PageTitle, Card, StatCard, inputCls, labelCls, btnGhost } from "@/components/ui";

export const dynamic = "force-dynamic";

/* ------------------------------------------------------------------ */
/* Ad Attribution — DataBrandix spec, second pass (25 Dec 2026).       */
/* English only.                                                       */
/*                                                                     */
/* All figures below are REFERENCE figures from DataBrandix for        */
/* 26 Nov–25 Dec 2026, not live counts from this CRM. Live attribution */
/* is not possible here yet: leads have NO ad_name / ad_set / campaign */
/* column, there is NO google_ads source value, and admissions carry   */
/* no source of their own.                                             */
/* ------------------------------------------------------------------ */

const REF_FROM = "2026-11-26";
const REF_TO = "2026-12-25";

/** Source, leads, contacted, visited, admitted. */
const SOURCE_ROWS = [
  { source: "Meta Ads", leads: 3998, contacted: 2512, visited: 60, admitted: 35 },
  { source: "Direct/organic", leads: 388, contacted: 220, visited: 18, admitted: 14 },
  { source: "Other campaign", leads: 18, contacted: 6, visited: 2, admitted: 2 },
] as const;

const TOTAL_ROW = { source: "Total", leads: 4404, contacted: 2738, visited: 80, admitted: 51 };

/** Campaign, leads, admissions (null = not captured in the spec). */
const CAMPAIGN_ROWS: { campaign: string; leads: number; admitted: number | null }[] = [
  { campaign: "(none)", leads: 2314, admitted: 20 },
  { campaign: "FL27_SU_WebLead", leads: 1379, admitted: 9 },
  { campaign: "FL27 | SU | Lead | football 1", leads: 303, admitted: null },
  { campaign: "Interview activity", leads: 229, admitted: null },
  { campaign: "Text zoom", leads: 179, admitted: null },
];

function fmtNum(n: number): string {
  return n.toLocaleString("en-US");
}

function pct(n: number, d: number): string {
  if (d === 0) return "0.0%";
  return `${((n / d) * 100).toFixed(1)}%`;
}

function fmtDateLabel(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}-${m}-${y}`;
}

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

  const from = /^\d{4}-\d{2}-\d{2}$/.test(params.from ?? "") ? params.from! : REF_FROM;
  const to = /^\d{4}-\d{2}-\d{2}$/.test(params.to ?? "") ? params.to! : REF_TO;
  const isRefRange = from === REF_FROM && to === REF_TO;

  return (
    <div className="space-y-4">
      <PageTitle
        title="Ad Attribution"
        subtitle={`${fmtDateLabel(from)} to ${fmtDateLabel(to)}`}
        action={
          <Link href={`/ad-attribution?from=${REF_FROM}&to=${REF_TO}`} className={btnGhost}>
            Refresh Data
          </Link>
        }
      />

      {/* Filters */}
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
          Reference — DataBrandix, {fmtDateLabel(REF_FROM)} to {fmtDateLabel(REF_TO)}.
          The figures below are the reference figures for that range and do not
          change with the date filter. Live attribution is not stored in this
          CRM: leads have no campaign or ad-name column and there is no Google
          Ads source value.
        </p>
        {!isRefRange && (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2 mt-2">
            The selected range is outside the reference range above, so the
            figures below do not cover it. They are the DataBrandix reference
            for 26-11-2026 to 25-12-2026 only.
          </p>
        )}
      </Card>

      {/* Summary cards — reference figures */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Total Leads" value={fmtNum(TOTAL_ROW.leads)} />
        <StatCard label="Admissions" value={fmtNum(TOTAL_ROW.admitted)} tone="green" />
        <StatCard
          label="Conversion Rate"
          value={pct(TOTAL_ROW.admitted, TOTAL_ROW.leads)}
          tone="green"
        />
        <StatCard
          label="Meta Ads"
          value={`${fmtNum(3998)} leads`}
          sub={`${pct(35, 3998)} admission`}
        />
        <StatCard label="Google Ads" value="0 leads" sub="No Google Ads source" />
      </div>
      <p className="text-xs text-slate-500">
        Summary cards are Reference — DataBrandix, 26 Nov–25 Dec 2026.
      </p>

      {/* Leads by source — reference figures */}
      <Card>
        <h2 className="font-bold mb-2">Leads by Source — Reference — DataBrandix</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[640px]">
            <thead>
              <tr className="text-left text-slate-500 border-b">
                <th className="py-2 pr-2">Source</th>
                <th className="py-2 pr-2 text-right">Leads</th>
                <th className="py-2 pr-2 text-right">Contacted</th>
                <th className="py-2 pr-2 text-right">Visited</th>
                <th className="py-2 pr-2 text-right">Admitted</th>
                <th className="py-2 text-right">Conversion</th>
              </tr>
            </thead>
            <tbody>
              {SOURCE_ROWS.map((r) => (
                <tr key={r.source} className="border-b last:border-0">
                  <td className="py-2 pr-2 font-semibold">{r.source}</td>
                  <td className="py-2 pr-2 text-right">{fmtNum(r.leads)}</td>
                  <td className="py-2 pr-2 text-right">{fmtNum(r.contacted)}</td>
                  <td className="py-2 pr-2 text-right">{fmtNum(r.visited)}</td>
                  <td className="py-2 pr-2 text-right">{fmtNum(r.admitted)}</td>
                  <td className="py-2 text-right font-bold">{pct(r.admitted, r.leads)}</td>
                </tr>
              ))}
              <tr className="border-b last:border-0 font-bold bg-slate-50">
                <td className="py-2 pr-2">{TOTAL_ROW.source}</td>
                <td className="py-2 pr-2 text-right">{fmtNum(TOTAL_ROW.leads)}</td>
                <td className="py-2 pr-2 text-right">{fmtNum(TOTAL_ROW.contacted)}</td>
                <td className="py-2 pr-2 text-right">{fmtNum(TOTAL_ROW.visited)}</td>
                <td className="py-2 pr-2 text-right">{fmtNum(TOTAL_ROW.admitted)}</td>
                <td className="py-2 text-right">{pct(TOTAL_ROW.admitted, TOTAL_ROW.leads)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      {/* Top campaigns — reference figures */}
      <Card>
        <h2 className="font-bold mb-2">Top Campaigns — Reference — DataBrandix</h2>
        <p className="text-xs text-slate-500 mb-3">
          Admissions per campaign were only captured for the first two
          campaigns in the spec; the rest show “—”.
        </p>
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
              {CAMPAIGN_ROWS.map((r) => (
                <tr key={r.campaign} className="border-b last:border-0">
                  <td className="py-2 pr-2 font-semibold">{r.campaign}</td>
                  <td className="py-2 pr-2 text-right">{fmtNum(r.leads)}</td>
                  <td className="py-2 pr-2 text-right">
                    {r.admitted === null ? "—" : fmtNum(r.admitted)}
                  </td>
                  <td className="py-2 text-right font-bold">
                    {r.admitted === null ? "—" : pct(r.admitted, r.leads)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Conversion health — reference figures */}
      <Card>
        <h2 className="font-bold mb-2">Conversion Health — Reference — DataBrandix</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[560px]">
            <thead>
              <tr className="text-left text-slate-500 border-b">
                <th className="py-2 pr-2">Source</th>
                <th className="py-2 pr-2 text-right">Leads Sent</th>
                <th className="py-2 pr-2 text-right">Failed</th>
                <th className="py-2 text-right">Skipped</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b last:border-0">
                <td className="py-2 pr-2 font-semibold">Meta Ads</td>
                <td className="py-2 pr-2 text-right">{fmtNum(3501)}</td>
                <td className="py-2 pr-2 text-right">0</td>
                <td className="py-2 text-right">0</td>
              </tr>
              <tr className="border-b last:border-0">
                <td className="py-2 pr-2 font-semibold">Google Ads</td>
                <td className="py-2 pr-2 text-right">None</td>
                <td className="py-2 pr-2 text-right">0</td>
                <td className="py-2 text-right">0</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-xs text-slate-500 mt-3">
          Nothing failed or was skipped in the reference period.
        </p>
      </Card>
    </div>
  );
}
