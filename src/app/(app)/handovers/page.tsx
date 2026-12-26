import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canSeeAllLeads } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState } from "@/components/ui";
import type { Handover, Lead } from "@/lib/types";

export const dynamic = "force-dynamic";

/* ------------------------------------------------------------------ */
/* Local English helpers. The shared format/constants helpers use      */
/* Bengali digits and labels, so this page formats everything in       */
/* English: dates DD-MM-YYYY, times 12-hour.                          */
/* ------------------------------------------------------------------ */

const STAGE_LABELS_EN: Record<string, string> = {
  new_lead: "New Lead",
  in_contact: "Stay In Contact",
  hot_call: "Hot Call",
  visit_scheduled: "Schedule Visit",
  visited: "Visited",
  admitted: "Admission Confirmed",
  rejected_lost: "Lost",
};

const SOURCE_LABELS_EN: Record<string, string> = {
  web: "Website",
  facebook: "Facebook",
  referral: "Referral",
  walk_in: "Walk-in",
  phone: "Phone Call",
};

function fmtDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}-${mm}-${d.getFullYear()}`;
}

/* Spec status labels mapped to what the database can actually store.
   The handovers table only allows status 'to_call' | 'done' (see
   supabase/schema.sql). "In Progress" and "Handed Back" have no DB
   value, so filtering by them returns no rows and a note is shown. */
const STATUS_OPTIONS = [
  { value: "", label: "All Statuses" },
  { value: "waiting", label: "Waiting" },
  { value: "in_progress", label: "In Progress" },
  { value: "admitted", label: "Admitted" },
  { value: "handed_back", label: "Handed Back" },
  { value: "unassigned", label: "Unassigned" },
  { value: "lost", label: "Lost" },
];

const REASON_OPTIONS = ["Unreachable", "Left Job", "No Response", "Resigned", "Other"];

/* Best-effort reason derived from the latest note on the lead.
   The handovers table has NO reason column (schema gap), so this is a
   keyword scan of free text, not a stored value. Returns null when
   nothing matches. */
function deriveReasonFromNote(body: string | null | undefined): string | null {
  if (!body) return null;
  const b = body.toLowerCase();
  if (/unreachable|not reachable|could not reach|no answer|not answering/.test(b)) return "Unreachable";
  if (/resigned/.test(b)) return "Resigned";
  if (/left (the )?job|quit( the)? job|left job/.test(b)) return "Left Job";
  if (/no response|not responding|did not respond|no reply|not replied/.test(b)) return "No Response";
  return null;
}

function pageHref(
  base: string,
  params: Record<string, string | undefined>,
  overrides: Record<string, string | undefined>
): string {
  const merged: Record<string, string> = {};
  for (const [k, v] of Object.entries({ ...params, ...overrides })) {
    if (v !== undefined && v !== "") merged[k] = v;
  }
  const qs = new URLSearchParams(merged).toString();
  return qs ? `${base}?${qs}` : base;
}

function StatBox({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "blue" | "amber" | "green" | "slate" | "red";
}) {
  const tones: Record<string, string> = {
    blue: "bg-blue-50 text-blue-800 border-blue-100",
    amber: "bg-amber-50 text-amber-800 border-amber-100",
    green: "bg-green-50 text-green-800 border-green-100",
    slate: "bg-slate-100 text-slate-700 border-slate-200",
    red: "bg-red-50 text-red-800 border-red-100",
  };
  return (
    <div className={`rounded-2xl border p-4 shadow-sm ${tones[tone]}`}>
      <p className="text-xs font-semibold uppercase tracking-wide opacity-80">{label}</p>
      <p className="text-2xl font-bold leading-tight mt-1">{value}</p>
    </div>
  );
}

export default async function HandoversPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const status = params.status ?? "";
  const source = params.source ?? "";
  const page = Math.max(1, Number(params.page ?? "1") || 1);
  const perPage = [10, 25, 50, 100].includes(Number(params.per_page))
    ? Number(params.per_page)
    : 10;
  const supabase = await createServerSupabase();
  const seeAll = canSeeAllLeads(session);
  const readOnly = session.profile?.role === "viewer";

  let hQuery = supabase
    .from("handovers")
    .select("*")
    .order("handed_at", { ascending: false })
    .limit(500);
  if (!seeAll) hQuery = hQuery.eq("to_officer_id", session.authId);
  const { data: handoversRaw } = await hQuery;
  const handovers = (handoversRaw ?? []) as Handover[];

  // Linked leads: phone, email, source and stage for each handover.
  const leadIds = [...new Set(handovers.map((h) => h.lead_id))];
  const leadMap = new Map<string, Lead>();
  if (leadIds.length > 0) {
    const { data: leadsRaw } = await supabase
      .from("leads")
      .select("id, name, mobile, email, program, source, stage, owner_id, owner_name")
      .in("id", leadIds);
    ((leadsRaw ?? []) as Lead[]).forEach((l) => leadMap.set(l.id, l));
  }

  // Latest note per lead, used only to derive a handover reason.
  const reasonMap = new Map<string, string>();
  if (leadIds.length > 0) {
    const { data: notesRaw } = await supabase
      .from("lead_notes")
      .select("lead_id, body, created_at")
      .in("lead_id", leadIds)
      .order("created_at", { ascending: false })
      .limit(1000);
    const seen = new Set<string>();
    for (const n of (notesRaw ?? []) as { lead_id: string; body: string }[]) {
      if (seen.has(n.lead_id)) continue;
      seen.add(n.lead_id);
      const reason = deriveReasonFromNote(n.body);
      if (reason) reasonMap.set(n.lead_id, reason);
    }
  }

  // Summary cards. Only "to_call" / "done" exist in the DB; the rest
  // are derived from the linked lead where possible.
  const toCall = handovers.filter((h) => h.status === "to_call");
  const waiting = toCall.filter((h) => {
    const lead = leadMap.get(h.lead_id);
    return !lead || (lead.stage !== "admitted" && lead.stage !== "rejected_lost");
  });
  const admitted = handovers.filter((h) => leadMap.get(h.lead_id)?.stage === "admitted");
  const unassigned = handovers.filter((h) => !h.to_officer_id);
  // "Handed Back" has no stored value anywhere: always 0 (schema gap).
  const handedBack = 0;

  const unmappedStatus = status === "in_progress" || status === "handed_back";

  let filtered = handovers;
  if (q) {
    const needle = q.toLowerCase();
    const digits = q.replace(/\D/g, "");
    filtered = filtered.filter((h) => {
      const lead = leadMap.get(h.lead_id);
      if (h.lead_name.toLowerCase().includes(needle)) return true;
      if (lead?.mobile && digits.length >= 4 && lead.mobile.replace(/\D/g, "").includes(digits)) return true;
      if (lead?.email && lead.email.toLowerCase().includes(needle)) return true;
      return false;
    });
  }
  if (source) {
    filtered = filtered.filter((h) => leadMap.get(h.lead_id)?.source === source);
  }
  if (status === "waiting") filtered = filtered.filter((h) => h.status === "to_call");
  else if (status === "admitted") filtered = filtered.filter((h) => leadMap.get(h.lead_id)?.stage === "admitted");
  else if (status === "unassigned") filtered = filtered.filter((h) => !h.to_officer_id);
  else if (status === "lost") filtered = filtered.filter((h) => leadMap.get(h.lead_id)?.stage === "rejected_lost");
  else if (status === "in_progress" || status === "handed_back") filtered = [];

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const safePage = Math.min(page, totalPages);
  const rows = filtered.slice((safePage - 1) * perPage, safePage * perPage);
  const from = total === 0 ? 0 : (safePage - 1) * perPage + 1;
  const to = Math.min(total, safePage * perPage);

  const selectCls = "rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm";
  const filterParams: Record<string, string | undefined> = {
    q: params.q,
    status: params.status,
    source: params.source,
    per_page: params.per_page,
  };

  return (
    <div className="space-y-4">
      <PageTitle
        title="Handovers"
        subtitle={
          seeAll
            ? `${handovers.length} handovers in total`
            : "Handovers assigned to you"
        }
      />

      <div className="rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
        Handovers are leads reassigned to you by a team leader. Call each lead, log the
        outcome, and set a follow-up — the lead stays in your desk until you hand it back
        or mark it lost.
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatBox label="To Call" value={toCall.length} tone="blue" />
        <StatBox label="Waiting" value={waiting.length} tone="amber" />
        <StatBox label="Admitted" value={admitted.length} tone="green" />
        <StatBox label="Handed Back" value={handedBack} tone="slate" />
        <StatBox label="Unassigned" value={unassigned.length} tone="red" />
      </div>
      <p className="text-xs text-slate-500">
        Note: the handovers table stores only To Call and Done. Admitted and Unassigned
        are derived from the linked lead; Handed Back has no stored value, so it always
        shows 0 until a handover outcome is added to the database.
      </p>

      <Card>
        <form method="get" className="flex flex-wrap gap-2">
          <input
            name="q"
            defaultValue={q}
            placeholder="Search by name, phone or email"
            className="flex-1 min-w-44 rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <select name="status" defaultValue={status} className={selectCls}>
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          <select
            name="reason"
            defaultValue=""
            disabled
            title="Reason is not stored in the database, so this filter is unavailable."
            className={`${selectCls} disabled:opacity-60`}
          >
            <option value="">All Reasons</option>
            {REASON_OPTIONS.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
          <select name="source" defaultValue={source} className={selectCls}>
            <option value="">All Sources</option>
            <option value="web">Website</option>
            <option value="facebook">Facebook</option>
            <option value="walk_in">Walk-in</option>
            <option value="referral">Referral</option>
            <option value="phone">Phone Call</option>
          </select>
          <button type="submit" className="bg-blue-600 text-white font-bold rounded-xl px-4 py-2 text-sm">
            Search
          </button>
          {(q || status || source) && (
            <Link href="/handovers" className="text-sm text-blue-600 font-semibold self-center">
              Reset
            </Link>
          )}
        </form>
        <p className="text-xs text-slate-500 mt-2">
          The Reason filter is disabled: the handovers table has no reason column, so
          reasons cannot be filtered reliably. The Reason column below shows a reason
          only when it can be guessed from the latest note on the lead.
        </p>
      </Card>

      {unmappedStatus && (
        <Card>
          <p className="text-sm text-amber-800">
            No records: the status “{STATUS_OPTIONS.find((o) => o.value === status)?.label}”
            has no matching value in the database. Handovers only store To Call and Done.
          </p>
        </Card>
      )}

      {rows.length === 0 ? (
        <Card>
          <EmptyState text="No handovers found for these filters." />
        </Card>
      ) : (
        <Card className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3 font-semibold">Lead</th>
                <th className="px-4 py-3 font-semibold">Program</th>
                <th className="px-4 py-3 font-semibold">Contact</th>
                <th className="px-4 py-3 font-semibold">Previous Owner</th>
                <th className="px-4 py-3 font-semibold">Reason</th>
                <th className="px-4 py-3 font-semibold">Handed Over</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((h) => {
                const lead = leadMap.get(h.lead_id);
                const reason = reasonMap.get(h.lead_id);
                return (
                  <tr key={h.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <Link href={`/leads/${h.lead_id}`} className="font-semibold text-blue-600 hover:underline">
                        {h.lead_name}
                      </Link>
                      {lead && (
                        <p className="text-xs text-slate-500">
                          {STAGE_LABELS_EN[lead.stage] ?? lead.stage}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">{h.program || "—"}</td>
                    <td className="px-4 py-3">{lead?.mobile ?? "—"}</td>
                    <td className="px-4 py-3">{h.from_officer || "—"}</td>
                    <td className="px-4 py-3">{reason ?? "—"}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{fmtDate(h.handed_at)}</td>
                    <td className="px-4 py-3">
                      <Badge tone={h.status === "to_call" ? "blue" : "green"}>
                        {h.status === "to_call" ? "To Call" : "Done"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Link href={`/leads/${h.lead_id}`} className="text-blue-600 font-semibold hover:underline">
                        View
                      </Link>
                      <span className="mx-2 text-slate-300">|</span>
                      <Link
                        href={`/leads/${h.lead_id}`}
                        className="inline-block rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white"
                      >
                        Call
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="text-slate-500">
          Showing {from} to {to} of {total} entries
        </p>
        <div className="flex items-center gap-2">
          <span className="text-slate-500">Show</span>
          {[10, 25, 50, 100].map((n) => (
            <Link
              key={n}
              href={pageHref("/handovers", filterParams, { page: "1", per_page: String(n) })}
              className={`rounded-lg px-2 py-1 font-semibold ${perPage === n ? "bg-blue-600 text-white" : "bg-white border border-slate-300"}`}
            >
              {n}
            </Link>
          ))}
          <span className="text-slate-500">entries</span>
        </div>
        <div className="flex items-center gap-1">
          <Link
            href={pageHref("/handovers", filterParams, { page: String(Math.max(1, safePage - 1)), per_page: String(perPage) })}
            aria-disabled={safePage <= 1}
            className={`rounded-lg border px-3 py-1.5 font-semibold ${safePage <= 1 ? "pointer-events-none opacity-40 bg-white border-slate-300" : "bg-white border-slate-300"}`}
          >
            Previous
          </Link>
          <span className="px-2 text-slate-500">
            Page {safePage} of {totalPages}
          </span>
          <Link
            href={pageHref("/handovers", filterParams, { page: String(Math.min(totalPages, safePage + 1)), per_page: String(perPage) })}
            aria-disabled={safePage >= totalPages}
            className={`rounded-lg border px-3 py-1.5 font-semibold ${safePage >= totalPages ? "pointer-events-none opacity-40 bg-white border-slate-300" : "bg-white border-slate-300"}`}
          >
            Next
          </Link>
        </div>
      </div>

      {readOnly && (
        <p className="text-xs text-slate-500">You are viewing in read-only mode.</p>
      )}
    </div>
  );
}
