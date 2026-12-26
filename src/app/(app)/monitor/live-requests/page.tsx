import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, EmptyState, Pill, DataTableShell, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { addSupportRequest, updateSupportRequestStatus } from "../actions";
import { escapeLike, type SupportRequest } from "../monitor-lib";

export const dynamic = "force-dynamic";

const STATUS_TONE: Record<string, "green" | "blue" | "amber" | "slate"> = {
  open: "amber",
  in_progress: "blue",
  resolved: "green",
  closed: "slate",
};

/**
 * Live Support Requests — records from support_requests (new table in the
 * P8 migration). A request is a record only: there is no live-chat widget
 * or public intake form connected, so requests are logged here by a Super
 * Admin until one exists.
 */
export default async function LiveRequestsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const status = params.status ?? "all";
  const search = params.search ?? "";
  const supabase = await createServerSupabase();
  const isSuperAdmin = session.profile?.role === "super_admin";

  let query = supabase
    .from("support_requests")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);
  if (status !== "all") query = query.eq("status", status);
  if (search) query = query.ilike("requester_name", `%${escapeLike(search)}%`);

  const { data, error } = await query;
  const rows = (data ?? []) as SupportRequest[];
  const openCount = rows.filter((r) => r.status === "open").length;

  return (
    <div className="space-y-4">
      <PageHeader title="Live Support Requests" breadcrumb="Monitor Center • Live Support Requests" />

      <Card>
        <p className="text-sm text-slate-600">
          Support requests logged for the admission office. There is no live-chat widget or public intake form
          connected yet, so requests are recorded here by a Super Admin — nothing arrives automatically.
        </p>
        {error && (
          <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3">
            The support_requests table is not set up yet — migration 20261226-fullaccess-monitor-reports.sql is
            proposal-only and has not been run.
          </p>
        )}
      </Card>

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div>
            <label className={labelCls} htmlFor="status">Status</label>
            <select id="status" name="status" defaultValue={status} className={inputCls}>
              <option value="all">All</option>
              <option value="open">Open</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
              <option value="closed">Closed</option>
            </select>
          </div>
          <div className="flex-1 min-w-40">
            <label className={labelCls} htmlFor="search">Search requester</label>
            <input id="search" name="search" defaultValue={search} placeholder="Name" className={inputCls} />
          </div>
          <button type="submit" className={btnPrimary}>Filter</button>
        </form>
        <p className="text-xs text-slate-500 mt-3">
          {rows.length} request{rows.length === 1 ? "" : "s"} ({openCount} open).
        </p>
      </Card>

      {rows.length === 0 ? (
        <Card>
          <EmptyState text="No support requests yet." />
        </Card>
      ) : (
        <DataTableShell>
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-3 font-semibold">Requester</th>
                <th className="px-3 py-3 font-semibold">Channel</th>
                <th className="px-3 py-3 font-semibold">Subject</th>
                <th className="px-3 py-3 font-semibold">Status</th>
                <th className="px-3 py-3 font-semibold">Created</th>
                {isSuperAdmin && <th className="px-3 py-3 font-semibold">Update</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="px-3 py-3 font-semibold">
                    {r.requester_name}
                    {r.requester_email && <span className="block text-xs font-normal text-slate-500">{r.requester_email}</span>}
                  </td>
                  <td className="px-3 py-3">{r.channel}</td>
                  <td className="px-3 py-3">{r.subject}</td>
                  <td className="px-3 py-3">
                    <Pill tone={STATUS_TONE[r.status] ?? "slate"}>{r.status.replace("_", " ")}</Pill>
                  </td>
                  <td className="px-3 py-3">{formatDateTime(r.created_at)}</td>
                  {isSuperAdmin && (
                    <td className="px-3 py-3">
                      <form action={updateSupportRequestStatus} className="flex gap-2 items-center">
                        <input type="hidden" name="id" value={r.id} />
                        <select name="status" defaultValue={r.status} className={inputCls}>
                          <option value="open">Open</option>
                          <option value="in_progress">In Progress</option>
                          <option value="resolved">Resolved</option>
                          <option value="closed">Closed</option>
                        </select>
                        <button type="submit" className="text-sm font-semibold text-blue-600 whitespace-nowrap">Save</button>
                      </form>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      )}

      {isSuperAdmin && (
        <Card>
          <h2 className="font-bold text-slate-900 mb-1">Log a support request</h2>
          <p className="text-xs text-slate-500 mb-3">
            Until a live-chat widget exists, requests are logged here by hand.
          </p>
          <form action={addSupportRequest} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-40">
              <label className={labelCls} htmlFor="requester_name">Requester *</label>
              <input id="requester_name" name="requester_name" required placeholder="Full name" className={inputCls} />
            </div>
            <div className="flex-1 min-w-40">
              <label className={labelCls} htmlFor="requester_email">Email</label>
              <input id="requester_email" name="requester_email" type="email" placeholder="name@example.com" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="channel">Channel</label>
              <select id="channel" name="channel" className={inputCls}>
                <option value="website">Website</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="phone">Phone</option>
                <option value="email">Email</option>
                <option value="walk-in">Walk-in</option>
              </select>
            </div>
            <div className="flex-1 min-w-60">
              <label className={labelCls} htmlFor="subject">Subject *</label>
              <input id="subject" name="subject" required placeholder="What do they need help with?" className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>Log request</button>
          </form>
        </Card>
      )}
    </div>
  );
}
