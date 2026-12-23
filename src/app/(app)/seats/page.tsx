import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatBDT, formatDateTimeBn } from "@/lib/format";
import { PROGRAMS } from "@/lib/constants";
import { createSeatBooking, updateSeatBooking } from "./actions";

export const dynamic = "force-dynamic";

export default async function SeatsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const status = params.status ?? "";
  const supabase = await createServerSupabase();

  let query = supabase
    .from("seat_bookings")
    .select("*")
    .order("booked_at", { ascending: false })
    .limit(100);
  if (status) query = query.eq("status", status);
  const { data: bookings } = await query;

  const { data: leads } = await supabase
    .from("leads")
    .select("id, name, program")
    .not("stage", "in", '("admitted","rejected_lost")')
    .order("name")
    .limit(200);

  const isCoordinator = session.profile?.role === "super_admin" || session.profile?.role === "coordinator";
  const writable = canWrite(session);

  return (
    <div className="space-y-4">
      <PageTitle title="সিট বুকিং" subtitle={`${bookings?.length ?? 0}টি বুকিং`} />

      <Card>
        <div className="flex flex-wrap gap-2">
          {["", "waiting", "ready", "completed", "cancelled"].map((s) => (
            <Link
              key={s || "all"}
              href={s ? `/seats?status=${s}` : "/seats"}
              className={`text-sm font-semibold rounded-full px-3 py-1.5 ${status === s ? "bg-su-purple text-white" : "bg-slate-100"}`}
            >
              {s === "" ? "সব" : s === "waiting" ? "অপেক্ষায়" : s === "ready" ? "প্রস্তুত" : s === "completed" ? "সম্পন্ন" : "বাতিল"}
            </Link>
          ))}
        </div>
      </Card>

      {writable && (
        <Card>
          <h2 className="font-bold mb-3">নতুন সিট বুকিং</h2>
          <form action={createSeatBooking} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-48">
              <label className={labelCls} htmlFor="lead_id">লিড</label>
              <select id="lead_id" name="lead_id" className={inputCls}>
                <option value="">— লিড ছাড়া —</option>
                {(leads ?? []).map((l) => (
                  <option key={l.id} value={l.id}>{l.name} ({l.program})</option>
                ))}
              </select>
            </div>
            <div className="flex-1 min-w-40">
              <label className={labelCls} htmlFor="lead_name">নাম *</label>
              <input id="lead_name" name="lead_name" required placeholder="শিক্ষার্থীর নাম" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="program">প্রোগ্রাম</label>
              <select id="program" name="program" className={inputCls}>
                {PROGRAMS.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="target_amount">লক্ষ্য (৳)</label>
              <input id="target_amount" name="target_amount" type="number" defaultValue={12500} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="paid_amount">জমা (৳)</label>
              <input id="paid_amount" name="paid_amount" type="number" defaultValue={0} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="policy">পলিসি</label>
              <select id="policy" name="policy" className={inputCls}>
                <option value="Main">Main (৳১২,৫০০)</option>
                <option value="Policy-2">Policy-2 (৳৭,৫০০)</option>
              </select>
            </div>
            <button type="submit" className={btnPrimary}>বুকিং করুন</button>
          </form>
        </Card>
      )}

      {(bookings ?? []).length === 0 ? (
        <Card><EmptyState text="কোনো সিট বুকিং নেই।" /></Card>
      ) : (
        <div className="space-y-2">
          {(bookings ?? []).map((b) => {
            const balance = b.target_amount - b.paid_amount;
            const pct = Math.min(100, Math.round((b.paid_amount / Math.max(1, b.target_amount)) * 100));
            return (
              <Card key={b.id}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold">
                      {b.lead_id ? <Link href={`/leads/${b.lead_id}`} className="hover:text-su-purple">{b.lead_name}</Link> : b.lead_name}
                    </p>
                    <p className="text-sm text-slate-600">
                      {b.program} • {b.policy} • বুক করেছেন: {b.booked_by || "—"} • {formatDateTimeBn(b.booked_at)}
                    </p>
                    <p className="text-sm mt-1">
                      লক্ষ্য {formatBDT(b.target_amount)} • জমা {formatBDT(b.paid_amount)} • বাকি{" "}
                      <span className={balance > 0 ? "text-red-600 font-bold" : "text-green-700 font-bold"}>
                        {formatBDT(balance)}
                      </span>
                    </p>
                    <div className="h-2 bg-slate-200 rounded-full mt-2 overflow-hidden">
                      <div className="h-full bg-su-purple" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                  <Badge tone={b.status === "completed" ? "green" : b.status === "ready" ? "blue" : b.status === "cancelled" ? "red" : "amber"}>
                    {b.status === "waiting" ? "অপেক্ষায়" : b.status === "ready" ? "প্রস্তুত" : b.status === "completed" ? "সম্পন্ন" : "বাতিল"}
                  </Badge>
                </div>
                {isCoordinator && b.status !== "completed" && b.status !== "cancelled" && (
                  <form action={updateSeatBooking} className="flex flex-wrap gap-2 mt-3 items-end">
                    <input type="hidden" name="id" value={b.id} />
                    <div>
                      <label className={labelCls} htmlFor={`paid-${b.id}`}>জমা আপডেট (৳)</label>
                      <input id={`paid-${b.id}`} name="paid_amount" type="number" defaultValue={b.paid_amount} className={inputCls + " !w-32"} />
                    </div>
                    <button type="submit" name="status" value="" className={btnPrimary}>জমা আপডেট</button>
                    <button type="submit" name="status" value="completed" className="bg-green-600 text-white font-bold rounded-xl px-4 py-3">সম্পন্ন</button>
                    <button type="submit" name="status" value="cancelled" className="bg-white border border-red-300 text-red-700 font-semibold rounded-xl px-4 py-2.5">বাতিল</button>
                  </form>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
