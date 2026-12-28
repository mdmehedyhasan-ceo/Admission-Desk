import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite, canSeeAllLeads } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, inputCls, labelCls } from "@/components/ui";
import { PROGRAMS } from "@/lib/constants";
import { programShortCode } from "@/lib/programs";
import { createSeatBooking, updateSeatBooking } from "./actions";
import {
  SEAT_STATUS_LABELS,
  SEAT_STATUS_TONES,
  fmtDateTime,
  fmtMoney,
  buildHref,
  Pagination,
  btnBlue,
  btnWhite,
  btnGreen,
} from "../walk-in/helpers";
import type { SeatBooking } from "@/lib/types";

export const dynamic = "force-dynamic";

const STATUS_FILTERS = [
  { value: "", label: "All Status" },
  { value: "waiting", label: "Waiting" },
  { value: "ready", label: "Ready" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
] as const;

export default async function SeatsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const isAdmin = canSeeAllLeads(session);
  const writable = canWrite(session);
  const supabase = await createServerSupabase();

  const q = (params.q ?? "").trim();
  const status = params.status ?? "";
  const page = Math.max(1, Number(params.page ?? "1") || 1);
  const perPage = [10, 25, 50, 100].includes(Number(params.per_page))
    ? Number(params.per_page)
    : 10;

  const { data: scopedRaw } = await supabase
    .from("seat_bookings")
    .select("*")
    .order("booked_at", { ascending: false })
    .limit(1000);
  const scoped = (scopedRaw ?? []) as SeatBooking[];

  // seat_bookings has no booked-by id column, only a booked_by name, so
  // officer scoping matches on the signed-in user's full name. Unassigned
  // rows (empty booked_by) are visible to officers too.
  const myName = session.profile?.full_name ?? "";
  const visible = isAdmin
    ? scoped
    : scoped.filter((b) => !b.booked_by || b.booked_by === myName);

  const qLower = q.toLowerCase();
  const filtered = visible.filter((b) => {
    if (status && b.status !== status) return false;
    if (q) {
      const hay = `${b.lead_name} ${b.program} ${b.booked_by}`.toLowerCase();
      if (!hay.includes(qLower)) return false;
    }
    return true;
  });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const safePage = Math.min(page, totalPages);
  const rows = filtered.slice((safePage - 1) * perPage, safePage * perPage);

  const { data: leads } = await supabase
    .from("leads")
    .select("id, name, program, owner_name")
    .not("stage", "in", '("admitted","rejected_lost")')
    .order("name")
    .limit(200);
  const ownerByLeadId = new Map(
    ((leads ?? []) as { id: string; owner_name: string }[]).map((l) => [l.id, l.owner_name])
  );

  const selectCls = "rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm";
  const refreshHref = buildHref("/seats", { ...params });

  return (
    <div className="space-y-4">
      <PageTitle title="Seat Bookings" subtitle={`${total} bookings`} />

      {/* Reference summary from DataBrandix (second pass) — the live table
          below is the source of truth for this CRM. */}
      <Card>
        <h2 className="font-bold mb-1">Summary — Reference — DataBrandix</h2>
        <p className="text-xs text-slate-500 mb-3">
          Seat bookings as seen in DataBrandix on 25 Dec 2026. These counts are
          reference figures, not live counts from this CRM.
        </p>
        <div className="flex flex-wrap gap-2 text-sm">
          <Badge tone="green">19 Active</Badge>
          <Badge tone="amber">10 Overdue</Badge>
          <Badge tone="blue">22 Completed</Badge>
          <Badge tone="slate">0 Cancelled</Badge>
          <Badge tone="purple">Ready to admit 0</Badge>
        </div>
      </Card>

      {/* Filters */}
      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div className="flex-1 min-w-48">
            <input
              name="q"
              defaultValue={q}
              placeholder="Search by name, program or booked by"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <select name="status" defaultValue={status} className={selectCls}>
            {STATUS_FILTERS.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
          <button type="submit" className={btnBlue}>Filter</button>
          <Link href={refreshHref} className={btnWhite}>Refresh</Link>
        </form>
      </Card>

      {/* Table */}
      <Card>
        {rows.length === 0 ? (
          <EmptyState text="No seat bookings found." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-500 border-b">
                  <th className="py-2 pr-2 font-semibold">Lead Name</th>
                  <th className="py-2 pr-2 font-semibold">Interested Program</th>
                  <th className="py-2 pr-2 font-semibold">Target</th>
                  <th className="py-2 pr-2 font-semibold">Paid</th>
                  <th className="py-2 pr-2 font-semibold">Balance</th>
                  <th className="py-2 pr-2 font-semibold">Balance Deadline</th>
                  <th className="py-2 pr-2 font-semibold">Next Call</th>
                  <th className="py-2 pr-2 font-semibold">Last Contact</th>
                  <th className="py-2 pr-2 font-semibold">State</th>
                  <th className="py-2 pr-2 font-semibold">Booked By/On</th>
                  <th className="py-2 pr-2 font-semibold">Lead Owner</th>
                  <th className="py-2 pr-2 font-semibold">Flag</th>
                  <th className="py-2 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((b) => (
                  <tr key={b.id} className="border-b last:border-0">
                    <td className="py-2.5 pr-2 font-semibold">
                      {b.lead_id ? (
                        <Link href={`/leads/${b.lead_id}`} className="text-blue-600 hover:underline">
                          {b.lead_name}
                        </Link>
                      ) : (
                        b.lead_name
                      )}
                    </td>
                    <td className="py-2.5 pr-2">{b.program ? programShortCode(b.program) : "—"}</td>
                    <td className="py-2.5 pr-2">{fmtMoney(b.target_amount)}</td>
                    <td className="py-2.5 pr-2">{fmtMoney(b.paid_amount)}</td>
                    <td className="py-2.5 pr-2">{fmtMoney(b.target_amount - b.paid_amount)}</td>
                    <td className="py-2.5 pr-2">—</td>
                    <td className="py-2.5 pr-2">—</td>
                    <td className="py-2.5 pr-2">—</td>
                    <td className="py-2.5 pr-2">
                      <Badge tone={SEAT_STATUS_TONES[b.status] ?? "slate"}>
                        {SEAT_STATUS_LABELS[b.status] ?? b.status}
                      </Badge>
                    </td>
                    <td className="py-2.5 pr-2 whitespace-nowrap">
                      {b.booked_by || "—"}
                      <span className="block text-xs text-slate-500">{fmtDateTime(b.booked_at)}</span>
                    </td>
                    <td className="py-2.5 pr-2">{b.lead_id ? ownerByLeadId.get(b.lead_id) || "—" : "—"}</td>
                    <td className="py-2.5 pr-2">—</td>
                    <td className="py-2.5">
                      {b.lead_id ? (
                        <Link href={`/leads/${b.lead_id}`} className="text-blue-600 font-semibold hover:underline">
                          View
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-slate-500 mt-3">
          Balance is Target minus Paid. Balance Deadline, Next Call, Last
          Contact and Flag have no backing field in the seat_bookings table, so
          they show “—”. Lead Owner comes from the linked lead.
        </p>
        <div className="mt-4">
          <Pagination base="/seats" params={params} page={safePage} perPage={perPage} total={total} />
        </div>
      </Card>

      {/* Create booking */}
      {writable && (
        <Card>
          <h2 className="font-bold mb-3">New Seat Booking</h2>
          <form action={createSeatBooking} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-48">
              <label className={labelCls} htmlFor="lead_id">Lead</label>
              <select id="lead_id" name="lead_id" className={inputCls}>
                <option value="">— No lead —</option>
                {(leads ?? []).map((l) => (
                  <option key={l.id} value={l.id}>{l.name} ({programShortCode(l.program ?? "")})</option>
                ))}
              </select>
            </div>
            <div className="flex-1 min-w-40">
              <label className={labelCls} htmlFor="lead_name">Name *</label>
              <input id="lead_name" name="lead_name" required placeholder="Student name" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="program">Program</label>
              <select id="program" name="program" className={inputCls}>
                {PROGRAMS.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="target_amount">Target (৳)</label>
              <input id="target_amount" name="target_amount" type="number" defaultValue={12500} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="paid_amount">Paid (৳)</label>
              <input id="paid_amount" name="paid_amount" type="number" defaultValue={0} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="policy">Policy</label>
              <select id="policy" name="policy" className={inputCls}>
                <option value="Main">Main (৳12,500)</option>
                <option value="Policy-2">Policy-2 (৳7,500)</option>
              </select>
            </div>
            <button type="submit" className={btnBlue}>Book Seat</button>
          </form>
        </Card>
      )}

      {/* Coordinator: update paid amount / complete / cancel */}
      {isAdmin && rows.some((b) => b.status !== "completed" && b.status !== "cancelled") && (
        <Card>
          <h2 className="font-bold mb-3">Update Booking</h2>
          <div className="space-y-3">
            {rows
              .filter((b) => b.status !== "completed" && b.status !== "cancelled")
              .map((b) => (
                <form key={b.id} action={updateSeatBooking} className="flex flex-wrap gap-2 items-end border-b last:border-0 pb-3">
                  <input type="hidden" name="id" value={b.id} />
                  <span className="font-semibold text-sm min-w-40">{b.lead_name}</span>
                  <div>
                    <label className={labelCls} htmlFor={`paid-${b.id}`}>Paid Amount (৳)</label>
                    <input id={`paid-${b.id}`} name="paid_amount" type="number" defaultValue={b.paid_amount} className={inputCls + " !w-32"} />
                  </div>
                  <button type="submit" name="status" value="" className={btnBlue}>Update Paid</button>
                  <button type="submit" name="status" value="completed" className={btnGreen}>Complete</button>
                  <button type="submit" name="status" value="cancelled" className="inline-block bg-white border border-red-300 text-red-700 font-semibold rounded-xl px-4 py-2.5 text-sm">Cancel</button>
                </form>
              ))}
          </div>
        </Card>
      )}
    </div>
  );
}
