import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, EmptyState, Pill, DataTableShell, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { addScreenshot, deleteScreenshot } from "../actions";
import { escapeLike, type MonitorScreenshot } from "../monitor-lib";

export const dynamic = "force-dynamic";

const CATEGORY_TONE: Record<string, "green" | "slate" | "red"> = {
  productive: "green",
  neutral: "slate",
  unproductive: "red",
};

/**
 * Screenshots — METADATA records only from monitor_screenshots.
 * No screenshot image file is stored in this CRM (no agent uploads any),
 * so rows show the app and category with "No image" instead of a thumbnail.
 */
export default async function MonitorScreenshotsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const employee = params.employee ?? "";
  const date = params.date ?? "";
  const category = params.category ?? "all";
  const app = params.app ?? "";
  const supabase = await createServerSupabase();
  const isSuperAdmin = session.profile?.role === "super_admin";

  let query = supabase
    .from("monitor_screenshots")
    .select("*")
    .order("captured_at", { ascending: false })
    .limit(500);
  if (employee) query = query.ilike("employee_name", `%${escapeLike(employee)}%`);
  if (date) query = query.eq("snapshot_date", date);
  if (category && category !== "all") query = query.eq("category", category);
  if (app) query = query.ilike("app", `%${escapeLike(app)}%`);

  const { data, error } = await query;
  const rows = (data ?? []) as MonitorScreenshot[];

  return (
    <div className="space-y-4">
      <PageHeader title="Screenshots" breadcrumb="Monitor Center • Screenshots" />

      <Card>
        <p className="text-sm text-slate-600">
          Screenshot records are metadata only — employee, date, app and category. No screenshot files are
          stored in this CRM because no monitoring agent is installed to capture them.
        </p>
        {error && (
          <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3">
            The monitor tables are not set up yet — migration 20261226-fullaccess-monitor-reports.sql is
            proposal-only and has not been run.
          </p>
        )}
      </Card>

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div>
            <label className={labelCls} htmlFor="employee">Employee</label>
            <input id="employee" name="employee" defaultValue={employee} placeholder="All employees" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="date">Date</label>
            <input id="date" name="date" type="date" defaultValue={date} className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="category">Category</label>
            <select id="category" name="category" defaultValue={category} className={inputCls}>
              <option value="all">All</option>
              <option value="productive">Productive</option>
              <option value="neutral">Neutral</option>
              <option value="unproductive">Unproductive</option>
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="app">App</label>
            <input id="app" name="app" defaultValue={app} placeholder="All apps" className={inputCls} />
          </div>
          <button type="submit" className={btnPrimary}>Filter</button>
        </form>
        <p className="text-xs text-slate-500 mt-3">
          {rows.length} screenshot record{rows.length === 1 ? "" : "s"}
          {date ? ` for ${date}` : ""}.
        </p>
      </Card>

      {rows.length === 0 ? (
        <Card>
          <EmptyState text={date ? "No screenshots for this date." : "No screenshots recorded yet."} />
        </Card>
      ) : (
        <DataTableShell>
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-3 font-semibold">Employee</th>
                <th className="px-3 py-3 font-semibold">Date</th>
                <th className="px-3 py-3 font-semibold">App</th>
                <th className="px-3 py-3 font-semibold">Category</th>
                <th className="px-3 py-3 font-semibold">Captured At</th>
                <th className="px-3 py-3 font-semibold">Image</th>
                {isSuperAdmin && <th className="px-3 py-3 font-semibold">Action</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="px-3 py-3 font-semibold">{r.employee_name}</td>
                  <td className="px-3 py-3">{r.snapshot_date}</td>
                  <td className="px-3 py-3">{r.app}</td>
                  <td className="px-3 py-3">
                    <Pill tone={CATEGORY_TONE[r.category] ?? "slate"}>{r.category}</Pill>
                  </td>
                  <td className="px-3 py-3">{formatDateTime(r.captured_at)}</td>
                  <td className="px-3 py-3 text-slate-500">No image</td>
                  {isSuperAdmin && (
                    <td className="px-3 py-3">
                      <form action={deleteScreenshot}>
                        <input type="hidden" name="id" value={r.id} />
                        <button type="submit" className="text-sm font-semibold text-red-600">Delete</button>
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
          <h2 className="font-bold text-slate-900 mb-1">Add a screenshot record</h2>
          <p className="text-xs text-slate-500 mb-3">
            Metadata only — this records that a screenshot was taken in an app; no image file is uploaded.
          </p>
          <form action={addScreenshot} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-40">
              <label className={labelCls} htmlFor="s_employee_name">Employee *</label>
              <input id="s_employee_name" name="employee_name" required placeholder="Full name" className={inputCls} />
            </div>
            <div className="flex-1 min-w-40">
              <label className={labelCls} htmlFor="s_employee_email">Email</label>
              <input id="s_employee_email" name="employee_email" type="email" placeholder="name@example.com" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="s_snapshot_date">Date *</label>
              <input id="s_snapshot_date" name="snapshot_date" type="date" required className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="s_app">App *</label>
              <input id="s_app" name="app" required placeholder="e.g. Chrome" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="s_category">Category</label>
              <select id="s_category" name="category" className={inputCls}>
                <option value="productive">Productive</option>
                <option value="neutral">Neutral</option>
                <option value="unproductive">Unproductive</option>
              </select>
            </div>
            <button type="submit" className={btnPrimary}>Add record</button>
          </form>
        </Card>
      )}
    </div>
  );
}
