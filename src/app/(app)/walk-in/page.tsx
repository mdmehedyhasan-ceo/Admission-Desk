import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite, canSeeAllLeads } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, inputCls, labelCls, btnGhost } from "@/components/ui";
import { PROGRAMS } from "@/lib/constants";
import { createWalkIn } from "./actions";
import {
  CAMPUS_EN,
  WALKIN_STATUS_LABELS,
  WALKIN_STATUS_TONES,
  walkinStatus,
  fmtTime,
  dhakaDateOf,
  dhakaToday,
  dhakaNowTime,
  todayLong,
  buildHref,
  Pill,
  btnBlue,
} from "./helpers";
import type { Visit } from "@/lib/types";
import { programShortCode } from "@/lib/programs";

export const dynamic = "force-dynamic";

const STATUS_FILTERS = [
  { value: "", label: "All" },
  { value: "visited", label: "Visited" },
  { value: "waiting", label: "Waiting" },
  { value: "admitted", label: "Admitted" },
  { value: "no_show", label: "No Show" },
  { value: "booked", label: "Booked" },
  { value: "scheduled", label: "Scheduled" },
] as const;

export default async function WalkInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const isAdmin = canSeeAllLeads(session);
  const writable = canWrite(session);
  const supabase = await createServerSupabase();

  const wstatus = params.wstatus ?? "";
  const saved = params.saved === "1";
  const today = dhakaToday();

  // Officers for the "Select Officer" dropdown.
  const { data: officers } = await supabase
    .from("profiles")
    .select("id, full_name, role")
    .in("role", ["officer", "coordinator", "super_admin"])
    .order("full_name")
    .limit(100);

  // --- Today's walk-ins: visits whose lead source is walk_in ---
  const { data: walkinLeads } = await supabase
    .from("leads")
    .select("id, name, program")
    .eq("source", "walk_in")
    .limit(1000);
  const leadMap = new Map<string, { name: string; program: string }>();
  for (const l of walkinLeads ?? []) {
    leadMap.set(l.id, { name: l.name, program: l.program });
  }
  const leadIds = [...leadMap.keys()];

  let todays: Visit[] = [];
  if (leadIds.length > 0) {
    let vquery = supabase
      .from("visits")
      .select("*")
      .in("lead_id", leadIds)
      .order("scheduled_for", { ascending: true })
      .limit(1000);
    if (!isAdmin) {
      vquery = vquery.or(
        `assigned_officer_id.eq.${session.authId},assigned_officer_id.is.null`
      );
    }
    const { data: visits } = await vquery;
    todays = ((visits ?? []) as Visit[]).filter(
      (v) => dhakaDateOf(v.scheduled_for) === today
    );
  }

  const { data: bookingRows } = await supabase
    .from("seat_bookings")
    .select("lead_id")
    .limit(1000);
  const bookedLeadIds = new Set((bookingRows ?? []).map((b) => b.lead_id));

  const withStatus = todays.map((v) => ({
    visit: v,
    status: walkinStatus(v.status, bookedLeadIds.has(v.lead_id)),
  }));

  const count = (s: string) => withStatus.filter((w) => w.status === s).length;
  const counters = {
    all: withStatus.length,
    visited: count("visited"),
    waiting: count("waiting"),
    admitted: count("admitted"),
    no_show: count("no_show"),
    booked: count("booked"),
    scheduled: count("scheduled"),
  };

  const filtered = wstatus
    ? withStatus.filter((w) => w.status === wstatus)
    : withStatus;

  const filterHref = (s: string) =>
    buildHref("/walk-in", { wstatus: s || undefined });
  const refreshHref = buildHref("/walk-in", { ...params, saved: undefined });

  return (
    <div className="space-y-4">
      <PageTitle title="Walk-in Visit" subtitle="Register a walk-in student visit at the campus." />
      {saved && (
        <div className="bg-green-50 border border-green-200 text-green-800 rounded-2xl px-4 py-3 text-sm font-semibold">
          Walk-in visit saved.
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2 items-start">
        {/* Create Walk-in Visit */}
        <Card className="!p-0 overflow-hidden">
          <div className="bg-blue-600 text-white px-4 py-3">
            <h2 className="font-bold">Create Walk-in Visit</h2>
            <p className="text-sm text-blue-100">Register a walk-in student visit at the campus.</p>
          </div>
          <div className="p-4">
            {writable ? (
              <form action={createWalkIn} className="space-y-3">
                <div>
                  <label className={labelCls} htmlFor="student_name">Student Name *</label>
                  <input id="student_name" name="student_name" required placeholder="Student name" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls} htmlFor="mobile">Mobile Number *</label>
                  <input id="mobile" name="mobile" required placeholder="01XXXXXXXXX" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls} htmlFor="email">Email (Optional)</label>
                  <input id="email" name="email" type="email" placeholder="Email address" className={inputCls} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls} htmlFor="campus">Campus *</label>
                    <select id="campus" name="campus" required defaultValue="panthapath" className={inputCls}>
                      {Object.entries(CAMPUS_EN).map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="program_level">Program Level *</label>
                    <select id="program_level" name="program_level" required defaultValue="Undergraduate" className={inputCls}>
                      <option value="Undergraduate">Undergraduate</option>
                      <option value="Postgraduate">Postgraduate</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className={labelCls} htmlFor="program">Program *</label>
                  <select id="program" name="program" required className={inputCls}>
                    {PROGRAMS.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls} htmlFor="officer_id">Select Officer *</label>
                  <select id="officer_id" name="officer_id" required defaultValue={session.authId} className={inputCls}>
                    {(officers ?? []).map((o) => (
                      <option key={o.id} value={o.id}>{o.full_name}</option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls} htmlFor="date">Date *</label>
                    <input id="date" name="date" type="date" required defaultValue={today} className={inputCls} />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="time">Time *</label>
                    <input id="time" name="time" type="time" required defaultValue={dhakaNowTime()} className={inputCls} />
                  </div>
                </div>
                <div>
                  <label className={labelCls} htmlFor="notes">Visit Notes</label>
                  <textarea id="notes" name="notes" rows={3} placeholder="Notes about the visit" className={inputCls} />
                </div>
                <div className="flex gap-2">
                  <button type="reset" className={btnGhost}>Clear</button>
                  <button type="submit" className={btnBlue}>Save Visit</button>
                </div>
              </form>
            ) : (
              <p className="text-sm text-slate-500">You have read-only access and cannot register walk-in visits.</p>
            )}
            <p className="text-xs text-slate-500 mt-3">
              A walk-in is saved as a lead (source Walk-in, stage Visit Scheduled) plus a visit
              record. A visit waiting to be seen is stored as “Scheduled” and shown here as Waiting.
            </p>
          </div>
        </Card>

        {/* Today's Walk-ins */}
        <Card>
          <div className="flex items-start justify-between gap-2 mb-3">
            <h2 className="font-bold">Today&apos;s Walk-ins — {todayLong()}</h2>
            <Link href={refreshHref} className={btnBlue}>Refresh</Link>
          </div>
          <div className="grid grid-cols-4 gap-2 mb-3 text-center">
            <div className="bg-blue-50 rounded-xl py-2">
              <p className="text-lg font-bold text-blue-700">{counters.visited}</p>
              <p className="text-xs text-slate-600">Visited</p>
            </div>
            <div className="bg-amber-50 rounded-xl py-2">
              <p className="text-lg font-bold text-amber-700">{counters.waiting}</p>
              <p className="text-xs text-slate-600">Waiting</p>
            </div>
            <div className="bg-green-50 rounded-xl py-2">
              <p className="text-lg font-bold text-green-700">{counters.admitted}</p>
              <p className="text-xs text-slate-600">Admitted</p>
            </div>
            <div className="bg-slate-100 rounded-xl py-2">
              <p className="text-lg font-bold">{counters.all}</p>
              <p className="text-xs text-slate-600">All</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 mb-3">
            {STATUS_FILTERS.map((s) => (
              <Pill
                key={s.value || "all"}
                href={filterHref(s.value)}
                active={wstatus === s.value}
                label={s.label}
                count={s.value === "" ? counters.all : counters[s.value as keyof typeof counters] ?? 0}
              />
            ))}
          </div>
          {filtered.length === 0 ? (
            <EmptyState text="No walk-in visits today." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-slate-500 border-b">
                    <th className="py-2 pr-2 font-semibold">Time</th>
                    <th className="py-2 pr-2 font-semibold">Name</th>
                    <th className="py-2 pr-2 font-semibold">Program</th>
                    <th className="py-2 pr-2 font-semibold">Officer</th>
                    <th className="py-2 pr-2 font-semibold">Status</th>
                    <th className="py-2 font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(({ visit: v, status }) => (
                    <tr key={v.id} className="border-b last:border-0">
                      <td className="py-2.5 pr-2 whitespace-nowrap">{fmtTime(v.scheduled_for)}</td>
                      <td className="py-2.5 pr-2 font-semibold">
                        {v.lead_id ? (
                          <Link href={`/leads/${v.lead_id}`} className="text-blue-600 hover:underline">
                            {v.lead_name}
                          </Link>
                        ) : (
                          v.lead_name
                        )}
                      </td>
                      <td className="py-2.5 pr-2">{programShortCode(leadMap.get(v.lead_id)?.program ?? "") || "—"}</td>
                      <td className="py-2.5 pr-2">{v.assigned_officer_name || "—"}</td>
                      <td className="py-2.5 pr-2">
                        <Badge tone={WALKIN_STATUS_TONES[status]}>{WALKIN_STATUS_LABELS[status]}</Badge>
                      </td>
                      <td className="py-2.5">
                        {v.lead_id ? (
                          <Link href={`/leads/${v.lead_id}`} className={btnBlue}>Call</Link>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
