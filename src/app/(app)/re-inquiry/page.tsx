import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canSeeAllLeads } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState } from "@/components/ui";
import type { Lead } from "@/lib/types";
import { PROGRAMS } from "@/lib/constants";
import { programShortCode } from "@/lib/programs";

export const dynamic = "force-dynamic";

/* Local English helpers. The shared format/constants helpers use
   Bengali digits and labels, so this page formats everything in
   English: dates DD-MM-YYYY, times 12-hour. */

const STAGE_LABELS_EN: Record<string, string> = {
  new_lead: "New Lead",
  in_contact: "Stay In Contact",
  hot_call: "Hot Call",
  visit_scheduled: "Schedule Visit",
  visited: "Visited",
  admitted: "Admission Confirmed",
  rejected_lost: "Lost",
};

const STAGE_OPTIONS = [
  { value: "new_lead", label: "New Lead" },
  { value: "in_contact", label: "Stay In Contact" },
  { value: "hot_call", label: "Hot Call" },
  { value: "visit_scheduled", label: "Schedule Visit" },
  { value: "visited", label: "Visited" },
  { value: "admitted", label: "Admission Confirmed" },
  { value: "rejected_lost", label: "Lost" },
];

const SOURCE_LABELS_EN: Record<string, string> = {
  web: "Website",
  facebook: "Facebook",
  referral: "Referral",
  walk_in: "Walk-in",
  phone: "Phone Call",
};

const CAMPUS_LABELS_EN: Record<string, string> = {
  mohakhali: "Mohakhali",
  panthapath: "Panthapath",
  uttara: "Uttara",
};

function fmtDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}-${mm}-${d.getFullYear()}`;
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

/* ------------------------------------------------------------------ */
/* Re-inquiry result derivation. The schema stores only               */
/* re_enquiry_count on the lead — there is no re-inquiry history      */
/* table, no previous owner and no inquired-by field. So:             */
/*  - Already admitted: stage = admitted (derivable).                 */
/*  - No owner in queue: owner_id IS NULL (derivable).                */
/*  - Stayed: has an owner and is still being worked (not admitted,   */
/*    not lost) — the closest derivable meaning of "stayed".          */
/*  - Lost reopened: NOT derivable (needs the prior lost state) → 0.  */
/*  - Got new owner: NOT derivable (needs the previous owner) → 0.    */
/* ------------------------------------------------------------------ */

type ReInquiryResult =
  | "stayed"
  | "lost_reopened"
  | "got_new_owner"
  | "already_admitted"
  | "no_owner";

const RESULT_LABELS: Record<ReInquiryResult, string> = {
  stayed: "Stayed",
  lost_reopened: "Lost reopened",
  got_new_owner: "Got new owner",
  already_admitted: "Already admitted",
  no_owner: "No owner in queue",
};

const RESULT_TONES: Record<ReInquiryResult, "green" | "amber" | "blue" | "purple" | "red"> = {
  stayed: "green",
  lost_reopened: "amber",
  got_new_owner: "blue",
  already_admitted: "purple",
  no_owner: "red",
};

function deriveResult(lead: Lead): ReInquiryResult {
  if (lead.stage === "admitted") return "already_admitted";
  if (!lead.owner_id) return "no_owner";
  return "stayed";
}

function ResultCard({
  label,
  value,
  tone,
  note,
}: {
  label: string;
  value: number;
  tone: "green" | "amber" | "blue" | "purple" | "red";
  note?: string;
}) {
  const tones: Record<string, string> = {
    green: "bg-green-50 text-green-800 border-green-100",
    amber: "bg-amber-50 text-amber-800 border-amber-100",
    blue: "bg-blue-50 text-blue-800 border-blue-100",
    purple: "bg-purple-50 text-purple-800 border-purple-100",
    red: "bg-red-50 text-red-800 border-red-100",
  };
  return (
    <div className={`rounded-2xl border p-4 shadow-sm ${tones[tone]}`}>
      <p className="text-xs font-semibold uppercase tracking-wide opacity-80">{label}</p>
      <p className="text-2xl font-bold leading-tight mt-1">{value}</p>
      {note && <p className="text-xs opacity-75 mt-0.5">{note}</p>}
    </div>
  );
}

export default async function ReInquiryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const source = params.source ?? "";
  const program = params.program ?? "";
  const programme = params.programme ?? "";
  const level = params.level ?? "";
  const stage = params.stage ?? "";
  const campus = params.campus ?? "";
  const result = params.result ?? "";
  const owner = params.owner ?? "";
  const page = Math.max(1, Number(params.page ?? "1") || 1);
  const perPage = [10, 25, 50, 100].includes(Number(params.per_page))
    ? Number(params.per_page)
    : 10;
  const supabase = await createServerSupabase();
  const seeAll = canSeeAllLeads(session);

  const todayStart = `${new Date().toISOString().slice(0, 10)}T00:00:00Z`;

  // Base scope: leads that have re-enquired at least once.
  let base = supabase
    .from("leads")
    .select("id, re_enquiry_count, stage, owner_id, updated_at")
    .gt("re_enquiry_count", 0);
  if (!seeAll) base = base.eq("owner_id", session.authId);
  const { data: baseRows } = await base.limit(2000);
  const baseLeads = (baseRows ?? []) as Pick<Lead, "id" | "re_enquiry_count" | "stage" | "owner_id" | "updated_at">[];
  const totalReInquiries = baseLeads.reduce((sum, l) => sum + (l.re_enquiry_count ?? 0), 0);
  const totalToday = baseLeads.filter((l) => l.updated_at >= todayStart).length;
  const resultCounts: Record<ReInquiryResult, number> = {
    stayed: 0,
    lost_reopened: 0,
    got_new_owner: 0,
    already_admitted: 0,
    no_owner: 0,
  };
  baseLeads.forEach((l) => {
    resultCounts[deriveResult(l as Lead)] += 1;
  });

  // Owner list for the "Owner Now" filter (distinct owners of re-enquiry leads).
  const { data: ownerRows } = await supabase
    .from("leads")
    .select("owner_name")
    .gt("re_enquiry_count", 0)
    .not("owner_id", "is", null)
    .limit(500);
  const ownerNames = [...new Set(((ownerRows ?? []) as { owner_name: string }[]).map((o) => o.owner_name).filter(Boolean))].sort();

  // Paged rows with filters. Result filtering for the two underivable
  // result types ("lost_reopened", "got_new_owner") matches nothing.
  let query = supabase
    .from("leads")
    .select(
      "id, name, mobile, program, program_level, stage, source, campus, owner_id, owner_name, re_enquiry_count, created_at, updated_at",
      { count: "exact" }
    )
    .gt("re_enquiry_count", 0)
    .order("updated_at", { ascending: false });
  if (!seeAll) query = query.eq("owner_id", session.authId);
  if (source) query = query.eq("source", source);
  if (program) query = query.eq("program", program);
  if (programme) query = query.eq("program", programme);
  if (campus) query = query.eq("campus", campus);
  if (stage) query = query.eq("stage", stage);
  if (owner) query = query.eq("owner_name", owner);
  /* program_level is free text (default "Undergrad"); match by prefix. */
  if (level === "undergraduate") query = query.ilike("program_level", "undergrad%");
  if (level === "postgraduate") query = query.ilike("program_level", "postgrad%");
  if (result === "stayed") {
    query = query.not("owner_id", "is", null).neq("stage", "admitted").neq("stage", "rejected_lost");
  } else if (result === "already_admitted") {
    query = query.eq("stage", "admitted");
  } else if (result === "no_owner") {
    query = query.is("owner_id", null);
  } else if (result === "lost_reopened" || result === "got_new_owner") {
    query = query.eq("id", "00000000-0000-0000-0000-000000000000");
  }
  if (q) {
    const digits = q.replace(/\D/g, "");
    if (digits.length >= 4) {
      query = query.ilike("mobile_digits", `%${digits}%`);
    } else {
      query = query.or(`name.ilike.%${q}%,email.ilike.%${q}%`);
    }
  }

  const fromIdx = (page - 1) * perPage;
  const { data: rowsRaw, count } = await query.range(fromIdx, fromIdx + perPage - 1);
  const rows = (rowsRaw ?? []) as Lead[];
  const total = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const safePage = Math.min(page, totalPages);
  const showFrom = total === 0 ? 0 : (safePage - 1) * perPage + 1;
  const showTo = Math.min(total, safePage * perPage);

  const selectCls = "rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm";
  const filterParams: Record<string, string | undefined> = {
    q: params.q,
    source: params.source,
    program: params.program,
    programme: params.programme,
    level: params.level,
    stage: params.stage,
    campus: params.campus,
    result: params.result,
    owner: params.owner,
    per_page: params.per_page,
  };
  const hasFilters = Boolean(q || source || program || programme || level || stage || campus || result || owner);
  const unmappedResult = result === "lost_reopened" || result === "got_new_owner";

  return (
    <div className="space-y-4">
      <PageTitle
        title="Re-inquiry Report"
        subtitle="Leads that enquired again after their first enquiry."
      />

      {/* Reference — DataBrandix, 25 Dec 2026 (second pass). The live
          cards below are computed from this CRM's leads table. */}
      <Card>
        <h2 className="font-bold mb-1">Today, 25-12-2026 — Reference — DataBrandix</h2>
        <p className="text-xs text-slate-500 mb-3">
          1 re-inquiry today in DataBrandix. These are reference figures, not
          live counts from this CRM.
        </p>
        <div className="flex flex-wrap gap-2 text-sm">
          <Badge tone="blue">1 re-inquiry today</Badge>
          <Badge tone="green">1 Stayed with owner</Badge>
          <Badge tone="amber">0 Lost / reopened</Badge>
          <Badge tone="slate">0 Got a new owner</Badge>
          <Badge tone="purple">0 Already admitted</Badge>
          <Badge tone="red">0 No owner / in queue</Badge>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-blue-100 bg-blue-50 p-4 shadow-sm text-blue-800">
          <p className="text-xs font-semibold uppercase tracking-wide opacity-80">Total Re-inquiries Today</p>
          <p className="text-2xl font-bold leading-tight mt-1">{totalToday}</p>
          <p className="text-xs opacity-75 mt-0.5">leads with a re-enquiry updated today</p>
        </div>
        <div className="rounded-2xl border border-blue-100 bg-blue-50 p-4 shadow-sm text-blue-800">
          <p className="text-xs font-semibold uppercase tracking-wide opacity-80">Total Re-inquiries</p>
          <p className="text-2xl font-bold leading-tight mt-1">{totalReInquiries}</p>
          <p className="text-xs opacity-75 mt-0.5">across {baseLeads.length} leads with re_enquiry_count above 0</p>
        </div>
      </div>
      <p className="text-xs text-slate-500">
        “Today” is approximated from the lead’s last-updated time, because the leads
        table stores no re-inquiry date.
      </p>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <ResultCard label="Stayed" value={resultCounts.stayed} tone="green" note="Has an owner, still being worked" />
        <ResultCard label="Lost reopened" value={resultCounts.lost_reopened} tone="amber" note="Not stored — always 0" />
        <ResultCard label="Got new owner" value={resultCounts.got_new_owner} tone="blue" note="Not stored — always 0" />
        <ResultCard label="Already admitted" value={resultCounts.already_admitted} tone="purple" note="Stage is Admission Confirmed" />
        <ResultCard label="No owner in queue" value={resultCounts.no_owner} tone="red" note="No owner assigned" />
      </div>

      <Card>
        <form method="get" className="flex flex-wrap gap-2">
          <input
            name="q"
            defaultValue={q}
            placeholder="Search by name, email or mobile"
            className="flex-1 min-w-44 rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <select name="source" defaultValue={source} className={selectCls}>
            <option value="">All Sources</option>
            <option value="web">Website</option>
            <option value="facebook">Facebook</option>
            <option value="referral">Referral</option>
            <option value="walk_in">Walk-in</option>
            <option value="phone">Phone Call</option>
          </select>
          <select name="program" defaultValue={program} className={selectCls}>
            <option value="">All Programs</option>
            {PROGRAMS.map((p) => (
              <option key={p} value={p}>{programShortCode(p)}</option>
            ))}
          </select>
          <select name="level" defaultValue={level} className={selectCls}>
            <option value="">All Levels</option>
            <option value="undergraduate">Undergraduate</option>
            <option value="postgraduate">Postgraduate</option>
          </select>
          <select name="stage" defaultValue={stage} className={selectCls}>
            <option value="">All Stages</option>
            {STAGE_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
          <select name="campus" defaultValue={campus} className={selectCls}>
            <option value="">All Campuses</option>
            <option value="mohakhali">Mohakhali</option>
            <option value="panthapath">Panthapath</option>
            <option value="uttara">Uttara</option>
          </select>
          <select name="programme" defaultValue={programme} className={selectCls}>
            <option value="">All Programmes</option>
            {PROGRAMS.map((p) => (
              <option key={p} value={p}>{programShortCode(p)}</option>
            ))}
          </select>
          <select name="result" defaultValue={result} className={selectCls}>
            <option value="">All Results</option>
            {(Object.keys(RESULT_LABELS) as ReInquiryResult[]).map((r) => (
              <option key={r} value={r}>{RESULT_LABELS[r]}</option>
            ))}
          </select>
          <select
            name="inquired_by"
            defaultValue=""
            disabled
            title="Inquired By is not stored in the database, so this filter is unavailable."
            className={`${selectCls} disabled:opacity-60`}
          >
            <option value="">Inquired By: All Officers</option>
          </select>
          <select name="owner" defaultValue={owner} className={selectCls}>
            <option value="">Owner Now: All Officers</option>
            {ownerNames.map((o) => (
              <option key={o} value={o}>{o}</option>
            ))}
          </select>
          <button type="submit" className="bg-blue-600 text-white font-bold rounded-xl px-4 py-2 text-sm">
            Search
          </button>
          {hasFilters && (
            <Link href="/re-inquiry" className="text-sm text-blue-600 font-semibold self-center">
              Reset
            </Link>
          )}
        </form>
        <p className="text-xs text-slate-500 mt-2">
          “Inquired By” is disabled: the schema stores no inquired-by field, so Previous
          Owner and Inquired By always show “—” in the table below. “Lost reopened” and
          “Got new owner” cannot be derived either — they need the lead’s previous stage
          and previous owner, which are not stored.
        </p>
      </Card>

      {unmappedResult && (
        <Card>
          <p className="text-sm text-amber-800">
            No records: the result “{RESULT_LABELS[result as ReInquiryResult]}” cannot be
            derived from the database — it needs the lead’s previous stage and previous
            owner, which are not stored.
          </p>
        </Card>
      )}

      {rows.length === 0 ? (
        <Card>
          <EmptyState text="No re-inquiries found for these filters." />
        </Card>
      ) : (
        <Card className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3 font-semibold">Lead</th>
                <th className="px-4 py-3 font-semibold">Phone</th>
                <th className="px-4 py-3 font-semibold">Program</th>
                <th className="px-4 py-3 font-semibold">Source</th>
                <th className="px-4 py-3 font-semibold">Previous Owner</th>
                <th className="px-4 py-3 font-semibold">Current Owner</th>
                <th className="px-4 py-3 font-semibold">Inquired By</th>
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((l) => {
                const res = deriveResult(l);
                return (
                  <tr key={l.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <Link href={`/leads/${l.id}`} className="font-semibold text-blue-600 hover:underline">
                        {l.name}
                      </Link>
                      <p className="text-xs text-slate-500">
                        {STAGE_LABELS_EN[l.stage] ?? l.stage} • {l.re_enquiry_count} re-inquiries
                      </p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{l.mobile}</td>
                    <td className="px-4 py-3">{l.program ? programShortCode(l.program) : "—"}</td>
                    <td className="px-4 py-3">{SOURCE_LABELS_EN[l.source] ?? l.source}</td>
                    <td className="px-4 py-3">—</td>
                    <td className="px-4 py-3">{l.owner_name || "Unassigned"}</td>
                    <td className="px-4 py-3">—</td>
                    <td className="px-4 py-3 whitespace-nowrap">{fmtDate(l.updated_at)}</td>
                    <td className="px-4 py-3">
                      <Badge tone={RESULT_TONES[res]}>{RESULT_LABELS[res]}</Badge>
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
          Showing {showFrom} to {showTo} of {total} entries
        </p>
        <div className="flex items-center gap-2">
          <span className="text-slate-500">Show</span>
          {[10, 25, 50, 100].map((n) => (
            <Link
              key={n}
              href={pageHref("/re-inquiry", filterParams, { page: "1", per_page: String(n) })}
              className={`rounded-lg px-2 py-1 font-semibold ${perPage === n ? "bg-blue-600 text-white" : "bg-white border border-slate-300"}`}
            >
              {n}
            </Link>
          ))}
          <span className="text-slate-500">entries</span>
        </div>
        <div className="flex items-center gap-1">
          <Link
            href={pageHref("/re-inquiry", filterParams, { page: String(Math.max(1, safePage - 1)), per_page: String(perPage) })}
            aria-disabled={safePage <= 1}
            className={`rounded-lg border px-3 py-1.5 font-semibold ${safePage <= 1 ? "pointer-events-none opacity-40 bg-white border-slate-300" : "bg-white border-slate-300"}`}
          >
            Previous
          </Link>
          <span className="px-2 text-slate-500">
            Page {safePage} of {totalPages}
          </span>
          <Link
            href={pageHref("/re-inquiry", filterParams, { page: String(Math.min(totalPages, safePage + 1)), per_page: String(perPage) })}
            aria-disabled={safePage >= totalPages}
            className={`rounded-lg border px-3 py-1.5 font-semibold ${safePage >= totalPages ? "pointer-events-none opacity-40 bg-white border-slate-300" : "bg-white border-slate-300"}`}
          >
            Next
          </Link>
        </div>
      </div>
      <p className="text-xs text-slate-400">
        The Date column shows the lead’s last-updated date as the closest available
        re-inquiry date. Dates are DD-MM-YYYY.
      </p>
    </div>
  );
}
