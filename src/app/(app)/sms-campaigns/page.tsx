import { requireUser, canWrite } from "@/lib/auth";
import { PageTitle, Card } from "@/components/ui";
import { btnBlue } from "../support-desk/en-format";

export const dynamic = "force-dynamic";

const STATUSES = ["Draft", "Scheduled", "Sending", "Sent", "Failed", "Cancelled"];
const TYPES = ["Promotional", "Transactional", "Reminder", "Follow-up"];

export default async function SmsCampaignsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const q = params.q ?? "";
  const status = params.status ?? "";
  const type = params.type ?? "";
  const showForm = params.create === "1";
  const writable = canWrite(session);

  // No campaign table exists in the schema. The figures below are
  // REFERENCE figures from DataBrandix (second pass, 25 Dec 2026):
  // 14 campaigns in total; only the Cashback campaign was captured in
  // detail (Sending, 5,235 recipients). SU Spring 2027 campaigns were
  // Completed/Cancelled with up to 12,513 recipients. The other campaign
  // names were not recorded in the spec, so they are not listed here.
  return (
    <div className="space-y-4">
      <PageTitle
        title="SMS Campaigns"
        subtitle="Bulk SMS campaigns sent to admission leads."
        action={
          writable ? (
            <a href={`/sms-campaigns?create=1${q ? `&q=${encodeURIComponent(q)}` : ""}${status ? `&status=${status}` : ""}${type ? `&type=${type}` : ""}`} className={btnBlue}>
              New Campaign
            </a>
          ) : undefined
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <p className="text-xs font-semibold text-slate-500">Total Campaigns</p>
          <p className="text-2xl font-bold mt-1">14</p>
          <p className="text-xs text-slate-500 mt-1">Reference — DataBrandix</p>
        </Card>
        <Card>
          <p className="text-xs font-semibold text-slate-500">Active Campaigns</p>
          <p className="text-2xl font-bold mt-1">—</p>
          <p className="text-xs text-slate-500 mt-1">Not reported in the spec</p>
        </Card>
        <Card>
          <p className="text-xs font-semibold text-slate-500">Total SMS Sent</p>
          <p className="text-2xl font-bold mt-1">—</p>
          <p className="text-xs text-slate-500 mt-1">Not reported in the spec</p>
        </Card>
        <Card>
          <p className="text-xs font-semibold text-slate-500">Total Cost</p>
          <p className="text-2xl font-bold mt-1">—</p>
          <p className="text-xs text-slate-500 mt-1">Cost figures hidden</p>
        </Card>
      </div>

      {showForm && writable && (
        <Card>
          <h2 className="font-bold mb-2">Create Campaign</h2>
          <p className="text-sm text-slate-600">
            Campaigns cannot be created yet. There is no SMS campaign table in the database — no table stores campaign names,
            message text, recipients, status or send results. Add an sms_campaigns table first, then this form can save a
            campaign.
          </p>
          <a href="/sms-campaigns" className="inline-block mt-3 text-sm font-semibold text-blue-600">Close</a>
        </Card>
      )}

      <Card>
        <form method="get" className="flex flex-wrap gap-2">
          <input
            name="q"
            defaultValue={q}
            placeholder="Search campaigns"
            className="flex-1 min-w-48 rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <select name="status" defaultValue={status} className="rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm">
            <option value="">All Status</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select name="type" defaultValue={type} className="rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm">
            <option value="">All Types</option>
            {TYPES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          <button type="submit" className={btnBlue}>Filter</button>
        </form>
      </Card>

      <Card>
        <h2 className="font-bold mb-1">Campaigns — Reference — DataBrandix</h2>
        <p className="text-xs text-slate-500 mb-3">
          Only the Cashback campaign was captured in detail in the spec. The
          other 13 campaign names were not recorded, so they are not listed.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-slate-500 border-b">
                <th className="py-2 pr-2 font-semibold">Campaign</th>
                <th className="py-2 pr-2 font-semibold">Template</th>
                <th className="py-2 pr-2 font-semibold">Status</th>
                <th className="py-2 pr-2 font-semibold">Recipients</th>
                <th className="py-2 pr-2 font-semibold">Scheduled For</th>
                <th className="py-2 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b last:border-0">
                <td className="py-2.5 pr-2 font-semibold">Cashback campaign</td>
                <td className="py-2.5 pr-2">—</td>
                <td className="py-2.5 pr-2">
                  <span className="inline-block text-xs font-semibold rounded-full px-2.5 py-0.5 bg-blue-100 text-blue-800">Sending</span>
                </td>
                <td className="py-2.5 pr-2">5,235</td>
                <td className="py-2.5 pr-2">—</td>
                <td className="py-2.5 whitespace-nowrap">
                  <button
                    type="button"
                    disabled
                    title="No campaign detail is stored in this CRM yet."
                    className="text-slate-400 font-semibold mr-3 cursor-not-allowed"
                  >
                    Review
                  </button>
                  <button
                    type="button"
                    disabled
                    title="No campaign detail is stored in this CRM yet."
                    className="text-slate-400 font-semibold cursor-not-allowed"
                  >
                    Report
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        {writable && (
          <p className="text-center pb-2 mt-3">
            <a href="/sms-campaigns?create=1" className={btnBlue}>New Campaign</a>
          </p>
        )}
      </Card>

      <p className="text-xs text-slate-500">
        Note: there is no SMS campaign table in the database, so no campaigns can be listed or created yet. The Cashback
        row above is a reference figure from DataBrandix, not a live campaign in this CRM. SU Spring 2027 campaigns were
        Completed/Cancelled with up to 12,513 recipients.
      </p>
    </div>
  );
}
