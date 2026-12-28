import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canSeeAllLeads } from "@/lib/auth";
import { markHandoverDone, handBackHandover } from "./actions";
import { HAND_BACK_REASONS } from "@/lib/constants";
import { PageTitle, Card, Badge, EmptyState } from "@/components/ui";
import { dhakaDateOf, dhakaToday } from "../walk-in/helpers";
import type { Handover, Lead } from "@/lib/types";
import { programShortCode } from "@/lib/programs";

export const dynamic = "force-dynamic";

/* ------------------------------------------------------------------ */
/* Local English helpers. The shared format/constants helpers use      */
/* Bengali digits and labels, so this page formats everything in       */
/* English: dates DD-MM-YYYY, times 12-hour.                          */
/*                                                                     */
/* Tabs (DataBrandix counselor deep dive 2026-12-26, §3.4):            */
/*   Today   — "back to you": leads that came back to the counselor    */
/*             (visit No Show / came but not admitted), with a         */
/*             follow-up due, the original handover note and the "Why  */
/*             it came back" reason — plus handovers made today.       */
/*   History — every handover, with Admitted / Returned outcomes.      */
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

function fmtDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  let h = d.getHours();
  const ampm = h < 12 ? "am" : "pm";
  h = h % 12 === 0 ? 12 : h % 12;
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${fmtDate(value)}, ${h}:${mm} ${ampm}`;
}

/* Spec status labels mapped to what the database can actually store.
   The handovers table allows status 'to_call' | 'done' today, plus
   'handed_back' after the proposal migration
   supabase/migrations/20261226-handed-back-parity.sql. "In Progress" has
   no DB value, so filtering by it returns no rows and a note is shown. */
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
   Used only when the handover row itself has no stored reason — the
   reason column exists only after the proposal migration
   supabase/migrations/20261226-handovers-parity.sql is applied. */
function deriveReasonFromNote(body: string | null | undefined): string | null {
  if (!body) return null;
  const b = body.toLowerCase();
  if (/unreachable|not reachable|could not reach|no answer|not answering/.test(b)) return "Unreachable";
  if (/resigned/.test(b)) return "Resigned";
  if (/left (the )?job|quit( the)? job|left job/.test(b)) return "Left Job";
  if (/no response|not responding|did not respond|no reply|not replied/.test(b)) return "No Response";
  return null;
}

/* "Why it came back" parsed from the hand-back system note on the lead's
   timeline ("Handed back to <name>: <reason>. ..."). Used only when the
   handover row itself has no returned_reason — that column exists only
   after the proposal migration supabase/migrations/
   20261226-handed-back-parity.sql is applied. */
function deriveReturnedReasonFromNote(body: string | null | undefined): string | null {
  if (!body) return null;
  const m = body.match(/^Handed back to [^:]+: (.+?)\./);
  return m ? m[1].trim() : null;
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
  const tab = params.tab === "history" ? "history" : "today";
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
  const myName = session.profile?.full_name ?? "";
  // Admin-only member filter: ?owner=<authId> shows one member's
  // handovers (the TL Desk drills down here with it). Ignored for
  // officers / counselors, who always see their own handovers.
  const ownerParam = seeAll ? (params.owner ?? "") : "";

  // Non-admins see handovers addressed TO them plus handovers they sent
  // (from_officer = their name) — a handed-back lead's row is addressed
  // to the officer, so the "back to you" list needs the second set.
  // from_officer is a name column that exists today; from_officer_id
  // only exists after the proposal migration, so it is not filtered on.
  let handoversRaw: Handover[] = [];
  if (seeAll) {
    const { data } = await supabase
      .from("handovers")
      .select("*")
      .order("handed_at", { ascending: false })
      .limit(500);
    handoversRaw = (data ?? []) as Handover[];
  } else {
    const [{ data: toMe }, { data: fromMe }] = await Promise.all([
      supabase
        .from("handovers")
        .select("*")
        .eq("to_officer_id", session.authId)
        .order("handed_at", { ascending: false })
        .limit(500),
      supabase
        .from("handovers")
        .select("*")
        .eq("from_officer", myName)
        .order("handed_at", { ascending: false })
        .limit(500),
    ]);
    const byId = new Map<string, Handover>();
    for (const h of [...((toMe ?? []) as Handover[]), ...((fromMe ?? []) as Handover[])]) {
      byId.set(h.id, h);
    }
    handoversRaw = [...byId.values()].sort((a, b) =>
      String(b.handed_at).localeCompare(String(a.handed_at))
    );
  }
  let handovers = handoversRaw;

  // Member view: handovers addressed TO the member, plus handovers they
  // sent (from_officer_id, falling back to the from_officer name — the
  // id column exists only after the proposal migration).
  let ownerName = "";
  if (ownerParam) {
    const { data: ownerRow } = await supabase
      .from("profiles_public")
      .select("full_name")
      .eq("id", ownerParam)
      .limit(1);
    ownerName = ownerRow?.[0]?.full_name ?? "";
    handovers = handovers.filter(
      (h) =>
        h.to_officer_id === ownerParam ||
        h.from_officer_id === ownerParam ||
        (ownerName !== "" && (h.from_officer || "") === ownerName)
    );
  }

  // Linked leads: phone, email, source, stage and next follow-up for each handover.
  const leadIds = [...new Set(handovers.map((h) => h.lead_id))];
  const leadMap = new Map<string, Lead>();
  if (leadIds.length > 0) {
    const { data: leadsRaw } = await supabase
      .from("leads")
      .select("id, name, mobile, email, program, source, stage, owner_id, owner_name, next_followup_at")
      .in("id", leadIds);
    ((leadsRaw ?? []) as Lead[]).forEach((l) => leadMap.set(l.id, l));
  }

  // Latest note per lead, used only to derive a handover reason — and the
  // hand-back system note, used to derive the "Why it came back" reason
  // until the returned_reason column exists.
  const reasonMap = new Map<string, string>();
  const returnedReasonMap = new Map<string, string>();
  if (leadIds.length > 0) {
    const { data: notesRaw } = await supabase
      .from("lead_notes")
      .select("lead_id, body, created_at")
      .in("lead_id", leadIds)
      .order("created_at", { ascending: false })
      .limit(1000);
    const seenReason = new Set<string>();
    const seenReturned = new Set<string>();
    for (const n of (notesRaw ?? []) as { lead_id: string; body: string }[]) {
      if (!seenReason.has(n.lead_id)) {
        seenReason.add(n.lead_id);
        const reason = deriveReasonFromNote(n.body);
        if (reason) reasonMap.set(n.lead_id, reason);
      }
      if (!seenReturned.has(n.lead_id)) {
        const returned = deriveReturnedReasonFromNote(n.body);
        if (returned) {
          seenReturned.add(n.lead_id);
          returnedReasonMap.set(n.lead_id, returned);
        }
      }
    }
  }

  // A handover counts as Returned when its status is 'handed_back'
  // (after the proposal migration) OR a return reason is recorded —
  // on the row, or in the hand-back timeline note.
  const isReturned = (h: Handover): boolean =>
    h.status === "handed_back" ||
    !!h.returned_reason?.trim() ||
    returnedReasonMap.has(h.lead_id);
  const returnedReason = (h: Handover): string | null =>
    h.returned_reason?.trim() ? h.returned_reason : (returnedReasonMap.get(h.lead_id) ?? null);

  // Summary cards. Only "to_call" / "done" exist in the DB; the rest
  // are derived from the linked lead where possible.
  const toCall = handovers.filter((h) => h.status === "to_call");
  const waiting = toCall.filter((h) => {
    const lead = leadMap.get(h.lead_id);
    return !lead || (lead.stage !== "admitted" && lead.stage !== "rejected_lost");
  });
  const admitted = handovers.filter((h) => leadMap.get(h.lead_id)?.stage === "admitted");
  const unassigned = handovers.filter((h) => !h.to_officer_id);
  // "Handed Back" is stored only after the proposal migration
  // (20261226-handed-back-parity.sql) adds it to the status check; until
  // then it is derived from the stored return reason / timeline note.
  const handedBack = handovers.filter(isReturned);

  // Today tab: "back to you" — returned leads whose counselor is the
  // viewer (admins see every returned lead). Clear this list every day.
  const backToYou = handedBack.filter((h) =>
    seeAll
      ? true
      : h.from_officer_id === session.authId || (h.from_officer || "") === myName
  );
  const today = dhakaToday();
  const handedToday = handovers.filter((h) => dhakaDateOf(h.handed_at) === today);

  const unmappedStatus = status === "in_progress";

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
  else if (status === "handed_back") filtered = filtered.filter(isReturned);
  else if (status === "in_progress") filtered = [];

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
    owner: ownerParam || undefined,
  };
  const tabHref = (t: "today" | "history") =>
    ownerParam ? `/handovers?tab=${t}&owner=${ownerParam}` : `/handovers?tab=${t}`;

  return (
    <div className="space-y-4">
      <PageTitle
        title="Handovers"
        subtitle={
          ownerParam
            ? `Handovers for ${ownerName || "the selected member"} — ${handovers.length} in total`
            : seeAll
              ? `${handovers.length} handovers in total`
              : "Handovers assigned to you"
        }
      />

      <div className="rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
        Handovers are leads reassigned to you by a team leader. Call each lead, log the
        outcome, and set a follow-up — the lead stays in your desk until you hand it back
        or mark it lost.
      </div>

      {/* Tabs: Today / History (DataBrandix §3.4) */}
      <div className="flex gap-6 border-b border-slate-200">
        <Link
          href={tabHref("today")}
          className={
            tab === "today"
              ? "pb-2 text-sm font-semibold text-blue-600 border-b-2 border-blue-600 -mb-px"
              : "pb-2 text-sm font-semibold text-slate-500 hover:text-slate-700"
          }
        >
          Today
          {backToYou.length > 0 && (
            <span className="ml-1.5 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">
              {backToYou.length} back to you
            </span>
          )}
        </Link>
        <Link
          href={tabHref("history")}
          className={
            tab === "history"
              ? "pb-2 text-sm font-semibold text-blue-600 border-b-2 border-blue-600 -mb-px"
              : "pb-2 text-sm font-semibold text-slate-500 hover:text-slate-700"
          }
        >
          History
        </Link>
      </div>

      {tab === "today" ? (
        <>
          {/* Back to you — returned leads. Clear this list every day. */}
          <Card>
            <h2 className="font-bold">
              {backToYou.length} back to you
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              Clear this list every day. If the student does not come, the lead goes
              back to the counselor — call them again on the follow-up date shown.
            </p>
            {backToYou.length === 0 ? (
              <EmptyState text="No leads came back to you today." />
            ) : (
              <div className="overflow-x-auto mt-3">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-slate-500 border-b">
                      <th className="py-2 pr-2 font-semibold">Student</th>
                      <th className="py-2 pr-2 font-semibold">To (officer)</th>
                      <th className="py-2 pr-2 font-semibold">Visit time</th>
                      <th className="py-2 pr-2 font-semibold">Follow-up due</th>
                      <th className="py-2 pr-2 font-semibold">Status</th>
                      <th className="py-2 pr-2 font-semibold">Note</th>
                      <th className="py-2 font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {backToYou.slice(0, 50).map((h) => {
                      const lead = leadMap.get(h.lead_id);
                      const why = returnedReason(h);
                      return (
                        <tr key={h.id} className="border-b last:border-0">
                          <td className="py-2.5 pr-2 font-semibold">
                            <Link href={`/leads/${h.lead_id}`} className="text-blue-600 hover:underline">
                              {h.lead_name}
                            </Link>
                            <span className="block text-xs font-normal text-slate-500">
                              {lead ? (STAGE_LABELS_EN[lead.stage] ?? lead.stage) : ""}
                            </span>
                          </td>
                          <td className="py-2.5 pr-2">{h.to_officer_name || "—"}</td>
                          <td className="py-2.5 pr-2 whitespace-nowrap">{fmtDateTime(h.handed_at)}</td>
                          <td className="py-2.5 pr-2 whitespace-nowrap">
                            {lead?.next_followup_at ? fmtDateTime(lead.next_followup_at) : "—"}
                          </td>
                          <td className="py-2.5 pr-2">
                            <Badge tone="amber">Returned</Badge>
                            {why && (
                              <span className="block text-xs text-slate-500 mt-0.5">
                                Why it came back: {why}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 pr-2 max-w-56">
                            <span className="block text-xs text-slate-600 break-words">
                              {h.note?.trim() ? h.note : "—"}
                            </span>
                          </td>
                          <td className="py-2.5 whitespace-nowrap">
                            <Link
                              href={`/leads/${h.lead_id}`}
                              className="inline-block rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white"
                            >
                              Log Contact
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {backToYou.length > 50 && (
              <p className="text-xs text-slate-500 mt-2">
                Showing 50 of {backToYou.length} returned leads — see History for the rest.
              </p>
            )}
          </Card>

          {/* Handed over today */}
          <Card>
            <h2 className="font-bold">Handed over today</h2>
            {handedToday.length === 0 ? (
              <EmptyState text="No handovers made today." />
            ) : (
              <ul className="divide-y mt-2">
                {handedToday.slice(0, 25).map((h) => (
                  <li key={h.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="min-w-0">
                      <Link href={`/leads/${h.lead_id}`} className="font-semibold text-blue-600 hover:underline">
                        {h.lead_name}
                      </Link>
                      <span className="text-slate-500">
                        {" "}→ {h.to_officer_name || "—"} · {fmtDateTime(h.handed_at)}
                      </span>
                    </span>
                    <Badge tone={isReturned(h) ? "amber" : h.status === "to_call" ? "blue" : "green"}>
                      {isReturned(h) ? "Returned" : h.status === "to_call" ? "To Call" : "Done"}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <StatBox label="To Call" value={toCall.length} tone="blue" />
            <StatBox label="Waiting" value={waiting.length} tone="amber" />
            <StatBox label="Admitted" value={admitted.length} tone="green" />
            <StatBox label="Handed Back" value={handedBack.length} tone="slate" />
            <StatBox label="Unassigned" value={unassigned.length} tone="red" />
          </div>
          <p className="text-xs text-slate-500">
            Note: the handovers table stores To Call, Done and (after the proposal migration
            20261226-handed-back-parity.sql) Handed Back. Admitted and Unassigned are derived
            from the linked lead; the Reason column shows the stored reason when the
            migration is applied, otherwise a reason guessed from the latest note. Returned
            handovers are derived from the stored return reason or the hand-back note on the
            lead&apos;s timeline until that migration is applied.
          </p>

          <Card>
            <form method="get" className="flex flex-wrap gap-2">
              <input type="hidden" name="tab" value="history" />
              {ownerParam && <input type="hidden" name="owner" value={ownerParam} />}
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
                <Link
                  href={
                    ownerParam
                      ? `/handovers?tab=history&owner=${ownerParam}`
                      : "/handovers?tab=history"
                  }
                  className="text-sm text-blue-600 font-semibold self-center"
                >
                  Reset
                </Link>
              )}
            </form>
            <p className="text-xs text-slate-500 mt-2">
              The Reason filter is disabled: the handovers table has no reason column until
              the proposal migration 20261226-handovers-parity.sql is applied, so reasons
              cannot be filtered reliably yet. The Reason column below shows the stored
              reason when available, otherwise a reason guessed from the latest note.
            </p>
          </Card>

          {unmappedStatus && (
            <Card>
              <p className="text-sm text-amber-800">
                No records: the status “{STATUS_OPTIONS.find((o) => o.value === status)?.label}”
                has no matching value in the database. Handovers store To Call, Done and
                (after the proposal migration) Handed Back.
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
                    // Stored reason first (after the proposal migration),
                    // otherwise the best-effort guess from the latest note.
                    const reason = h.reason?.trim() ? h.reason : reasonMap.get(h.lead_id);
                    const why = returnedReason(h);
                    const returned = isReturned(h);
                    const canMarkDone =
                      h.status === "to_call" && (seeAll || h.to_officer_id === session.authId);
                    const canHandBack =
                      !readOnly &&
                      h.status === "to_call" &&
                      (seeAll || h.to_officer_id === session.authId);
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
                        <td className="px-4 py-3">{h.program ? programShortCode(h.program) : "—"}</td>
                        <td className="px-4 py-3">{lead?.mobile ?? "—"}</td>
                        <td className="px-4 py-3">{h.from_officer || "—"}</td>
                        <td className="px-4 py-3">
                          {reason ?? "—"}
                          {why && (
                            <span className="block text-xs text-amber-700 mt-0.5">
                              Came back: {why}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">{fmtDate(h.handed_at)}</td>
                        <td className="px-4 py-3">
                          <Badge tone={returned ? "amber" : h.status === "to_call" ? "blue" : "green"}>
                            {returned ? "Returned" : h.status === "to_call" ? "To Call" : "Done"}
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
                          {canMarkDone && (
                            <form action={markHandoverDone} className="inline-block ml-2">
                              <input type="hidden" name="id" value={h.id} />
                              <button
                                type="submit"
                                className="inline-block rounded-lg bg-green-600 px-3 py-1.5 text-xs font-bold text-white"
                              >
                                Mark done
                              </button>
                            </form>
                          )}
                          {canHandBack && (
                            <form action={handBackHandover} className="inline-flex items-center gap-1 ml-2">
                              <input type="hidden" name="handover_id" value={h.id} />
                              <select
                                name="reason"
                                required
                                defaultValue=""
                                aria-label="Why the lead came back"
                                title="Why it came back — required"
                                className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs bg-white"
                              >
                                <option value="" disabled>Why it came back…</option>
                                {HAND_BACK_REASONS.map((r) => (
                                  <option key={r} value={r}>{r}</option>
                                ))}
                              </select>
                              <button
                                type="submit"
                                className="inline-block rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white"
                              >
                                Hand back
                              </button>
                            </form>
                          )}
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
                  href={pageHref("/handovers", { ...filterParams, tab: "history" }, { page: "1", per_page: String(n) })}
                  className={`rounded-lg px-2 py-1 font-semibold ${perPage === n ? "bg-blue-600 text-white" : "bg-white border border-slate-300"}`}
                >
                  {n}
                </Link>
              ))}
              <span className="text-slate-500">entries</span>
            </div>
            <div className="flex items-center gap-1">
              <Link
                href={pageHref("/handovers", { ...filterParams, tab: "history" }, { page: String(Math.max(1, safePage - 1)), per_page: String(perPage) })}
                aria-disabled={safePage <= 1}
                className={`rounded-lg border px-3 py-1.5 font-semibold ${safePage <= 1 ? "pointer-events-none opacity-40 bg-white border-slate-300" : "bg-white border-slate-300"}`}
              >
                Previous
              </Link>
              <span className="px-2 text-slate-500">
                Page {safePage} of {totalPages}
              </span>
              <Link
                href={pageHref("/handovers", { ...filterParams, tab: "history" }, { page: String(Math.min(totalPages, safePage + 1)), per_page: String(perPage) })}
                aria-disabled={safePage >= totalPages}
                className={`rounded-lg border px-3 py-1.5 font-semibold ${safePage >= totalPages ? "pointer-events-none opacity-40 bg-white border-slate-300" : "bg-white border-slate-300"}`}
              >
                Next
              </Link>
            </div>
          </div>
        </>
      )}

      {readOnly && (
        <p className="text-xs text-slate-500">You are viewing in read-only mode.</p>
      )}
    </div>
  );
}
