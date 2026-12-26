import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, Pill } from "@/components/ui";
import { formatDate, formatTime } from "@/lib/format";

export const dynamic = "force-dynamic";

/**
 * My Calendar (DataBrandix /account/my-calendar).
 * Month view with SAT–FRI columns, combining real data from the existing
 * tables: events, tasks (due date), tickets (created), leaves (date range)
 * and lead follow-ups (next follow-up). Month and List views are implemented;
 * Week and Day views are not built yet.
 */

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const TYPE_OPTIONS = [
  { value: "", label: "All" },
  { value: "tasks", label: "Tasks" },
  { value: "events", label: "Events" },
  { value: "tickets", label: "Tickets" },
  { value: "leaves", label: "Leaves" },
  { value: "followups", label: "Follow Ups" },
] as const;

type CalKind = "task" | "event" | "ticket" | "leave" | "followup";

interface CalItem {
  kind: CalKind;
  day: string; // YYYY-MM-DD (local)
  label: string;
  detail: string;
  href?: string;
}

const KIND_TONE: Record<CalKind, "blue" | "green" | "amber" | "red" | "purple"> = {
  task: "blue",
  event: "green",
  ticket: "amber",
  leave: "purple",
  followup: "red",
};

const KIND_LABEL: Record<CalKind, string> = {
  task: "Task",
  event: "Event",
  ticket: "Ticket",
  leave: "Leave",
  followup: "Follow Up",
};

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Parse a "YYYY-MM-DD" date or ISO timestamp into a local Date. */
function parseLocal(value: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return new Date(value);
}

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const supabase = await createServerSupabase();

  const now = new Date();
  const year = Math.min(2100, Math.max(2000, parseInt(params.y || "", 10) || now.getFullYear()));
  const month = Math.min(12, Math.max(1, parseInt(params.m || "", 10) || now.getMonth() + 1));
  const type = params.type ?? "";
  const view = params.view === "list" ? "list" : "month";

  // Grid: weeks run Saturday -> Friday.
  const firstOfMonth = new Date(year, month - 1, 1);
  const lastOfMonth = new Date(year, month, 0);
  const gridStart = new Date(firstOfMonth);
  gridStart.setDate(gridStart.getDate() - ((firstOfMonth.getDay() + 1) % 7)); // back to Saturday
  const gridEnd = new Date(lastOfMonth);
  gridEnd.setDate(gridEnd.getDate() + ((6 - lastOfMonth.getDay() + 7) % 7)); // forward to Friday
  const rangeStart = dayKey(gridStart);
  const rangeEnd = dayKey(gridEnd);

  const [eventsRes, tasksRes, ticketsRes, leavesRes, leadsRes] = await Promise.all([
    supabase
      .from("events")
      .select("id, title, event_date, start_time, location, status")
      .gte("event_date", rangeStart)
      .lte("event_date", rangeEnd)
      .order("event_date"),
    supabase
      .from("tasks")
      .select("id, code, title, due_date, status, assigned_to_name")
      .gte("due_date", rangeStart)
      .lte("due_date", rangeEnd)
      .order("due_date"),
    supabase
      .from("tickets")
      .select("id, title, status, priority, created_at")
      .gte("created_at", `${rangeStart}T00:00:00`)
      .lte("created_at", `${rangeEnd}T23:59:59`)
      .order("created_at"),
    supabase
      .from("leaves")
      .select("id, user_name, leave_type, start_date, end_date, status")
      .lte("start_date", rangeEnd)
      .gte("end_date", rangeStart)
      .order("start_date"),
    supabase
      .from("leads")
      .select("id, name, next_followup_at")
      .not("next_followup_at", "is", null)
      .gte("next_followup_at", `${rangeStart}T00:00:00`)
      .lte("next_followup_at", `${rangeEnd}T23:59:59`)
      .order("next_followup_at"),
  ]);

  const items: CalItem[] = [];
  for (const e of eventsRes.data ?? []) {
    items.push({
      kind: "event",
      day: e.event_date,
      label: e.title,
      detail: [e.start_time ? formatTime(`2000-01-01T${e.start_time}`) : "", e.location].filter(Boolean).join(" • "),
      href: "/work/events",
    });
  }
  for (const t of tasksRes.data ?? []) {
    if (!t.due_date) continue;
    items.push({
      kind: "task",
      day: t.due_date,
      label: t.title,
      detail: [t.code, t.assigned_to_name].filter(Boolean).join(" • "),
      href: "/work/tasks",
    });
  }
  for (const t of ticketsRes.data ?? []) {
    items.push({
      kind: "ticket",
      day: dayKey(parseLocal(t.created_at)),
      label: t.title,
      detail: `${t.status} • ${t.priority}`,
      href: "/work/tickets",
    });
  }
  for (const l of leavesRes.data ?? []) {
    const start = parseLocal(l.start_date);
    const end = parseLocal(l.end_date);
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const k = dayKey(d);
      if (k < rangeStart || k > rangeEnd) continue;
      items.push({
        kind: "leave",
        day: k,
        label: `${l.user_name} — ${l.leave_type} leave`,
        detail: l.status,
        href: "/hr/leaves",
      });
    }
  }
  for (const l of leadsRes.data ?? []) {
    if (!l.next_followup_at) continue;
    items.push({
      kind: "followup",
      day: dayKey(parseLocal(l.next_followup_at)),
      label: `Follow up: ${l.name}`,
      detail: formatTime(l.next_followup_at),
      href: `/leads/${l.id}`,
    });
  }

  const typeKinds: CalKind[] =
    type === "tasks" ? ["task"]
    : type === "events" ? ["event"]
    : type === "tickets" ? ["ticket"]
    : type === "leaves" ? ["leave"]
    : type === "followups" ? ["followup"]
    : ["task", "event", "ticket", "leave", "followup"];
  const shown = items.filter((i) => typeKinds.includes(i.kind));

  const byDay = new Map<string, CalItem[]>();
  for (const item of shown) {
    const arr = byDay.get(item.day) ?? [];
    arr.push(item);
    byDay.set(item.day, arr);
  }

  // Build the grid cells (Saturday-first weeks).
  const cells: Date[] = [];
  for (let d = new Date(gridStart); d <= gridEnd; d.setDate(d.getDate() + 1)) {
    cells.push(new Date(d));
  }
  const weeks: Date[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

  const hrefFor = (y: number, m: number) => {
    const sp = new URLSearchParams();
    sp.set("y", String(y));
    sp.set("m", String(m));
    if (type) sp.set("type", type);
    if (view === "list") sp.set("view", "list");
    return `/calendar?${sp.toString()}`;
  };
  const prev = month === 1 ? { y: year - 1, m: 12 } : { y: year, m: month - 1 };
  const next = month === 12 ? { y: year + 1, m: 1 } : { y: year, m: month + 1 };

  const viewHref = (v: string) => {
    const sp = new URLSearchParams();
    sp.set("y", String(year));
    sp.set("m", String(month));
    if (type) sp.set("type", type);
    if (v !== "month") sp.set("view", v);
    return `/calendar?${sp.toString()}`;
  };
  const typeHref = (t: string) => {
    const sp = new URLSearchParams();
    sp.set("y", String(year));
    sp.set("m", String(month));
    if (t) sp.set("type", t);
    if (view === "list") sp.set("view", "list");
    return `/calendar?${sp.toString()}`;
  };

  const sorted = [...shown].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));

  return (
    <div className="space-y-4">
      <PageHeader title="My Calendar" breadcrumb="My Calendar" />

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Link href={hrefFor(prev.y, prev.m)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100">
              ‹ Prev
            </Link>
            <Link href="/calendar" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100">
              Today
            </Link>
            <Link href={hrefFor(next.y, next.m)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100">
              Next ›
            </Link>
            <h2 className="ml-2 text-base font-bold text-slate-900">
              {MONTHS[month - 1]} {year}
            </h2>
          </div>
          <div className="flex items-center gap-1 rounded-lg border border-slate-300 p-0.5">
            <Link href={viewHref("month")} className={`rounded-md px-3 py-1 text-xs font-semibold ${view === "month" ? "bg-blue-600 text-white" : "text-slate-700"}`}>
              Month
            </Link>
            <Link href={viewHref("list")} className={`rounded-md px-3 py-1 text-xs font-semibold ${view === "list" ? "bg-blue-600 text-white" : "text-slate-700"}`}>
              List
            </Link>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-500">Type:</span>
          {TYPE_OPTIONS.map((o) => (
            <Link
              key={o.value || "all"}
              href={typeHref(o.value)}
              className={`rounded-full px-3 py-1 text-xs font-semibold ${type === o.value ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
            >
              {o.label}
            </Link>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-400">
          Week and Day views are not built yet — Month and List views are available.
        </p>
      </Card>

      {view === "list" ? (
        <Card className="p-0 overflow-hidden">
          {sorted.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              No entries in {MONTHS[month - 1]} {year}.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {sorted.map((item, i) => (
                <li key={`${item.kind}-${i}`} className="flex flex-wrap items-center gap-2 px-4 py-3 text-[13px]">
                  <span className="w-24 shrink-0 font-semibold text-slate-700">
                    {formatDate(item.day)}
                  </span>
                  <Pill tone={KIND_TONE[item.kind]}>{KIND_LABEL[item.kind]}</Pill>
                  {item.href ? (
                    <Link href={item.href} className="font-semibold text-blue-600 hover:underline">
                      {item.label}
                    </Link>
                  ) : (
                    <span className="font-semibold text-slate-900">{item.label}</span>
                  )}
                  {item.detail && <span className="text-slate-500">{item.detail}</span>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : (
        <Card className="p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[800px] table-fixed text-left text-[13px]">
              <thead>
                <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  {["Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri"].map((d) => (
                    <th key={d} className="border-l border-slate-100 px-2 py-2 font-semibold first:border-l-0">
                      {d}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {weeks.map((week, wi) => (
                  <tr key={wi} className="border-t border-slate-100 align-top">
                    {week.map((day) => {
                      const key = dayKey(day);
                      const inMonth = day.getMonth() === month - 1;
                      const isToday = key === dayKey(now);
                      const dayItems = byDay.get(key) ?? [];
                      return (
                        <td
                          key={key}
                          className={`h-24 border-l border-slate-100 px-2 py-1.5 first:border-l-0 ${inMonth ? "" : "bg-slate-50/60"} ${isToday ? "bg-blue-50/60" : ""}`}
                        >
                          <span className={`text-xs font-bold ${inMonth ? "text-slate-700" : "text-slate-400"} ${isToday ? "rounded-full bg-blue-600 px-1.5 py-0.5 text-white" : ""}`}>
                            {day.getDate()}
                          </span>
                          <div className="mt-1 space-y-1">
                            {dayItems.slice(0, 3).map((item, i) => (
                              <div key={i} className="truncate rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700" title={item.label}>
                                <span className={`mr-1 inline-block h-1.5 w-1.5 rounded-full ${item.kind === "task" ? "bg-blue-500" : item.kind === "event" ? "bg-green-500" : item.kind === "ticket" ? "bg-amber-500" : item.kind === "leave" ? "bg-violet-500" : "bg-red-500"}`} />
                                {item.label}
                              </div>
                            ))}
                            {dayItems.length > 3 && (
                              <div className="px-1.5 text-[11px] font-semibold text-blue-600">
                                +{dayItems.length - 3} more
                              </div>
                            )}
                          </div>
                        </td>
                      );
                    })}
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
