import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canSeeAllLeads } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState } from "@/components/ui";
import type { Lead } from "@/lib/types";
import { PROGRAMS, LOST_REASONS } from "@/lib/constants";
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

export default async function LostPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const source = params.source ?? "";
  const program = params.program ?? "";
  const campus = params.campus ?? "";
  const stage = params.stage ?? "";
  const status = params.status ?? "";
  const reason = params.reason ?? "";
  const from = params.from ?? "";
  const to = params.to ?? "";
  const page = Math.max(1, Number(params.page ?? "1") || 1);
  const perPage = [10, 25, 50, 100].includes(Number(params.per_page))
    ? Number(params.per_page)
    : 10;
  const supabase = await createServerSupabase();
  const seeAll = canSeeAllLeads(session);

  let query = supabase
    .from("leads")
    .select(
      "id, name, mobile, email, program, stage, source, campus, owner_id, owner_name, last_contact_at, next_followup_at, lost_reason, created_at, updated_at",
      { count: "exact" }
    )
    .eq("stage", "rejected_lost")
    .order("updated_at", { ascending: false });

  if (!seeAll) query = query.eq("owner_id", session.authId);
  if (source) query = query.eq("source", source);
  if (program) query = query.eq("program", program);
  if (campus) query = query.eq("campus", campus);
  if (stage) query = query.eq("stage", stage);
  if (reason) query = query.eq("lost_reason", reason);
  if (from) query = query.gte("created_at", `${from}T00:00:00`);
  if (to) query = query.lte("created_at", `${to}T23:59:59`);
  /* The leads table has no status column (schema gap). Status is
     derived: a lead that was ever contacted is "Active", one never
     contacted is "Not Started". */
  if (status === "active") query = query.not("last_contact_at", "is", null);
  if (status === "not_started") query = query.is("last_contact_at", null);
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
    campus: params.campus,
    stage: params.stage,
    status: params.status,
    reason: params.reason,
    from: params.from,
    to: params.to,
    per_page: params.per_page,
  };
  const hasFilters = Boolean(q || source || program || campus || stage || status || reason || from || to);

  return (
    <div className="space-y-4">
      <PageTitle
        title="All Lost"
        subtitle={seeAll ? `${total} lost leads in total` : "Lost leads from your desk"}
      />

      {/* Lost-by-reason breakdown — Reference — DataBrandix (second pass).
          Total 4,712 lost in DataBrandix; the live list below comes from the
          leads table in this CRM and will differ. */}
      <Card>
        <h2 className="font-bold mb-1">Lost by Reason — Reference — DataBrandix</h2>
        <p className="text-xs text-slate-500 mb-3">
          4,712 lost in total in DataBrandix (25 Dec 2026). These counts are
          reference figures, not live counts from this CRM.
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {[
            { label: "Other", value: 1893 },
            { label: "No longer interested", value: 1003 },
            { label: "Chose another university", value: 526 },
            { label: "Bad contact", value: 453 },
            { label: "Not eligible", value: 211 },
            { label: "Chose another program", value: 172 },
            { label: "Unreachable / no response", value: 165 },
            { label: "Location / distance", value: 114 },
            { label: "Financial constraints", value: 93 },
            { label: "Fee too high", value: 82 },
          ].map((r) => (
            <div key={r.label} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-semibold text-slate-500">{r.label}</p>
              <p className="text-xl font-bold mt-0.5 text-slate-900">{r.value.toLocaleString("en-US")}</p>
            </div>
          ))}
        </div>
      </Card>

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
          <select name="campus" defaultValue={campus} className={selectCls}>
            <option value="">All Campuses</option>
            <option value="mohakhali">Mohakhali</option>
            <option value="panthapath">Panthapath</option>
            <option value="uttara">Uttara</option>
          </select>
          <select name="stage" defaultValue={stage} className={selectCls}>
            <option value="">Select stage</option>
            {STAGE_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
          <select name="status" defaultValue={status} className={selectCls}>
            <option value="">All Status</option>
            <option value="active">Active</option>
            <option value="not_started">Not Started</option>
          </select>
          <label className="flex items-center gap-1 text-sm text-slate-600">
            From
            <input type="date" name="from" defaultValue={from} className={selectCls} />
          </label>
          <label className="flex items-center gap-1 text-sm text-slate-600">
            To
            <input type="date" name="to" defaultValue={to} className={selectCls} />
          </label>
          <button type="submit" className="bg-blue-600 text-white font-bold rounded-xl px-4 py-2 text-sm">
            Search
          </button>
          {hasFilters && (
            <Link href="/lost" className="text-sm text-blue-600 font-semibold self-center">
              Reset
            </Link>
          )}

          <details className="w-full mt-1">
            <summary className="cursor-pointer text-sm font-semibold text-blue-600">
              More Filters
            </summary>
            <div className="mt-2 flex flex-wrap gap-2">
              <label className="flex items-center gap-1 text-sm text-slate-600">
                Lost Reason
                <select name="reason" defaultValue={reason} className={selectCls}>
                  <option value="">All Reasons</option>
                  {LOST_REASONS.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </label>
              <p className="text-xs text-slate-500 self-center">
                Status is derived: Active means the lead was contacted at least once;
                Not Started means never contacted (the leads table has no status column).
              </p>
            </div>
          </details>
        </form>
      </Card>

      {rows.length === 0 ? (
        <Card>
          <EmptyState text="No lost leads found for these filters." />
        </Card>
      ) : (
        <Card className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3 font-semibold">Lost Date</th>
                <th className="px-4 py-3 font-semibold">Name</th>
                <th className="px-4 py-3 font-semibold">Interested Program</th>
                <th className="px-4 py-3 font-semibold">Number</th>
                <th className="px-4 py-3 font-semibold">Email</th>
                <th className="px-4 py-3 font-semibold">Lead Owner</th>
                <th className="px-4 py-3 font-semibold">Lost By</th>
                <th className="px-4 py-3 font-semibold">Lost Reason</th>
                <th className="px-4 py-3 font-semibold">Lead Source</th>
                <th className="px-4 py-3 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((l) => {
                return (
                  <tr key={l.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 whitespace-nowrap">{fmtDate(l.updated_at)}</td>
                    <td className="px-4 py-3">
                      <Link href={`/leads/${l.id}`} className="font-semibold text-blue-600 hover:underline">
                        {l.name}
                      </Link>
                      <p className="text-xs text-slate-500">
                        {STAGE_LABELS_EN[l.stage] ?? l.stage}
                        {l.campus ? ` • ${CAMPUS_LABELS_EN[l.campus] ?? l.campus}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3">{l.program ? programShortCode(l.program) : "—"}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{l.mobile}</td>
                    <td className="px-4 py-3">{l.email || "—"}</td>
                    <td className="px-4 py-3">{l.owner_name || "Unassigned"}</td>
                    <td className="px-4 py-3">—</td>
                    <td className="px-4 py-3">
                      <Badge tone="red">{l.lost_reason || "Other"}</Badge>
                    </td>
                    <td className="px-4 py-3">{SOURCE_LABELS_EN[l.source] ?? l.source}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Link href={`/leads/${l.id}`} className="text-blue-600 font-semibold hover:underline">
                        View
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
          Showing {showFrom} to {showTo} of {total} entries
        </p>
        <div className="flex items-center gap-2">
          <span className="text-slate-500">Show</span>
          {[10, 25, 50, 100].map((n) => (
            <Link
              key={n}
              href={pageHref("/lost", filterParams, { page: "1", per_page: String(n) })}
              className={`rounded-lg px-2 py-1 font-semibold ${perPage === n ? "bg-blue-600 text-white" : "bg-white border border-slate-300"}`}
            >
              {n}
            </Link>
          ))}
          <span className="text-slate-500">entries</span>
        </div>
        <div className="flex items-center gap-1">
          <Link
            href={pageHref("/lost", filterParams, { page: String(Math.max(1, safePage - 1)), per_page: String(perPage) })}
            aria-disabled={safePage <= 1}
            className={`rounded-lg border px-3 py-1.5 font-semibold ${safePage <= 1 ? "pointer-events-none opacity-40 bg-white border-slate-300" : "bg-white border-slate-300"}`}
          >
            Previous
          </Link>
          <span className="px-2 text-slate-500">
            Page {safePage} of {totalPages}
          </span>
          <Link
            href={pageHref("/lost", filterParams, { page: String(Math.min(totalPages, safePage + 1)), per_page: String(perPage) })}
            aria-disabled={safePage >= totalPages}
            className={`rounded-lg border px-3 py-1.5 font-semibold ${safePage >= totalPages ? "pointer-events-none opacity-40 bg-white border-slate-300" : "bg-white border-slate-300"}`}
          >
            Next
          </Link>
        </div>
      </div>
      <p className="text-xs text-slate-400">
        Lost Date is the lead&apos;s last-updated date — the leads table stores
        no lost date. Lost By has no backing field, so it shows “—”. Source
        labels shown as Website, Facebook, Walk-in, Referral and Phone Call.
        Dates are DD-MM-YYYY.
      </p>
    </div>
  );
}
