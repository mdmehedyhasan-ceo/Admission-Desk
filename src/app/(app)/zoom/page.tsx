import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { PageHeader, Card, DataTableShell, EmptyState, StatCard, Pill, inputCls, btnPrimary, btnGhost } from "@/components/ui";
import { formatDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

/**
 * Zoom Meetings (DataBrandix /account/zoom-meetings).
 * Backed by the real zoom_meetings table:
 * id, meeting_id, title, host, start_at, end_at, status, attendees, created_at.
 * Note: the table has no project / client / employee / category columns, so
 * those DataBrandix filters are not shown here.
 */
interface ZoomRow {
  id: string;
  meeting_id: string;
  title: string;
  host: string;
  start_at: string;
  end_at: string | null;
  status: string;
  attendees: number;
}

const STATUS_TONE: Record<string, "blue" | "green" | "amber" | "red" | "slate"> = {
  upcoming: "blue",
  live: "green",
  finished: "slate",
  cancelled: "red",
};

function statusLabel(status: string): string {
  const s = status.toLowerCase();
  if (s === "live") return "Live now";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export default async function ZoomPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const writable = canWrite(session);
  const params = await searchParams;
  const supabase = await createServerSupabase();

  const status = params.status ?? "";
  const from = params.from ?? "";
  const to = params.to ?? "";

  let query = supabase
    .from("zoom_meetings")
    .select("id, meeting_id, title, host, start_at, end_at, status, attendees")
    .order("start_at", { ascending: false });
  if (status) query = query.eq("status", status);
  if (from) query = query.gte("start_at", `${from}T00:00:00`);
  if (to) query = query.lte("start_at", `${to}T23:59:59`);

  const { data } = await query;
  const rows = (data ?? []) as ZoomRow[];

  const now = new Date();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dayEnd = new Date(dayStart.getTime() + 86400000);
  const isToday = (d: Date) => d >= dayStart && d < dayEnd;
  const todayCount = rows.filter((r) => isToday(new Date(r.start_at))).length;
  const upcomingCount = rows.filter(
    (r) => r.status.toLowerCase() === "upcoming" && new Date(r.start_at) >= now
  ).length;
  const liveCount = rows.filter((r) => {
    const s = new Date(r.start_at).getTime();
    const e = r.end_at ? new Date(r.end_at).getTime() : s;
    return now.getTime() >= s && now.getTime() <= e;
  }).length;
  const finishedCount = rows.filter((r) => r.status.toLowerCase() === "finished").length;
  const cancelledCount = rows.filter((r) => r.status.toLowerCase() === "cancelled").length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Zoom Meetings"
        breadcrumb="Zoom Meeting"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {writable && (
              <button type="button" className={btnPrimary} disabled title="Adding a meeting needs a form, which is not built yet.">
                Add Meeting
              </button>
            )}
            <button type="button" className={btnGhost} disabled title="Export is not available yet.">
              Export
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard label="Today" value={String(todayCount)} tone="blue" />
        <StatCard label="Upcoming" value={String(upcomingCount)} tone="blue" />
        <StatCard label="Live now" value={String(liveCount)} tone="green" />
        <StatCard label="Finished" value={String(finishedCount)} tone="slate" />
        <StatCard label="Cancelled" value={String(cancelledCount)} tone="red" />
      </div>

      <Card>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            From
            <input type="date" name="from" defaultValue={from} className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            To
            <input type="date" name="to" defaultValue={to} className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Status
            <select name="status" className={inputCls} defaultValue={status}>
              <option value="">All Status</option>
              <option value="upcoming">Upcoming</option>
              <option value="live">Live now</option>
              <option value="finished">Finished</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </label>
          <button type="submit" className={btnPrimary}>Filter</button>
          {(status || from || to) && (
            <Link href="/zoom" className={btnGhost}>
              Reset
            </Link>
          )}
        </form>
      </Card>

      {rows.length === 0 ? (
        <Card>
          <EmptyState text="No meetings found. Try clearing the filters." />
        </Card>
      ) : (
        <DataTableShell>
          <table className="w-full min-w-[900px] text-left text-[13px]">
            <thead>
              <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-3 font-semibold">Meeting ID</th>
                <th className="px-3 py-3 font-semibold">Meeting Title</th>
                <th className="px-3 py-3 font-semibold">Meeting Host</th>
                <th className="px-3 py-3 font-semibold">Attendees</th>
                <th className="px-3 py-3 font-semibold">Start On</th>
                <th className="px-3 py-3 font-semibold">End On</th>
                <th className="px-3 py-3 font-semibold">Status</th>
                <th className="px-3 py-3 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id} className="border-t border-slate-100 hover:bg-slate-50">
                  <td className="px-3 py-3 whitespace-nowrap font-semibold text-slate-900">
                    {m.meeting_id || "—"}
                  </td>
                  <td className="px-3 py-3">{m.title}</td>
                  <td className="px-3 py-3">{m.host || "—"}</td>
                  <td className="px-3 py-3">{m.attendees}</td>
                  <td className="px-3 py-3 whitespace-nowrap">{formatDateTime(m.start_at)}</td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    {m.end_at ? formatDateTime(m.end_at) : "—"}
                  </td>
                  <td className="px-3 py-3">
                    <Pill tone={STATUS_TONE[m.status.toLowerCase()] ?? "slate"}>
                      {statusLabel(m.status)}
                    </Pill>
                  </td>
                  <td className="px-3 py-3 text-slate-400">—</td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      )}

      <p className="text-sm text-slate-500">
        Showing 1 to {rows.length} of {rows.length} entries
      </p>
    </div>
  );
}
