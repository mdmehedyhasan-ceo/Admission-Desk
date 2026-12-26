import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite, canSeeAllLeads } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, StatCard, inputCls, labelCls } from "@/components/ui";
import { fmtDate, fmtDateTime, btnBlue, btnGhostSmall } from "./en-format";
import { createTicket } from "./actions";
import type { Ticket, Lead } from "@/lib/types";

export const dynamic = "force-dynamic";

const CATEGORIES = [
  "Application Issue",
  "Payment Issue",
  "Document Issue",
  "Admission Issue",
  "Technical Issue",
  "Other",
];
const PRIORITIES = ["low", "medium", "high", "urgent"] as const;
const STATUSES = ["open", "pending", "resolved", "closed"] as const;

const STATUS_LABELS: Record<string, string> = {
  open: "Open",
  pending: "In Progress",
  resolved: "Resolved",
  closed: "Closed",
};
const STATUS_TONE: Record<string, "blue" | "amber" | "green" | "slate"> = {
  open: "blue",
  pending: "amber",
  resolved: "green",
  closed: "slate",
};
const PRIORITY_TONE: Record<string, "green" | "amber" | "red" | "slate"> = {
  low: "green",
  medium: "amber",
  high: "red",
  urgent: "red",
};

const LEAD_PREFIX = /^\[Lead: (.*?) \| (.*?)\]\s*/;

function parseLead(t: Ticket): { name: string; mobile: string; body: string } {
  const m = t.description.match(LEAD_PREFIX);
  if (!m) return { name: "—", mobile: "", body: t.description };
  return { name: m[1], mobile: m[2], body: t.description.slice(m[0].length) };
}

const PAGE_SIZE = 10;

export default async function SupportDeskPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const q = (params.q ?? "").trim().toLowerCase();
  const priority = params.priority ?? "";
  const category = params.category ?? "";
  const status = params.status ?? "";
  const viewId = params.view ?? "";
  const page = Math.max(1, Number(params.page ?? "1") || 1);
  const supabase = await createServerSupabase();
  const writable = canWrite(session);
  const seeAll = canSeeAllLeads(session);
  const myName = session.profile?.full_name ?? "";

  const { data: ticketsRaw } = await supabase
    .from("tickets")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);
  const allTickets = (ticketsRaw ?? []) as Ticket[];
  // Role scoping: officers only see tickets assigned to them (the creator's
  // name is stored in assigned_to on insert — the tickets table has no
  // creator/owner column). Super Admin / Coordinator see all.
  const scoped = seeAll ? allTickets : allTickets.filter((t) => t.assigned_to === myName);

  const counts = {
    open: scoped.filter((t) => t.status === "open").length,
    pending: scoped.filter((t) => t.status === "pending").length,
    resolved: scoped.filter((t) => t.status === "resolved").length,
    closed: scoped.filter((t) => t.status === "closed").length,
  };

  let filtered = scoped;
  if (priority) filtered = filtered.filter((t) => t.priority === priority);
  if (category) filtered = filtered.filter((t) => t.type === category);
  if (status) filtered = filtered.filter((t) => t.status === status);
  if (q) {
    filtered = filtered.filter((t) => {
      const lead = parseLead(t);
      return (
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        lead.name.toLowerCase().includes(q) ||
        lead.mobile.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q)
      );
    });
  }

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const viewed = viewId ? scoped.find((t) => t.id === viewId) : undefined;

  // Leads for the New Ticket form (role-scoped by RLS + explicit owner filter).
  let leadQuery = supabase.from("leads").select("id, name, mobile").order("created_at", { ascending: false }).limit(200);
  if (!seeAll) leadQuery = leadQuery.eq("owner_id", session.authId);
  const { data: leadsRaw } = await leadQuery;
  const leads = (leadsRaw ?? []) as Pick<Lead, "id" | "name" | "mobile">[];

  const queryString = (overrides: Record<string, string>) => {
    const sp = new URLSearchParams();
    if (q) sp.set("q", q);
    if (priority) sp.set("priority", priority);
    if (category) sp.set("category", category);
    if (status) sp.set("status", status);
    for (const [k, v] of Object.entries(overrides)) {
      if (v) sp.set(k, v);
      else sp.delete(k);
    }
    const s = sp.toString();
    return s ? `/support-desk?${s}` : "/support-desk";
  };

  return (
    <div className="space-y-4">
      <PageTitle
        title="Lead Support Desk"
        subtitle="Support tickets for admission leads. Create a ticket when a lead reports a problem with their application, admission, or payment."
        action={
          writable ? (
            <details className="relative">
              <summary className={`${btnBlue} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
                New Ticket
              </summary>
              <div className="absolute right-0 z-10 mt-2 w-[min(92vw,480px)] bg-white rounded-2xl shadow-card border border-slate-200 p-4">
                <h2 className="font-bold mb-3">New Ticket</h2>
                <form action={createTicket} className="space-y-3">
                  <div>
                    <label className={labelCls} htmlFor="lead_id">Lead</label>
                    <select id="lead_id" name="lead_id" className={inputCls} defaultValue="">
                      <option value="">No lead / General</option>
                      {leads.map((l) => (
                        <option key={l.id} value={l.id}>{l.name} — {l.mobile}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="subject">Subject *</label>
                    <input id="subject" name="subject" required className={inputCls} placeholder="Short summary of the problem" />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className={labelCls} htmlFor="category">Category *</label>
                      <select id="category" name="category" required className={inputCls}>
                        {CATEGORIES.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={labelCls} htmlFor="priority">Priority *</label>
                      <select id="priority" name="priority" required className={inputCls} defaultValue="medium">
                        {PRIORITIES.map((p) => (
                          <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="description">Description *</label>
                    <textarea id="description" name="description" required rows={4} className={inputCls} placeholder="Describe the problem in detail" />
                  </div>
                  <button type="submit" className={btnBlue}>Create Ticket</button>
                </form>
              </div>
            </details>
          ) : undefined
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <StatCard label="Open Tickets" value={String(counts.open)} tone="blue" />
        <StatCard label="In Progress" value={String(counts.pending)} tone="amber" />
        <StatCard label="Resolved" value={String(counts.resolved)} tone="green" />
        <StatCard label="Closed" value={String(counts.closed)} tone="slate" />
        <StatCard label="Total Tickets" value={String(scoped.length)} tone="purple" />
      </div>

      {!seeAll && (
        <p className="text-xs text-slate-500">Showing only tickets assigned to you.</p>
      )}

      {viewed && (
        <Card>
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs text-slate-500">Ticket #{viewed.id.slice(0, 8).toUpperCase()}</p>
              <h2 className="font-bold text-lg">{viewed.title}</h2>
              <p className="text-sm text-slate-600 mt-1 whitespace-pre-wrap">{parseLead(viewed).body}</p>
              <p className="text-xs text-slate-500 mt-2">
                Lead: {parseLead(viewed).name}
                {parseLead(viewed).mobile ? ` (${parseLead(viewed).mobile})` : ""} • Created {fmtDateTime(viewed.created_at)} • Assigned to {viewed.assigned_to || "—"}
              </p>
            </div>
            <Link href={queryString({ view: "" })} className={btnGhostSmall}>Close</Link>
          </div>
        </Card>
      )}

      <Card>
        <form method="get" className="flex flex-wrap gap-2">
          <input
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Search by lead name, email, phone or ticket number"
            className="flex-1 min-w-48 rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <select name="priority" defaultValue={priority} className="rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm">
            <option value="">All Priorities</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</option>
            ))}
          </select>
          <select name="category" defaultValue={category} className="rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm">
            <option value="">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select name="status" defaultValue={status} className="rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm">
            <option value="">All Status</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>{STATUS_LABELS[s]}</option>
            ))}
          </select>
          <button type="submit" className={btnBlue}>Filter</button>
        </form>
      </Card>

      <Card>
        {pageRows.length === 0 ? (
          <EmptyState text="No tickets found" />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-slate-500 border-b">
                    <th className="py-2 pr-2 font-semibold">Ticket ID</th>
                    <th className="py-2 pr-2 font-semibold">Lead</th>
                    <th className="py-2 pr-2 font-semibold">Subject</th>
                    <th className="py-2 pr-2 font-semibold">Category</th>
                    <th className="py-2 pr-2 font-semibold">Priority</th>
                    <th className="py-2 pr-2 font-semibold">Status</th>
                    <th className="py-2 pr-2 font-semibold">Created</th>
                    <th className="py-2 pr-2 font-semibold">Assigned To</th>
                    <th className="py-2 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((t) => {
                    const lead = parseLead(t);
                    return (
                      <tr key={t.id} className="border-b last:border-0">
                        <td className="py-2.5 pr-2 font-mono text-xs">#{t.id.slice(0, 8).toUpperCase()}</td>
                        <td className="py-2.5 pr-2 font-semibold">{lead.name}</td>
                        <td className="py-2.5 pr-2">{t.title}</td>
                        <td className="py-2.5 pr-2">{t.type || "—"}</td>
                        <td className="py-2.5 pr-2">
                          <Badge tone={PRIORITY_TONE[t.priority] ?? "slate"}>{t.priority ? t.priority[0].toUpperCase() + t.priority.slice(1) : "—"}</Badge>
                        </td>
                        <td className="py-2.5 pr-2">
                          <Badge tone={STATUS_TONE[t.status] ?? "slate"}>{STATUS_LABELS[t.status] ?? t.status}</Badge>
                        </td>
                        <td className="py-2.5 pr-2 whitespace-nowrap">{fmtDate(t.created_at)}</td>
                        <td className="py-2.5 pr-2">{t.assigned_to || "—"}</td>
                        <td className="py-2.5">
                          <Link href={queryString({ view: t.id })} className={btnGhostSmall}>View</Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between mt-3 text-sm text-slate-600">
              <span>
                Showing {(page - 1) * PAGE_SIZE + 1} to {Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length} entries
              </span>
              <span className="flex gap-2">
                <Link
                  href={queryString({ page: String(Math.max(1, page - 1)) })}
                  className={`${btnGhostSmall} ${page <= 1 ? "opacity-50 pointer-events-none" : ""}`}
                >
                  Previous
                </Link>
                <Link
                  href={queryString({ page: String(Math.min(totalPages, page + 1)) })}
                  className={`${btnGhostSmall} ${page >= totalPages ? "opacity-50 pointer-events-none" : ""}`}
                >
                  Next
                </Link>
              </span>
            </div>
          </>
        )}
      </Card>

      <p className="text-xs text-slate-500">
        Note: the tickets table has no lead link or creator column. The category is stored in the ticket type, the lead name and
        mobile are stored at the start of the description, and the creator&apos;s name is stored as the assignee. Status
        &ldquo;In Progress&rdquo; is stored as &ldquo;pending&rdquo; in the database.
      </p>
    </div>
  );
}
