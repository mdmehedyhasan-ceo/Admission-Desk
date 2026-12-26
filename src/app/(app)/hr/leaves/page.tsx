import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { LEAVE_TYPES, LEAVE_TYPE_LABELS, LEAVE_STATUS_LABELS } from "@/lib/constants";
import { applyLeave, decideLeave } from "../actions";

export const dynamic = "force-dynamic";

export default async function LeavesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const status = params.status ?? "";
  const supabase = await createServerSupabase();

  let query = supabase
    .from("leaves")
    .select("*")
    .order("start_date", { ascending: false })
    .limit(100);
  if (status) query = query.eq("status", status);
  const { data: leaves } = await query;

  const isCoordinator =
    session.profile?.role === "super_admin" || session.profile?.role === "coordinator";
  const writable = canWrite(session);

  return (
    <div className="space-y-4">
      <PageTitle title="Leave" subtitle={`${leaves?.length ?? 0} applications`} />

      <Card>
        <div className="flex flex-wrap gap-2">
          <Link href="/hr/leaves" className={`text-sm font-semibold rounded-full px-3 py-1.5 ${!status ? "bg-[#2563EB] text-white" : "bg-slate-100"}`}>All</Link>
          {["pending", "approved", "rejected"].map((s) => (
            <Link
              key={s}
              href={`/hr/leaves?status=${s}`}
              className={`text-sm font-semibold rounded-full px-3 py-1.5 ${status === s ? "bg-[#2563EB] text-white" : "bg-slate-100"}`}
            >
              {LEAVE_STATUS_LABELS[s]}
            </Link>
          ))}
        </div>
      </Card>

      {writable && (
        <Card>
          <h2 className="font-bold mb-3">Apply for Leave</h2>
          <form action={applyLeave} className="flex flex-wrap gap-2 items-end">
            <div>
              <label className={labelCls} htmlFor="leave_type">Type</label>
              <select id="leave_type" name="leave_type" className={inputCls}>
                {LEAVE_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="start_date">Start *</label>
              <input id="start_date" name="start_date" type="date" required className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="end_date">End</label>
              <input id="end_date" name="end_date" type="date" className={inputCls} />
            </div>
            <div className="flex-1 min-w-48">
              <label className={labelCls} htmlFor="reason">Reason *</label>
              <input id="reason" name="reason" required placeholder="Reason for leave" className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>Apply</button>
          </form>
        </Card>
      )}

      {(leaves ?? []).length === 0 ? (
        <Card><EmptyState text="No leave applications yet." /></Card>
      ) : (
        <div className="space-y-2">
          {(leaves ?? []).map((l) => (
            <Card key={l.id}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold">{l.user_name}</p>
                  <p className="text-sm text-slate-600">
                    {LEAVE_TYPE_LABELS[l.leave_type] ?? l.leave_type} • {formatDate(l.start_date)} → {formatDate(l.end_date)} • {l.days} {l.days === 1 ? "day" : "days"}
                    {l.is_preapproved ? " • Pre-approved" : ""}
                  </p>
                  <p className="text-sm text-slate-700">{l.reason}</p>
                  {l.decided_by && <p className="text-xs text-slate-500">Decided by: {l.decided_by}</p>}
                </div>
                <Badge tone={l.status === "approved" ? "green" : l.status === "rejected" ? "red" : "amber"}>
                  {LEAVE_STATUS_LABELS[l.status]}
                </Badge>
              </div>
              {isCoordinator && l.status === "pending" && (
                <form action={decideLeave} className="flex gap-2 mt-3">
                  <input type="hidden" name="id" value={l.id} />
                  <button type="submit" name="status" value="approved" className="bg-green-600 text-white text-sm font-bold rounded-xl px-3 py-2">Approve</button>
                  <button type="submit" name="status" value="rejected" className="bg-white border border-red-300 text-red-700 text-sm font-semibold rounded-xl px-3 py-2">Reject</button>
                </form>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
