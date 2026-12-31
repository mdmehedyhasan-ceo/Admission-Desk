import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { requirePermission } from "@/lib/roles";
import {
  applyLeadFilters,
  applyLeadSort,
  parseLeadFilterValues,
  resolveAttemptLeadIds,
  type LeadFilterCtx,
} from "@/lib/leads-export";
import { Card, EmptyState } from "@/components/ui";
import { MoreOptionsMenu, RefreshButton } from "@/components/leads/LeadListControls";
import { LastUpdatedClock } from "@/components/leads/LastUpdatedClock";
import { LeadExportPreview } from "@/components/leads/LeadExportPreview";
import { LeadsFilterForm, type LeadFilterValues } from "@/components/leads/LeadsFilterForm";
import { PerPageSelect } from "@/components/leads/PerPageSelect";
import { RowActions } from "@/components/leads/RowActions";
import { StagePill, StatusPill, deriveStudentType } from "@/components/leads/StagePill";
import { formatDate, formatDateTime, relativeTime } from "@/components/leads/format";
import type { LeadStage } from "@/lib/types";
import { programShortCode } from "@/lib/programs";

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


export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  // Leads list needs the leads VIEW permission. Social Media
  // Assistants have leads create-only (no view), so they are sent to
  // the access-denied page instead of ever seeing the list — the Add
  // Lead form redirects them to /leads/new/added instead.
  await requirePermission(session, "leads", "view");
  const writable = canWrite(session);
  const params = await searchParams;
  const supabase = await createServerSupabase();
  const now = new Date();

  // Filter values / filters / sort live in src/lib/leads-export.ts so the
  // list and the /leads/export CSV can never drift apart.
  const values: LeadFilterValues = parseLeadFilterValues(params);
  const minAttempts = Math.min(10, Math.max(0, parseInt(values.minAttempts || "0", 10) || 0));
  const page = Math.max(1, parseInt(params.page || "1", 10) || 1);
  const perRaw = parseInt(params.per || "10", 10) || 10;
  const per = [10, 25, 50, 100].includes(perRaw) ? perRaw : 10;

  const attemptLeadIds = await resolveAttemptLeadIds(supabase, minAttempts);

  const ctx: LeadFilterCtx = {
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
  const totalQuery = applyLeadFilters(
    supabase.from("leads").select("id", { count: "exact", head: true }),
    ctx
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

  const dataQuery = applyLeadSort(
    applyLeadFilters(supabase.from("leads").select(SELECT_COLS), ctx),
    values.sort
  );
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

  // Export link carries the list's current filters (not page/per) so the CSV
  // exports exactly the filtered list shown here.
  const exportParams = new URLSearchParams();
  for (const [k, v] of Object.entries(params))
    if (v !== undefined && k !== "page" && k !== "per") exportParams.set(k, v);
  const exportHref = `/leads/export?${exportParams.toString()}`;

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
          <MoreOptionsMenu exportHref={exportHref} />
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

      <LeadExportPreview exportHref={exportHref} filteredCount={total} />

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
                        {l.owner_name?.trim() ? (
                          <span className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-3.5 w-3.5 shrink-0" aria-hidden="true">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
                            </svg>
                            {l.owner_name.trim()}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-3"><StagePill stage={l.stage} /></td>
                      <td className="px-3 py-3">{deriveStudentType(l.source)}</td>
                      <td className="px-3 py-3">{l.program ? programShortCode(l.program) : "—"}</td>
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
