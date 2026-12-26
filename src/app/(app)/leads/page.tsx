import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { Card, EmptyState } from "@/components/ui";
import { MoreOptionsMenu, RefreshButton } from "@/components/leads/LeadListControls";
import { LastUpdatedClock } from "@/components/leads/LastUpdatedClock";
import { LeadsFilterForm, type LeadFilterValues } from "@/components/leads/LeadsFilterForm";
import { PerPageSelect } from "@/components/leads/PerPageSelect";
import { RowActions } from "@/components/leads/RowActions";
import { StagePill, StatusPill, deriveStudentType } from "@/components/leads/StagePill";
import { formatDate, formatDateTime, relativeTime } from "@/components/leads/format";
import type { LeadStage } from "@/lib/types";

export const dynamic = "force-dynamic";

const SELECT_COLS =
  "id, name, email, mobile, mobile_digits, program, stage, source, campus, owner_id, owner_name, last_contact_at, next_followup_at, re_enquiry_count, created_at";

interface LeadRow {
  id: string;
  name: string;
  email: string;
  mobile: string;
  mobile_digits: string;
  program: string;
  stage: LeadStage;
  source: string;
  campus: string | null;
  owner_id: string | null;
  owner_name: string;
  last_contact_at: string | null;
  next_followup_at: string | null;
  re_enquiry_count: number;
  created_at: string;
}

interface FilterCtx {
  q: string;
  stage: string;
  program: string;
  source: string;
  status: string;
  officer: string;
  studentType: string;
  campus: string;
  followupStatus: string;
  lastContact: string;
  minAttempts: number;
  leadType: string;
  attemptLeadIds: string[] | null;
}

function dayStart(offsetDays: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  d.setHours(0, 0, 0, 0);
  return d;
}

function escapeIlike(value: string): string {
  return value.replace(/[\\%_]/g, (m) => `\\${m}`);
}

/**
 * Applies every list filter to a Supabase leads query. The builder is typed
 * as any: the same filters run against the count query and the page query,
 * whose PostgREST builder types differ.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function applyFilters(query: any, f: FilterCtx): any {
  const now = new Date();
  if (f.q) {
    const safe = escapeIlike(f.q);
    const digits = f.q.replace(/\D/g, "");
    const parts = [
      `name.ilike.%${safe}%`,
      `email.ilike.%${safe}%`,
      `mobile.ilike.%${safe}%`,
    ];
    if (digits.length >= 3) parts.push(`mobile_digits.ilike.%${digits}%`);
    query = query.or(parts.join(","));
  }
  if (f.stage) query = query.eq("stage", f.stage);
  if (f.program) query = query.eq("program", f.program);
  if (f.source) query = query.eq("source", f.source);
  if (f.campus) query = query.eq("campus", f.campus);
  if (f.officer) query = query.eq("owner_id", f.officer);
  if (f.studentType === "walk_in") query = query.eq("source", "walk_in");
  if (f.studentType === "referral") query = query.eq("source", "referral");
  if (f.studentType === "fresh") query = query.not("source", "in", "(walk_in,referral)");
  if (f.status === "active") query = query.not("last_contact_at", "is", null);
  if (f.status === "not_started") query = query.is("last_contact_at", null);
  if (f.leadType === "fresh") query = query.eq("re_enquiry_count", 0);
  if (f.leadType === "re_inquiry") query = query.gt("re_enquiry_count", 0);
  // Referrers: the leads table has no referrer column, so "No Referrer" cannot
  // exclude anything — every lead is effectively without a referrer. No-op.
  if (f.followupStatus === "overdue") query = query.lt("next_followup_at", now.toISOString());
  if (f.followupStatus === "today")
    query = query.gte("next_followup_at", dayStart(0).toISOString()).lt("next_followup_at", dayStart(1).toISOString());
  if (f.followupStatus === "tomorrow")
    query = query.gte("next_followup_at", dayStart(1).toISOString()).lt("next_followup_at", dayStart(2).toISOString());
  if (f.followupStatus === "no_followup") query = query.is("next_followup_at", null);
  if (f.followupStatus === "has_followup") query = query.not("next_followup_at", "is", null);
  if (f.followupStatus === "next_7_days")
    query = query.gte("next_followup_at", now.toISOString()).lte("next_followup_at", new Date(now.getTime() + 7 * 86400000).toISOString());
  if (f.followupStatus === "next_30_days")
    query = query.gte("next_followup_at", now.toISOString()).lte("next_followup_at", new Date(now.getTime() + 30 * 86400000).toISOString());
  if (f.lastContact === "today") query = query.gte("last_contact_at", dayStart(0).toISOString());
  if (f.lastContact === "yesterday")
    query = query.gte("last_contact_at", dayStart(-1).toISOString()).lt("last_contact_at", dayStart(0).toISOString());
  if (f.lastContact === "last_7_days") query = query.gte("last_contact_at", new Date(now.getTime() - 7 * 86400000).toISOString());
  if (f.lastContact === "last_30_days") query = query.gte("last_contact_at", new Date(now.getTime() - 30 * 86400000).toISOString());
  if (f.lastContact === "never") query = query.is("last_contact_at", null);
  if (f.attemptLeadIds) query = query.in("id", f.attemptLeadIds);
  return query;
}

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const writable = canWrite(session);
  const params = await searchParams;
  const supabase = await createServerSupabase();
  const now = new Date();

  const values: LeadFilterValues = {
    q: (params.q ?? "").trim(),
    stage: params.stage ?? "",
    program: params.program ?? "",
    source: params.source ?? "",
    status: params.status ?? "",
    officer: params.officer ?? "",
    studentType: params.student_type ?? "",
    campus: params.campus ?? "",
    sort: params.sort ?? "",
    followupStatus: params.followup_status ?? "",
    lastContact: params.last_contact ?? "",
    minAttempts: params.min_attempts ?? "",
    leadType: params.lead_type ?? "",
    referrer: params.referrer ?? "",
  };
  const minAttempts = Math.min(10, Math.max(0, parseInt(values.minAttempts || "0", 10) || 0));
  const page = Math.max(1, parseInt(params.page || "1", 10) || 1);
  const perRaw = parseInt(params.per || "10", 10) || 10;
  const per = [10, 25, 50, 100].includes(perRaw) ? perRaw : 10;

  // Min. Attempts: there is no attempts column. Attempts are derived from the
  // count of call-kind lead_notes for the lead; the lookup runs only when the
  // filter is set. (Every created lead also gets one system note, which is
  // deliberately NOT counted.)
  let attemptLeadIds: string[] | null = null;
  if (minAttempts > 0) {
    const { data: callNotes } = await supabase
      .from("lead_notes")
      .select("lead_id")
      .eq("kind", "call")
      .limit(10000);
    const counts = new Map<string, number>();
    for (const n of callNotes ?? []) {
      counts.set(n.lead_id, (counts.get(n.lead_id) ?? 0) + 1);
    }
    attemptLeadIds = [...counts.entries()]
      .filter(([, c]) => c >= minAttempts)
      .map(([id]) => id);
  }

  const ctx: FilterCtx = {
    q: values.q,
    stage: values.stage,
    program: values.program,
    source: values.source,
    status: values.status,
    officer: values.officer,
    studentType: values.studentType,
    campus: values.campus,
    followupStatus: values.followupStatus,
    lastContact: values.lastContact,
    minAttempts,
    leadType: values.leadType,
    attemptLeadIds,
  };

  // Role scoping: same rule as the previous page — no explicit owner filter
  // here. The leads RLS policy ("owner, unassigned or coordinator can read")
  // restricts officers to their own leads + unassigned; super_admin and
  // coordinator see all. Viewers are read-only (no Add Lead button).
  const totalQuery = applyFilters(
    supabase.from("leads").select("id", { count: "exact", head: true }),
    { ...ctx, q: values.q, stage: values.stage, program: values.program, source: values.source, status: values.status, officer: values.officer, studentType: values.studentType, campus: values.campus, followupStatus: values.followupStatus, lastContact: values.lastContact, minAttempts, leadType: values.leadType, attemptLeadIds }
  );
  // Total Leads header = all leads visible to this user (no filters applied).
  const { count: totalLeads } = await supabase
    .from("leads")
    .select("id", { count: "exact", head: true });
  const { count: filteredCount } = await totalQuery;

  const total = filteredCount ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / per));
  const safePage = Math.min(page, totalPages);
  const from = (safePage - 1) * per;
  const to = from + per - 1;

  let dataQuery = applyFilters(supabase.from("leads").select(SELECT_COLS), ctx);
  switch (values.sort) {
    case "oldest":
      dataQuery = dataQuery.order("created_at", { ascending: true });
      break;
    case "followup_soonest":
      dataQuery = dataQuery.order("next_followup_at", { ascending: true, nullsFirst: false });
      break;
    case "followup_latest":
      dataQuery = dataQuery.order("next_followup_at", { ascending: false, nullsFirst: false });
      break;
    case "last_contact_newest":
      dataQuery = dataQuery.order("last_contact_at", { ascending: false, nullsFirst: false });
      break;
    case "last_contact_oldest":
      dataQuery = dataQuery.order("last_contact_at", { ascending: true, nullsFirst: false });
      break;
    default:
      dataQuery = dataQuery.order("created_at", { ascending: false });
  }
  const { data: leads } = await dataQuery.range(from, to);
  const rows = (leads ?? []) as LeadRow[];

  const { data: officers } = await supabase
    .from("profiles_public")
    .select("id, full_name, role")
    .in("role", ["officer", "coordinator", "super_admin"])
    .order("full_name");

  const fetchedAt = new Date().toISOString();

  const pageHref = (p: number) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined) sp.set(k, v);
    sp.set("page", String(p));
    sp.set("per", String(per));
    return `/leads?${sp.toString()}`;
  };
  const showingFrom = total === 0 ? 0 : from + 1;
  const showingTo = Math.min(total, to + 1);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold leading-tight">Lead Contacts</h1>
          <p className="text-sm text-slate-500 mt-0.5">Total Leads: {totalLeads ?? 0}</p>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <LastUpdatedClock fetchedAt={fetchedAt} />
            <RefreshButton />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <MoreOptionsMenu />
          {writable && (
            <Link
              href="/leads/new"
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700"
            >
              + Add Lead
            </Link>
          )}
        </div>
      </div>

      <Card>
        <LeadsFilterForm
          values={values}
          officers={(officers ?? []).map((o) => ({ id: o.id, full_name: o.full_name }))}
        />
      </Card>

      {rows.length === 0 ? (
        <Card>
          <EmptyState text="No leads found. Try clearing the filters or add a new lead." />
        </Card>
      ) : (
        <Card className="p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-left text-[13px]">
              <thead>
                <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-3 font-semibold">#</th>
                  <th className="px-3 py-3 font-semibold">Lead</th>
                  <th className="px-3 py-3 font-semibold">Stage</th>
                  <th className="px-3 py-3 font-semibold">Student</th>
                  <th className="px-3 py-3 font-semibold">Program</th>
                  <th className="px-3 py-3 font-semibold">Phone</th>
                  <th className="px-3 py-3 font-semibold">Follow-up Date</th>
                  <th className="px-3 py-3 font-semibold">Assigned Officer</th>
                  <th className="px-3 py-3 font-semibold">Created At</th>
                  <th className="px-3 py-3 font-semibold">Last Contact</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                  <th className="px-3 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((l, i) => {
                  const overdue =
                    !!l.next_followup_at && new Date(l.next_followup_at).getTime() < now.getTime();
                  return (
                    <tr key={l.id} className="border-t border-slate-100 hover:bg-slate-50">
                      <td className="px-3 py-3 text-slate-500">{from + i + 1}</td>
                      <td className="px-3 py-3">
                        <Link href={`/leads/${l.id}`} className="font-semibold text-blue-600 hover:underline">
                          {l.name}
                        </Link>
                      </td>
                      <td className="px-3 py-3"><StagePill stage={l.stage} /></td>
                      <td className="px-3 py-3">{deriveStudentType(l.source)}</td>
                      <td className="px-3 py-3">{l.program || "—"}</td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <Link href={`/leads/${l.id}`} className="inline-flex items-center gap-1.5 text-slate-700 hover:text-blue-600" aria-label={`Call ${l.name}`}>
                          <span aria-hidden="true">📞</span>
                          {l.mobile}
                        </Link>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        {l.next_followup_at ? (
                          <span>
                            {formatDateTime(l.next_followup_at)}{" "}
                            {overdue && (
                              <span className="ml-1 rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-bold text-red-700">
                                OVERDUE
                              </span>
                            )}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-3 py-3">{l.owner_name || "Unassigned"}</td>
                      <td className="px-3 py-3 whitespace-nowrap">{formatDate(l.created_at)}</td>
                      <td className="px-3 py-3 whitespace-nowrap">{relativeTime(l.last_contact_at)}</td>
                      <td className="px-3 py-3">
                        <StatusPill stage={l.stage} lastContactAt={l.last_contact_at} />
                      </td>
                      <td className="px-3 py-3"><RowActions leadId={l.id} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <PerPageSelect per={per} />
        <p className="text-slate-600">
          Showing {showingFrom} to {showingTo} of {total} entries
        </p>
        <div className="flex items-center gap-2">
          {safePage > 1 ? (
            <Link href={pageHref(safePage - 1)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100">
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
            <Link href={pageHref(safePage + 1)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100">
              Next
            </Link>
          ) : (
            <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-semibold text-slate-400">
              Next
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
