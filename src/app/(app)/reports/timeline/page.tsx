import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, EmptyState, Pill, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { escapeLike } from "../../monitor/monitor-lib";

export const dynamic = "force-dynamic";

interface NoteRow {
  id: string;
  lead_id: string;
  author_name: string;
  kind: string;
  body: string;
  outcome: string;
  created_at: string;
}

const KIND_TONE: Record<string, "blue" | "green" | "slate" | "amber" | "purple"> = {
  call: "blue",
  note: "slate",
  visit: "green",
  followup: "amber",
  system: "purple",
};

const KIND_LABEL: Record<string, string> = {
  call: "Call",
  note: "Note",
  visit: "Visit",
  followup: "Follow-up",
  system: "System",
};

/**
 * Timeline Report — activity timeline from the existing lead_notes table
 * (calls, notes, visits, follow-ups, system entries), date-filtered.
 * Lead names are resolved from the leads table for the notes shown.
 */
export default async function TimelineReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const from = params.from ?? "";
  const to = params.to ?? "";
  const kind = params.kind ?? "all";
  const author = params.author ?? "";
  const supabase = await createServerSupabase();

  let query = supabase
    .from("lead_notes")
    .select("id, lead_id, author_name, kind, body, outcome, created_at")
    .order("created_at", { ascending: false })
    .limit(500);
  if (from) query = query.gte("created_at", `${from}T00:00:00`);
  if (to) query = query.lte("created_at", `${to}T23:59:59`);
  if (kind !== "all") query = query.eq("kind", kind);
  if (author) query = query.ilike("author_name", `%${escapeLike(author)}%`);

  const { data } = await query;
  const rows = (data ?? []) as NoteRow[];

  const leadIds = [...new Set(rows.map((r) => r.lead_id))];
  const nameByLeadId = new Map<string, string>();
  if (leadIds.length > 0) {
    const { data: leadsData } = await supabase
      .from("leads")
      .select("id, name")
      .in("id", leadIds)
      .limit(500);
    for (const l of (leadsData ?? []) as { id: string; name: string }[]) nameByLeadId.set(l.id, l.name);
  }

  // Group by day for the timeline.
  const byDay = new Map<string, NoteRow[]>();
  for (const r of rows) {
    const day = r.created_at.slice(0, 10);
    const list = byDay.get(day) ?? [];
    list.push(r);
    byDay.set(day, list);
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Timeline Report" breadcrumb="Reports • Timeline Report" />

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div>
            <label className={labelCls} htmlFor="from">From</label>
            <input id="from" name="from" type="date" defaultValue={from} className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="to">To</label>
            <input id="to" name="to" type="date" defaultValue={to} className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="kind">Type</label>
            <select id="kind" name="kind" defaultValue={kind} className={inputCls}>
              <option value="all">All</option>
              <option value="call">Call</option>
              <option value="note">Note</option>
              <option value="visit">Visit</option>
              <option value="followup">Follow-up</option>
              <option value="system">System</option>
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="author">Author</label>
            <input id="author" name="author" defaultValue={author} placeholder="All authors" className={inputCls} />
          </div>
          <button type="submit" className={btnPrimary}>Filter</button>
        </form>
        <p className="text-xs text-slate-500 mt-3">
          {rows.length} activit{rows.length === 1 ? "y" : "ies"}
          {from || to ? ` from ${from || "…"} to ${to || "…"}` : ""} — from lead notes (calls, notes, visits,
          follow-ups and system entries).
        </p>
      </Card>

      {rows.length === 0 ? (
        <Card>
          <EmptyState text="No activity found for the selected period." />
        </Card>
      ) : (
        <div className="space-y-4">
          {[...byDay.entries()].map(([day, entries]) => (
            <Card key={day}>
              <h2 className="font-bold text-slate-900 mb-3">{day}</h2>
              <div className="space-y-3">
                {entries.map((r) => (
                  <div key={r.id} className="flex gap-3">
                    <div className="flex flex-col items-center">
                      <span className="w-2.5 h-2.5 rounded-full bg-blue-600 mt-1.5 shrink-0" />
                      <span className="w-px flex-1 bg-slate-200" />
                    </div>
                    <div className="pb-3 min-w-0">
                      <p className="text-sm">
                        <Pill tone={KIND_TONE[r.kind] ?? "slate"}>{KIND_LABEL[r.kind] ?? r.kind}</Pill>{" "}
                        <span className="font-semibold">{nameByLeadId.get(r.lead_id) ?? "Lead"}</span>
                        {r.outcome && <span className="text-slate-500"> — {r.outcome}</span>}
                      </p>
                      {r.body && <p className="text-sm text-slate-600 mt-1 break-words">{r.body}</p>}
                      <p className="text-xs text-slate-500 mt-1">
                        {r.author_name || "—"} • {formatDateTime(r.created_at)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
