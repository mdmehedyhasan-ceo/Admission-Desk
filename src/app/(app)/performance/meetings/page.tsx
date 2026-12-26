import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase/server";
import { PageHeader, Card, StatCard, EmptyState, Pill, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDate, formatDateTime } from "@/lib/format";
import { scheduleMeeting, updateMeetingStatus } from "./actions";

export const dynamic = "force-dynamic";

const STATUS_LABELS: Record<string, string> = {
  upcoming: "Upcoming",
  pending: "Pending",
  recurring: "Recurring",
  past: "Past",
  cancelled: "Cancelled",
};
const STATUS_TONES: Record<string, "blue" | "amber" | "slate" | "green" | "red"> = {
  upcoming: "blue",
  pending: "amber",
  recurring: "slate",
  past: "green",
  cancelled: "red",
};

/**
 * 1:1 Meetings — from the meetings_1to1 table (DataBrandix counts:
 * Upcoming / Pending / Recurring / Past / Cancelled; filters Employee /
 * Year / search; list/calendar toggles).
 */
export default async function MeetingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const employee = params.employee ?? "";
  const year = params.year ?? "2026";
  const q = params.q ?? "";
  const view = params.view === "calendar" ? "calendar" : "list";
  const supabase = await createServerSupabase();

  let query = supabase.from("meetings_1to1").select("*").order("scheduled_at", { ascending: true }).limit(200);
  if (year) {
    query = query.gte("scheduled_at", `${year}-01-01T00:00:00`).lte("scheduled_at", `${year}-12-31T23:59:59`);
  }
  if (employee) query = query.ilike("participants", `%${employee.replace(/[%_,]/g, "")}%`);
  if (q) {
    const safe = q.replace(/[%_,]/g, "");
    query = query.or(`title.ilike.%${safe}%,participants.ilike.%${safe}%,notes.ilike.%${safe}%`);
  }
  const { data: meetings } = await query;
  const list = meetings ?? [];

  const count = (s: string) => list.filter((m) => m.status === s).length;
  const isSuperAdmin = session.profile?.role === "super_admin";

  const viewHref = (v: string) => {
    const sp = new URLSearchParams();
    if (employee) sp.set("employee", employee);
    sp.set("year", year);
    if (q) sp.set("q", q);
    sp.set("view", v);
    return `/performance/meetings?${sp.toString()}`;
  };

  const byDate = new Map<string, typeof list>();
  for (const m of list) {
    const key = formatDate(m.scheduled_at);
    const arr = byDate.get(key) ?? [];
    arr.push(m);
    byDate.set(key, arr);
  }

  return (
    <div className="space-y-4">
      <PageHeader title="1:1 Meetings" breadcrumb="Performance • 1:1 Meetings" />

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <StatCard label="Upcoming" value={String(count("upcoming"))} tone="blue" />
        <StatCard label="Pending" value={String(count("pending"))} tone="amber" />
        <StatCard label="Recurring" value={String(count("recurring"))} tone="slate" />
        <StatCard label="Past" value={String(count("past"))} tone="green" />
        <StatCard label="Cancelled" value={String(count("cancelled"))} tone="red" />
      </div>

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div>
            <label className={labelCls} htmlFor="employee">Employee</label>
            <input id="employee" name="employee" defaultValue={employee} placeholder="All employees" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="year">Year</label>
            <select id="year" name="year" defaultValue={year} className={inputCls}>
              <option value="2025">2025</option>
              <option value="2026">2026</option>
              <option value="2027">2027</option>
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="q">Search</label>
            <input id="q" name="q" defaultValue={q} placeholder="Search meetings" className={inputCls} />
          </div>
          <button type="submit" className={btnPrimary}>Filter</button>
          <div className="flex gap-2 ml-auto">
            <Link
              href={viewHref("list")}
              className={`text-sm font-semibold rounded-full px-3 py-1.5 ${view === "list" ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700"}`}
            >
              List
            </Link>
            <Link
              href={viewHref("calendar")}
              className={`text-sm font-semibold rounded-full px-3 py-1.5 ${view === "calendar" ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700"}`}
            >
              Calendar
            </Link>
          </div>
        </form>
      </Card>

      {isSuperAdmin && (
        <Card>
          <h2 className="font-bold mb-3">Schedule Meeting</h2>
          <form action={scheduleMeeting} className="flex flex-wrap gap-2 items-end">
            <div className="flex-[2] min-w-48">
              <label className={labelCls} htmlFor="title">Meeting Title *</label>
              <input id="title" name="title" required placeholder="e.g. 1:1 with Officer" className={inputCls} />
            </div>
            <div className="flex-1 min-w-40">
              <label className={labelCls} htmlFor="participants">Participants</label>
              <input id="participants" name="participants" placeholder="Names, comma separated" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="scheduled_at">Scheduled At *</label>
              <input id="scheduled_at" name="scheduled_at" type="datetime-local" required className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="status">Status</label>
              <select id="status" name="status" className={inputCls}>
                <option value="upcoming">Upcoming</option>
                <option value="pending">Pending</option>
                <option value="recurring">Recurring</option>
                <option value="past">Past</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            <div className="flex-1 min-w-48">
              <label className={labelCls} htmlFor="notes">Notes</label>
              <input id="notes" name="notes" placeholder="Agenda or notes" className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>Schedule</button>
          </form>
        </Card>
      )}

      {list.length === 0 ? (
        <Card>
          <EmptyState text="No record found." />
          <p className="text-xs text-slate-500 mt-2 text-center">
            No 1:1 meetings are stored yet for the selected filters.
          </p>
        </Card>
      ) : view === "calendar" ? (
        <div className="space-y-3">
          {[...byDate.entries()].map(([date, rows]) => (
            <Card key={date}>
              <h2 className="font-bold mb-3">{date}</h2>
              <div className="space-y-2">
                {rows.map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-2 border-b pb-2 last:border-b-0 last:pb-0">
                    <div>
                      <p className="font-semibold text-sm">{m.title}</p>
                      <p className="text-xs text-slate-500">{formatDateTime(m.scheduled_at)} • {m.participants || "—"}</p>
                    </div>
                    <Pill tone={STATUS_TONES[m.status] ?? "slate"}>{STATUS_LABELS[m.status] ?? m.status}</Pill>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left border-b">
                  <th className="py-2 pr-2">Meeting</th>
                  <th className="py-2 pr-2">Participants</th>
                  <th className="py-2 pr-2">Scheduled At</th>
                  <th className="py-2 pr-2">Status</th>
                  <th className="py-2">Action</th>
                </tr>
              </thead>
              <tbody>
                {list.map((m) => (
                  <tr key={m.id} className="border-b">
                    <td className="py-2 pr-2">
                      <p className="font-semibold">{m.title}</p>
                      {m.notes && <p className="text-xs text-slate-500">{m.notes}</p>}
                    </td>
                    <td className="py-2 pr-2">{m.participants || "—"}</td>
                    <td className="py-2 pr-2 whitespace-nowrap">{formatDateTime(m.scheduled_at)}</td>
                    <td className="py-2 pr-2">
                      <Pill tone={STATUS_TONES[m.status] ?? "slate"}>{STATUS_LABELS[m.status] ?? m.status}</Pill>
                    </td>
                    <td className="py-2">
                      {isSuperAdmin ? (
                        <form action={updateMeetingStatus} className="flex gap-1 items-center">
                          <input type="hidden" name="id" value={m.id} />
                          <select name="status" defaultValue={m.status} className="rounded-lg border border-slate-300 px-2 py-1.5 text-[13px]" aria-label="Meeting status">
                            <option value="upcoming">Upcoming</option>
                            <option value="pending">Pending</option>
                            <option value="recurring">Recurring</option>
                            <option value="past">Past</option>
                            <option value="cancelled">Cancelled</option>
                          </select>
                          <button type="submit" className="bg-white border border-slate-300 text-sm font-semibold rounded-xl px-3 py-1.5">Save</button>
                        </form>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
