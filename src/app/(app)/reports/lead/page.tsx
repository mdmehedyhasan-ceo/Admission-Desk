import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import {
  PageHeader,
  Card,
  DataTableShell,
  EmptyState,
  StatCard,
  inputCls,
  btnPrimary,
  btnGhost,
} from "@/components/ui";
import { SOURCE_LABELS, STAGE_LABELS, STAGES } from "@/lib/constants";
import { programLabel } from "@/lib/programs";
import type { LeadStage, LeadSource } from "@/lib/types";
import { escapeLike } from "../../deals/deal-lib";

export const dynamic = "force-dynamic";

function countBy<T extends string>(
  rows: { key: T }[],
): { key: T; count: number }[] {
  const map = new Map<T, number>();
  for (const r of rows) map.set(r.key, (map.get(r.key) ?? 0) + 1);
  return [...map.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count);
}

/**
 * Lead Report — computed live from the existing `leads` and `lead_notes`
 * tables (no new table needed). Counts by stage, source, program and
 * officer over a date range. DataBrandix returned 403 for this report
 * for the owner's role, so there is no DataBrandix layout to mirror;
 * the breakdowns follow the CRM's own lead fields.
 */
export default async function LeadReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const from = params.from ?? "";
  const to = params.to ?? "";
  const stage = params.stage ?? "";
  const source = params.source ?? "";
  const program = params.program ?? "";
  const officer = params.officer ?? "";
  const supabase = await createServerSupabase();

  let query = supabase
    .from("leads")
    .select("id, name, stage, source, program, program_level, owner_id, owner_name, created_at, last_contact_at")
    .order("created_at", { ascending: false })
    .limit(2000);
  if (from) query = query.gte("created_at", from);
  if (to) query = query.lte("created_at", `${to}T23:59:59`);
  if (stage) query = query.eq("stage", stage);
  if (source) query = query.eq("source", source);
  if (program) query = query.ilike("program", escapeLike(program));
  if (officer) query = query.eq("owner_id", officer);

  const { data, error } = await query;
  const tableMissing = Boolean(error);
  const leads = (data ?? []) as {
    id: string;
    name: string;
    stage: LeadStage;
    source: LeadSource;
    program: string;
    program_level: string;
    owner_id: string | null;
    owner_name: string;
    created_at: string;
    last_contact_at: string | null;
  }[];

  // Contacts logged (notes/calls) in the same period.
  let notesQuery = supabase
    .from("lead_notes")
    .select("id", { count: "exact", head: true });
  if (from) notesQuery = notesQuery.gte("created_at", from);
  if (to) notesQuery = notesQuery.lte("created_at", `${to}T23:59:59`);
  const { count: notesCount } = await notesQuery;

  // Filter dropdown options.
  const { data: programsData } = await supabase
    .from("leads")
    .select("program")
    .neq("program", "")
    .limit(1000);
  const programs = [
    ...new Set(
      ((programsData ?? []) as { program: string }[]).map((p) => p.program),
    ),
  ].sort();
  const { data: officersData } = await supabase
    .from("profiles_public")
    .select("id, full_name")
    .eq("approved", true)
    .order("full_name", { ascending: true })
    .limit(200);
  const officers = (officersData ?? []) as { id: string; full_name: string }[];

  const total = leads.length;
  const admitted = leads.filter((l) => l.stage === "admitted").length;
  const lost = leads.filter((l) => l.stage === "rejected_lost").length;
  const contacted = leads.filter((l) => l.last_contact_at).length;

  const byStage = countBy(leads.map((l) => ({ key: l.stage })));
  const bySource = countBy(leads.map((l) => ({ key: l.source })));
  const byProgram = countBy(
    leads.map((l) => ({ key: l.program || "Not set" })),
  ).slice(0, 15);
  const byOfficer = countBy(
    leads.map((l) => ({ key: l.owner_name || "Unassigned" })),
  ).slice(0, 15);

  const rangeLabel =
    from || to
      ? `${from || "…"} to ${to || "…"}`
      : "All time";

  return (
    <div className="space-y-4">
      <PageHeader title="Lead Report" breadcrumb="Reports • Lead Report" />

      {tableMissing && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          The leads table could not be read, so this report has no data.
        </div>
      )}

      <Card>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Date Range (Created)
            <span className="flex items-center gap-1">
              <input type="date" name="from" defaultValue={from} className={inputCls} />
              <span className="text-slate-400">to</span>
              <input type="date" name="to" defaultValue={to} className={inputCls} />
            </span>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Stage
            <select name="stage" className={inputCls} defaultValue={stage}>
              <option value="">All Stages</option>
              {STAGES.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Source
            <select name="source" className={inputCls} defaultValue={source}>
              <option value="">All Sources</option>
              {(Object.keys(SOURCE_LABELS) as LeadSource[]).map((s) => (
                <option key={s} value={s}>{SOURCE_LABELS[s]}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Program
            <select name="program" className={inputCls} defaultValue={program}>
              <option value="">All Programs</option>
              {programs.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Officer
            <select name="officer" className={inputCls} defaultValue={officer}>
              <option value="">All Officers</option>
              {officers.map((o) => (
                <option key={o.id} value={o.id}>{o.full_name}</option>
              ))}
            </select>
          </label>
          <button type="submit" className={btnPrimary}>
            Filter
          </button>
          <Link href="/reports/lead" className={btnGhost}>
            Clear
          </Link>
        </form>
        <p className="mt-2 text-xs text-slate-400">
          Period: {rangeLabel} • Counts are computed live from the leads table.
        </p>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="Total Leads" value={String(total)} />
        <StatCard label="Admitted" value={String(admitted)} tone="green" />
        <StatCard label="Lost" value={String(lost)} tone="red" />
        <StatCard label="Contacted" value={String(contacted)} tone="blue" />
        <StatCard
          label="Contacts Logged"
          value={String(notesCount ?? 0)}
          tone="amber"
          sub="Notes and calls in the period"
        />
      </div>

      {total === 0 ? (
        <Card>
          <EmptyState text="No leads found for the selected filters" />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <DataTableShell>
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-3 font-semibold">Stage</th>
                  <th className="px-3 py-3 text-right font-semibold">Leads</th>
                  <th className="px-3 py-3 text-right font-semibold">Share</th>
                </tr>
              </thead>
              <tbody>
                {byStage.map((r) => (
                  <tr key={r.key} className="border-t border-slate-100">
                    <td className="px-3 py-3 font-semibold text-slate-900">
                      {STAGE_LABELS[r.key] ?? r.key}
                    </td>
                    <td className="px-3 py-3 text-right">{r.count}</td>
                    <td className="px-3 py-3 text-right text-slate-500">
                      {total > 0 ? `${Math.round((r.count / total) * 100)}%` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableShell>

          <DataTableShell>
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-3 font-semibold">Source</th>
                  <th className="px-3 py-3 text-right font-semibold">Leads</th>
                  <th className="px-3 py-3 text-right font-semibold">Share</th>
                </tr>
              </thead>
              <tbody>
                {bySource.map((r) => (
                  <tr key={r.key} className="border-t border-slate-100">
                    <td className="px-3 py-3 font-semibold text-slate-900">
                      {SOURCE_LABELS[r.key] ?? r.key}
                    </td>
                    <td className="px-3 py-3 text-right">{r.count}</td>
                    <td className="px-3 py-3 text-right text-slate-500">
                      {total > 0 ? `${Math.round((r.count / total) * 100)}%` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableShell>

          <DataTableShell>
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-3 font-semibold">Program</th>
                  <th className="px-3 py-3 text-right font-semibold">Leads</th>
                </tr>
              </thead>
              <tbody>
                {byProgram.map((r) => (
                  <tr key={r.key} className="border-t border-slate-100">
                    {/* Individual report: full program name, not the short code. */}
                    <td className="px-3 py-3 font-semibold text-slate-900">{programLabel(r.key, "full")}</td>
                    <td className="px-3 py-3 text-right">{r.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableShell>

          <DataTableShell>
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-3 font-semibold">Officer</th>
                  <th className="px-3 py-3 text-right font-semibold">Leads</th>
                </tr>
              </thead>
              <tbody>
                {byOfficer.map((r) => (
                  <tr key={r.key} className="border-t border-slate-100">
                    <td className="px-3 py-3 font-semibold text-slate-900">{r.key}</td>
                    <td className="px-3 py-3 text-right">{r.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableShell>
        </div>
      )}
    </div>
  );
}
