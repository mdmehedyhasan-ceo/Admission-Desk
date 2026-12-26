import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { TICKET_STATUSES, TICKET_STATUS_LABELS } from "@/lib/constants";
import { createTicket, updateTicketStatus } from "../actions";

export const dynamic = "force-dynamic";

export default async function TicketsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const status = params.status ?? "";
  const supabase = await createServerSupabase();

  let query = supabase
    .from("tickets")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);
  if (status) query = query.eq("status", status);
  const { data: tickets } = await query;

  const isCoordinator =
    session.profile?.role === "super_admin" || session.profile?.role === "coordinator";
  const writable = canWrite(session);

  return (
    <div className="space-y-4">
      <PageTitle title="Tickets" subtitle={`${tickets?.length ?? 0} tickets`} />

      <Card>
        <div className="flex flex-wrap gap-2">
          <a href="/work/tickets" className={`text-sm font-semibold rounded-full px-3 py-1.5 ${!status ? "bg-[#2563EB] text-white" : "bg-slate-100"}`}>All</a>
          {TICKET_STATUSES.map((s) => (
            <a
              key={s}
              href={`/work/tickets?status=${s}`}
              className={`text-sm font-semibold rounded-full px-3 py-1.5 ${status === s ? "bg-[#2563EB] text-white" : "bg-slate-100"}`}
            >
              {TICKET_STATUS_LABELS[s]}
            </a>
          ))}
        </div>
      </Card>

      {writable && (
        <Card>
          <h2 className="font-bold mb-3">New Ticket</h2>
          <form action={createTicket} className="space-y-3">
            <div>
              <label className={labelCls} htmlFor="title">Title *</label>
              <input id="title" name="title" required placeholder="Issue title" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="description">Description</label>
              <textarea id="description" name="description" rows={3} placeholder="Describe the issue…" className={inputCls} />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className={labelCls} htmlFor="priority">Priority</label>
                <select id="priority" name="priority" className={inputCls}>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
              <div>
                <label className={labelCls} htmlFor="channel">Channel</label>
                <input id="channel" name="channel" placeholder="Phone / Web" className={inputCls} />
              </div>
              <div>
                <label className={labelCls} htmlFor="type">Type</label>
                <input id="type" name="type" placeholder="Technical / General" className={inputCls} />
              </div>
            </div>
            <button type="submit" className={btnPrimary}>Create Ticket</button>
          </form>
        </Card>
      )}

      {(tickets ?? []).length === 0 ? (
        <Card><EmptyState text="No tickets yet." /></Card>
      ) : (
        <div className="space-y-2">
          {(tickets ?? []).map((t) => (
            <Card key={t.id}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold">{t.title}</p>
                  {t.description && <p className="text-sm text-slate-700 mt-0.5">{t.description}</p>}
                  <p className="text-xs text-slate-500 mt-1">
                    {t.type || "—"} • {t.channel || "—"} • Assigned to: {t.assigned_to || "—"} • {formatDateTime(t.created_at)}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0">
                  <Badge tone={t.status === "resolved" || t.status === "closed" ? "green" : t.status === "pending" ? "amber" : "blue"}>
                    {TICKET_STATUS_LABELS[t.status]}
                  </Badge>
                  <Badge tone={t.priority === "high" ? "red" : "slate"}>{t.priority}</Badge>
                </div>
              </div>
              {isCoordinator && t.status !== "closed" && (
                <form action={updateTicketStatus} className="flex flex-wrap gap-2 mt-3">
                  <input type="hidden" name="id" value={t.id} />
                  {t.status !== "resolved" && (
                    <button type="submit" name="status" value="resolved" className="bg-green-600 text-white text-sm font-bold rounded-xl px-3 py-2">Resolved</button>
                  )}
                  {t.status === "open" && (
                    <button type="submit" name="status" value="pending" className="bg-white border border-slate-300 text-sm font-semibold rounded-xl px-3 py-2">Pending</button>
                  )}
                  <button type="submit" name="status" value="closed" className="bg-white border border-slate-300 text-sm font-semibold rounded-xl px-3 py-2">Close</button>
                </form>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
