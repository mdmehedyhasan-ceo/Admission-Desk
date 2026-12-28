import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canSeeAllLeads, canWrite } from "@/lib/auth";
import { PageHeader, Card, EmptyState, Pill } from "@/components/ui";
import {
  isContactLogRow,
  formatDateTimeNoComma,
} from "@/components/leads/log-contact-format";
import { BadContactsFilterBar } from "@/components/leads/BadContactsFilterBar";
import { BadContactsRowActions } from "@/components/leads/BadContactsRowActions";
import { programShortCode } from "@/lib/programs";

export const dynamic = "force-dynamic";

const PER_PAGE = 25;
/** Contact-log rows are fetched in bulk (same pattern as the leads page's
    min-attempts lookup). If the CRM ever grows past this, the rule needs a
    DB-side query instead of the in-memory pass below. */
const NOTES_FETCH_LIMIT = 20000;

/**
 * BAD CONTACTS RULE — a lead belongs here when its LATEST call-type
 * lead_notes row (kind = 'call', or a contact-log row per
 * isContactLogRow — e.g. a WhatsApp call logged as kind = 'note' with a
 * "[Channel] ..." body) has an outcome of Wrong Number, Switched off or
 * Unreachable (matched case-insensitively). A lead whose latest call
 * outcome is good (e.g. 'Connected (talked)') is NOT in the list, even
 * if an earlier call was bad.
 *
 * NOTE: this is a DIFFERENT definition from the distribution page's
 * "Bad Contacts" stat, which counts lost_reason = 'Bad contact' and not
 * Lost stage. The two numbers will not match.
 */
const BAD_OUTCOME_LABELS: Record<string, string> = {
  "wrong number": "Wrong Number",
  "switched off": "Switched Off",
  unreachable: "Unreachable",
};

/** Canonical bad-outcome label for a stored outcome string, or null. */
function badOutcomeOf(outcome: string | null | undefined): string | null {
  if (!outcome) return null;
  return BAD_OUTCOME_LABELS[outcome.trim().toLowerCase()] ?? null;
}

const OUTCOME_FILTERS = [
  { value: "all", label: "All" },
  { value: "switched_off", label: "Switched Off" },
  { value: "wrong_number", label: "Wrong Number" },
  { value: "unreachable", label: "Unreachable" },
] as const;

interface LeadLite {
  id: string;
  name: string;
  mobile: string;
  mobile_digits: string;
  program: string;
  owner_id: string | null;
  owner_name: string;
  lost_reason: string | null;
}

interface CallNote {
  id: string;
  lead_id: string;
  author_name: string;
  kind: string;
  body: string;
  outcome: string;
  created_at: string;
}

interface BadRow {
  lead: LeadLite;
  outcomeLabel: string;
  outcomeKey: string;
  whoCalled: string;
  when: string;
  whenMs: number;
  attempts: number;
  enteredBy: string;
  canAct: boolean;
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

export default async function BadContactsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const supabase = await createServerSupabase();
  const seeAll = canSeeAllLeads(session);
  const writable = canWrite(session);

  const duration = params.duration === "7" || params.duration === "30" ? params.duration : "all";
  const startDate = (params.start_date ?? "").trim();
  const endDate = (params.end_date ?? "").trim();
  const outcomeFilter =
    params.outcome === "switched_off" ||
    params.outcome === "wrong_number" ||
    params.outcome === "unreachable"
      ? params.outcome
      : "all";
  const q = (params.q ?? "").trim();
  const page = Math.max(1, parseInt(params.page || "1", 10) || 1);

  // Visible leads. RLS already restricts officers to their own +
  // unassigned leads; the explicit owner filter below enforces this
  // page's rule — officers see only their own bad-contact leads.
  // Demo seed leads are excluded from the worklist.
  let leadsQuery = supabase
    .from("leads")
    .select("id, name, mobile, mobile_digits, program, owner_id, owner_name, lost_reason")
    .eq("is_demo", false);
  if (!seeAll) leadsQuery = leadsQuery.eq("owner_id", session.authId);
  const { data: leadsData } = await leadsQuery;
  const leads = (leadsData ?? []) as LeadLite[];
  const leadById = new Map(leads.map((l) => [l.id, l]));

  // All contact-log rows: kind = 'call', plus kind = 'note' rows whose
  // body starts with "[Channel]" (e.g. WhatsApp calls). Outcome lives in
  // the lead_notes.outcome column.
  const [{ data: callNotes }, { data: noteLogs }] = await Promise.all([
    supabase
      .from("lead_notes")
      .select("id, lead_id, author_name, kind, body, outcome, created_at")
      .eq("kind", "call")
      .order("created_at", { ascending: false })
      .limit(NOTES_FETCH_LIMIT),
    supabase
      .from("lead_notes")
      .select("id, lead_id, author_name, kind, body, outcome, created_at")
      .eq("kind", "note")
      .ilike("body", "[%")
      .order("created_at", { ascending: false })
      .limit(NOTES_FETCH_LIMIT),
  ]);
  const allNotes = [...((callNotes ?? []) as CallNote[]), ...((noteLogs ?? []) as CallNote[])];

  // Group contact-log rows per visible lead; latest first.
  const notesByLead = new Map<string, CallNote[]>();
  for (const n of allNotes) {
    if (!leadById.has(n.lead_id)) continue;
    if (!isContactLogRow(n.kind, n.body)) continue;
    const list = notesByLead.get(n.lead_id) ?? [];
    list.push(n);
    notesByLead.set(n.lead_id, list);
  }
  for (const list of notesByLead.values()) {
    list.sort((a, b) => {
      const d = new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      return d !== 0 ? d : b.id.localeCompare(a.id);
    });
  }

  const now = Date.now();
  const durationCutoff =
    duration === "7"
      ? now - 7 * 86400000
      : duration === "30"
        ? now - 30 * 86400000
        : null;
  const startMs = startDate ? new Date(`${startDate}T00:00:00`).getTime() : null;
  const endMs = endDate ? new Date(`${endDate}T23:59:59.999`).getTime() : null;
  const qLower = q.toLowerCase();
  const qDigits = q.replace(/\D/g, "");

  const badRows: BadRow[] = [];
  for (const lead of leads) {
    const notes = notesByLead.get(lead.id);
    if (!notes || notes.length === 0) continue;
    const latest = notes[0];
    const outcomeLabel = badOutcomeOf(latest.outcome);
    if (!outcomeLabel) continue; // Latest call outcome is not a bad one.
    const outcomeKey = latest.outcome.trim().toLowerCase().replace(/\s+/g, "_");
    const whenMs = new Date(latest.created_at).getTime();

    // Filters — all applied to the LATEST bad outcome's date / outcome.
    if (outcomeFilter !== "all" && outcomeKey !== outcomeFilter) continue;
    if (durationCutoff !== null && whenMs < durationCutoff) continue;
    if (startMs !== null && !Number.isNaN(startMs) && whenMs < startMs) continue;
    if (endMs !== null && !Number.isNaN(endMs) && whenMs > endMs) continue;
    if (q) {
      const haystack = `${lead.name} ${lead.mobile} ${lead.mobile_digits} ${lead.program}`.toLowerCase();
      if (!haystack.includes(qLower) && !(qDigits.length >= 3 && lead.mobile_digits.includes(qDigits))) continue;
    }

    badRows.push({
      lead,
      outcomeLabel,
      outcomeKey,
      whoCalled: latest.author_name || "—",
      when: latest.created_at,
      whenMs,
      attempts: notes.length,
      enteredBy: "—", // Filled in below for the page's rows only.
      canAct:
        writable &&
        (seeAll || (lead.owner_id !== null && lead.owner_id === session.authId)),
    });
  }

  // Newest bad outcome first.
  badRows.sort((a, b) => b.whenMs - a.whenMs);

  const total = badRows.length;
  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const from = (safePage - 1) * PER_PAGE;
  const pageRows = badRows.slice(from, from + PER_PAGE);

  // "Entered By": author of the lead's earliest note (any kind — the
  // system note written when the lead was created is the creator).
  if (pageRows.length > 0) {
    const pageIds = pageRows.map((r) => r.lead.id);
    const { data: earliestNotes } = await supabase
      .from("lead_notes")
      .select("lead_id, author_name, created_at")
      .in("lead_id", pageIds)
      .order("created_at", { ascending: true })
      .limit(500);
    const firstByLead = new Map<string, string>();
    for (const n of earliestNotes ?? []) {
      if (!firstByLead.has(n.lead_id) && n.author_name) {
        firstByLead.set(n.lead_id, n.author_name);
      }
    }
    for (const r of pageRows) {
      r.enteredBy = firstByLead.get(r.lead.id) ?? "—";
    }
  }

  const baseParams: Record<string, string | undefined> = {
    duration: duration === "all" ? undefined : duration,
    start_date: params.start_date,
    end_date: params.end_date,
    outcome: outcomeFilter === "all" ? undefined : outcomeFilter,
    q: params.q,
  };
  const showingFrom = total === 0 ? 0 : from + 1;
  const showingTo = Math.min(total, from + PER_PAGE);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Bad Contacts Worklist"
        breadcrumb="Admission Lead Contact • Bad Contacts Worklist"
      />

      <Card>
        <BadContactsFilterBar
          values={{
            duration,
            startDate,
            endDate,
            outcome: outcomeFilter,
            q,
          }}
        />
      </Card>

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900">
            <span aria-hidden="true" className="mr-1.5">⚠️</span>
            Bad Contacts Worklist{" "}
            <span className="ml-1 inline-block rounded-md bg-amber-500 px-2 py-0.5 text-xs font-bold text-white align-middle">
              {total}
            </span>
          </h2>
          <div className="flex items-center gap-2">
            <Link
              href="/lost"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              ☰ Lost List
            </Link>
            <Link
              href="/leads"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              ☰ All Leads
            </Link>
          </div>
        </div>
        <p className="text-sm text-slate-500 mt-2">
          Leads whose latest call outcome was wrong number, switched off, or
          unreachable — find another way to reach them, then hand back to the
          owner.
        </p>
        <p className="mt-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
          “Unreachable”, “Wrong number” and “Switched off” are all loggable
          outcomes in Log Contact — a lead leaves this list as soon as a newer
          call is logged with a different outcome.
        </p>

        {pageRows.length === 0 ? (
          <div className="mt-4">
            <EmptyState text="No bad contacts found. Try clearing the filters — a lead leaves this list as soon as a newer call is logged with a different outcome." />
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[1000px] text-left text-[13px]">
              <thead>
                <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-3 font-semibold">Lead Name</th>
                  <th className="px-3 py-3 font-semibold">Program</th>
                  <th className="px-3 py-3 font-semibold">Outcome</th>
                  <th className="px-3 py-3 font-semibold">Who Called</th>
                  <th className="px-3 py-3 font-semibold">When</th>
                  <th className="px-3 py-3 font-semibold">Attempts</th>
                  <th className="px-3 py-3 font-semibold">Entered By</th>
                  <th className="px-3 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((r) => (
                  <tr key={r.lead.id} className="border-t border-slate-100 hover:bg-slate-50">
                    <td className="px-3 py-3">
                      <Link
                        href={`/leads/${r.lead.id}`}
                        className="font-semibold text-slate-900 hover:text-blue-600 hover:underline"
                      >
                        {r.lead.name}
                      </Link>
                      <div className="text-xs text-slate-500">{r.lead.mobile || "—"}</div>
                    </td>
                    <td className="px-3 py-3">{r.lead.program ? programShortCode(r.lead.program) : "—"}</td>
                    <td className="px-3 py-3">
                      <Pill tone="amber">⚠ {r.outcomeLabel}</Pill>
                    </td>
                    <td className="px-3 py-3">{r.whoCalled}</td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {formatDateTimeNoComma(r.when)}
                    </td>
                    <td className="px-3 py-3">{r.attempts}</td>
                    <td className="px-3 py-3">{r.enteredBy}</td>
                    <td className="px-3 py-3">
                      <BadContactsRowActions
                        leadId={r.lead.id}
                        leadName={r.lead.name}
                        currentMobile={r.lead.mobile}
                        canAct={r.canAct}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <p className="text-slate-600">
          Showing {showingFrom} to {showingTo} of {total} entries
        </p>
        <div className="flex items-center gap-2">
          {safePage > 1 ? (
            <Link
              href={pageHref("/bad-contacts", baseParams, { page: String(safePage - 1) })}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
            >
              Previous
            </Link>
          ) : (
            <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-semibold text-slate-400">
              Previous
            </span>
          )}
          <span className="text-slate-600">
            Page {safePage} of {totalPages}
          </span>
          {safePage < totalPages ? (
            <Link
              href={pageHref("/bad-contacts", baseParams, { page: String(safePage + 1) })}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
            >
              Next
            </Link>
          ) : (
            <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-semibold text-slate-400">
              Next
            </span>
          )}
        </div>
      </div>

      <p className="text-xs text-slate-500">
        A lead stays in this worklist until a newer call is logged with a
        different outcome. Fix Number only corrects the number — it does not
        change the latest call outcome — and Can&apos;t Fix only records the
        handover (and sets the lost reason to “Bad contact” when none is set);
        neither action removes the lead from this list by itself. The count
        above is computed live from the latest call outcome on every load.
      </p>
    </div>
  );
}
