import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { createEvent } from "../actions";

export const dynamic = "force-dynamic";

type View = "month" | "week" | "day" | "list";

// DataBrandix calendars run Saturday to Friday.
const WEEKDAYS = ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function toISODate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function parseDay(s: string | undefined): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? "");
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const t = new Date();
  return new Date(t.getFullYear(), t.getMonth(), t.getDate());
}

function addDays(d: Date, n: number): Date {
  const c = new Date(d);
  c.setDate(c.getDate() + n);
  return c;
}

function addMonths(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

/** Saturday on or before the given date. */
function weekStart(d: Date): Date {
  return addDays(d, -((d.getDay() + 1) % 7));
}

/** "09:00" / "09:00:00" -> "09:00 AM" */
function to12h(t: string | null | undefined): string {
  if (!t) return "";
  const [hRaw, mRaw] = t.split(":");
  const h24 = Number(hRaw);
  const m = Number(mRaw ?? 0);
  if (Number.isNaN(h24) || Number.isNaN(m)) return t;
  const ampm = h24 < 12 ? "AM" : "PM";
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")} ${ampm}`;
}

function cap(s: string | null | undefined): string {
  if (!s) return "—";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function timeRange(e: { start_time?: string | null; end_time?: string | null }): string {
  if (!e.start_time) return "";
  return e.end_time ? `${to12h(e.start_time)} – ${to12h(e.end_time)}` : to12h(e.start_time);
}

export default async function EventsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const supabase = await createServerSupabase();
  const today = new Date().toISOString().slice(0, 10);

  const view: View =
    params.view === "week" || params.view === "day" || params.view === "list"
      ? params.view
      : "month";
  const anchor = parseDay(params.date);
  const statusFilter = params.status ?? "";

  const { data: events } = await supabase
    .from("events")
    .select("*")
    .order("event_date")
    .limit(200);

  const all = events ?? [];
  const statuses = [...new Set(all.map((e) => e.status).filter(Boolean))].sort();
  const visible = statusFilter ? all.filter((e) => e.status === statusFilter) : all;

  const isCoordinator =
    session.profile?.role === "super_admin" || session.profile?.role === "coordinator";

  const byDate: Record<string, typeof all> = {};
  visible.forEach((e) => {
    (byDate[e.event_date] ??= []).push(e);
  });

  const hrefFor = (v: View, d: Date, status = statusFilter) => {
    const sp = new URLSearchParams();
    sp.set("view", v);
    sp.set("date", toISODate(d));
    if (status) sp.set("status", status);
    return `/work/events?${sp.toString()}`;
  };

  // Navigation step for the current view.
  const prevDate =
    view === "month" ? addMonths(anchor, -1) : view === "week" ? addDays(anchor, -7) : addDays(anchor, -1);
  const nextDate =
    view === "month" ? addMonths(anchor, 1) : view === "week" ? addDays(anchor, 7) : addDays(anchor, 1);

  const monthLabel = `${MONTHS[anchor.getMonth()]} ${anchor.getFullYear()}`;
  const weekStartDate = weekStart(anchor);
  const weekEndDate = addDays(weekStartDate, 6);
  const headerLabel =
    view === "month"
      ? monthLabel
      : view === "week"
        ? `${formatDate(weekStartDate)} – ${formatDate(weekEndDate)}`
        : `${WEEKDAYS[(anchor.getDay() + 1) % 7]}, ${formatDate(anchor)}`;

  // Month grid: 42 cells (6 weeks) starting on the Saturday on/before the 1st.
  const monthFirst = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const gridStart = weekStart(monthFirst);
  const monthCells: Date[] = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const weekCells: Date[] = Array.from({ length: 7 }, (_, i) => addDays(weekStartDate, i));

  const pillCls = (active: boolean) =>
    `text-sm font-semibold rounded-full px-3 py-1.5 ${active ? "bg-[#2563EB] text-white" : "bg-slate-100"}`;

  const renderDayEvents = (dateStr: string, compact: boolean) => {
    const dayEvents = byDate[dateStr] ?? [];
    if (dayEvents.length === 0) return null;
    return (
      <div className="space-y-1 mt-1">
        {dayEvents.slice(0, compact ? 3 : 10).map((e) => (
          <div key={e.id} className="truncate rounded bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-blue-800" title={`${e.title}${timeRange(e) ? ` • ${timeRange(e)}` : ""}${e.location ? ` • ${e.location}` : ""}`}>
            {timeRange(e) ? `${timeRange(e)} ` : ""}
            {e.title}
          </div>
        ))}
        {dayEvents.length > 3 && compact && (
          <p className="text-[11px] text-slate-500 px-1">+{dayEvents.length - 3} more</p>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <PageTitle title="Events" subtitle={`${all.length} events`} />

      {isCoordinator && (
        <Card>
          <h2 className="font-bold mb-3">New Event</h2>
          <form action={createEvent} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-48">
              <label className={labelCls} htmlFor="title">Title *</label>
              <input id="title" name="title" required placeholder="Event name" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="event_date">Date *</label>
              <input id="event_date" name="event_date" type="date" required defaultValue={today} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="start_time">Start</label>
              <input id="start_time" name="start_time" type="time" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="end_time">End</label>
              <input id="end_time" name="end_time" type="time" className={inputCls} />
            </div>
            <div className="flex-1 min-w-32">
              <label className={labelCls} htmlFor="location">Location</label>
              <input id="location" name="location" placeholder="e.g. Green Road Campus" className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>Create</button>
          </form>
        </Card>
      )}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {view !== "list" && (
              <>
                <Link href={hrefFor(view, prevDate)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100">‹ Prev</Link>
                <Link href={hrefFor(view, new Date())} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100">Today</Link>
                <Link href={hrefFor(view, nextDate)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100">Next ›</Link>
              </>
            )}
            <span className="font-bold text-sm ml-1">{view === "list" ? "All Events" : headerLabel}</span>
          </div>
          <div className="flex items-center gap-2">
            <form method="get" className="flex items-center gap-2">
              <input type="hidden" name="view" value={view} />
              <input type="hidden" name="date" value={toISODate(anchor)} />
              <select
                name="status"
                defaultValue={statusFilter}
                className="rounded-lg border border-slate-300 px-2 py-1.5 bg-white text-sm"
                aria-label="Filter by status"
              >
                <option value="">All Statuses</option>
                {statuses.map((s) => (
                  <option key={s} value={s}>{cap(s)}</option>
                ))}
              </select>
              <button type="submit" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100">Filter</button>
            </form>
            <div className="flex gap-1.5">
              {(["month", "week", "day", "list"] as View[]).map((v) => (
                <Link key={v} href={hrefFor(v, anchor)} className={pillCls(view === v)}>
                  {v === "month" ? "Month" : v === "week" ? "Week" : v === "day" ? "Day" : "List"}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </Card>

      {view === "month" && (
        <Card className="p-0 overflow-hidden">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
            {WEEKDAYS.map((d) => (
              <div key={d} className="px-2 py-2 text-xs font-bold uppercase tracking-wide text-slate-500 text-center">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {monthCells.map((d) => {
              const dateStr = toISODate(d);
              const inMonth = d.getMonth() === anchor.getMonth();
              const isToday = dateStr === today;
              return (
                <div
                  key={dateStr}
                  className={`min-h-[96px] border-b border-r border-slate-100 px-1.5 py-1.5 ${inMonth ? "" : "bg-slate-50/60"} ${isToday ? "bg-blue-50/60" : ""}`}
                >
                  <p className={`text-xs font-bold text-right ${inMonth ? "text-slate-700" : "text-slate-400"} ${isToday ? "text-blue-700" : ""}`}>
                    {d.getDate()}
                  </p>
                  {renderDayEvents(dateStr, true)}
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {view === "week" && (
        <Card className="p-0 overflow-hidden">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
            {weekCells.map((d) => (
              <div key={toISODate(d)} className="px-2 py-2 text-center">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{WEEKDAYS[(d.getDay() + 1) % 7]}</p>
                <p className={`text-sm font-bold ${toISODate(d) === today ? "text-blue-700" : "text-slate-700"}`}>{d.getDate()}</p>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {weekCells.map((d) => {
              const dateStr = toISODate(d);
              return (
                <div key={dateStr} className={`min-h-[160px] border-r border-slate-100 px-1.5 py-2 ${dateStr === today ? "bg-blue-50/60" : ""}`}>
                  {renderDayEvents(dateStr, false)}
                  {(byDate[dateStr] ?? []).length === 0 && (
                    <p className="text-xs text-slate-400 px-1">No events</p>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {view === "day" && (
        <Card>
          {(byDate[toISODate(anchor)] ?? []).length === 0 ? (
            <EmptyState text="No events on this day." />
          ) : (
            <ul className="divide-y">
              {(byDate[toISODate(anchor)] ?? []).map((e) => (
                <li key={e.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold">{e.title}</p>
                      <p className="text-sm text-slate-600">
                        {timeRange(e) || "All day"}
                        {e.location ? ` • ${e.location}` : ""}
                      </p>
                    </div>
                    <Badge tone={e.event_date < today ? "slate" : "blue"}>{cap(e.status)}</Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {view === "list" && (
        <>
          {visible.length === 0 ? (
            <Card><EmptyState text="No events yet." /></Card>
          ) : (
            <div className="space-y-2">
              {visible.map((e) => (
                <Card key={e.id}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold">{e.title}</p>
                      <p className="text-sm text-slate-600">
                        {formatDate(e.event_date)}
                        {timeRange(e) ? ` • ${timeRange(e)}` : ""}
                        {e.location ? ` • ${e.location}` : ""}
                      </p>
                    </div>
                    <Badge tone={e.event_date < today ? "slate" : "blue"}>{cap(e.status)}</Badge>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
