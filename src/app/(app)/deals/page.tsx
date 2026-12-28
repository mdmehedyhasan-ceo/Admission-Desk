import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import {
  PageHeader,
  Card,
  DataTableShell,
  EmptyState,
  Pill,
  inputCls,
  labelCls,
  btnPrimary,
  btnGhost,
} from "@/components/ui";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import {
  CATEGORIES,
  DEAL_STAGE_NAMES,
  DEAL_STAGE_TONES,
  DEAL_STAGES,
  PIPELINES,
  categoryLabel,
  escapeLike,
  pipelineLabel,
  type DealRow,
} from "./deal-lib";
import { createDeal, updateDeal, deleteDeal } from "./actions";
import { programShortCode } from "@/lib/programs";

export const dynamic = "force-dynamic";

const DEAL_COLUMNS =
  "id, name, lead_id, lead_name, contact_name, email, mobile, value, close_date, next_followup_at, agent_id, agent_name, watcher_id, watcher_name, stage, pipeline, category, product, created_at";

function shortId(id: string): string {
  return id.slice(0, 8);
}

function toDateTimeLocal(value: string | null): string {
  if (!value) return "";
  return value.slice(0, 16);
}

/**
 * Deals (DataBrandix /account/deals).
 * Columns and filters mirror DataBrandix. Deals are stored in the `deals`
 * table (migration 20261226-fullaccess-deals.sql, proposal-only); until
 * that migration runs, the page shows an honest "not set up yet" banner
 * and an empty table instead of invented figures.
 */
export default async function DealsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const isSuperAdmin = session.profile?.role === "super_admin";
  const params = await searchParams;
  const q = params.q ?? "";
  const from = params.from ?? "";
  const to = params.to ?? "";
  const pipeline = params.pipeline ?? "";
  const category = params.category ?? "";
  const product = params.product ?? "";
  const minValue = params.min_value ?? "";
  const maxValue = params.max_value ?? "";
  const stage = params.stage ?? "";
  const agent = params.agent ?? "";
  const watcher = params.watcher ?? "";
  const lead = params.lead ?? "";
  const editId = params.edit ?? "";

  const supabase = await createServerSupabase();

  let query = supabase
    .from("deals")
    .select(DEAL_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(500);
  if (q) {
    const term = escapeLike(q.trim());
    query = query.or(
      `name.ilike.%${term}%,lead_name.ilike.%${term}%,mobile.ilike.%${term}%,email.ilike.%${term}%`,
    );
  }
  if (from) query = query.gte("close_date", from);
  if (to) query = query.lte("close_date", to);
  if (pipeline) query = query.eq("pipeline", pipeline);
  if (category) query = query.eq("category", category);
  if (product) query = query.ilike("product", `%${escapeLike(product)}%`);
  if (minValue && Number.isFinite(Number(minValue)))
    query = query.gte("value", Number(minValue));
  if (maxValue && Number.isFinite(Number(maxValue)))
    query = query.lte("value", Number(maxValue));
  if (stage) query = query.eq("stage", stage);
  if (agent) query = query.eq("agent_id", agent);
  if (watcher) query = query.eq("watcher_id", watcher);
  if (lead) query = query.eq("lead_id", lead);

  const { data, error } = await query;
  const tableMissing = Boolean(error);
  const deals = (data ?? []) as DealRow[];
  const totalValue = deals.reduce((sum, d) => sum + Number(d.value || 0), 0);

  // Officer lists for the Agent / Watcher filters and the deal form.
  const { data: officersData } = await supabase
    .from("profiles_public")
    .select("id, full_name, role")
    .eq("approved", true)
    .order("full_name", { ascending: true })
    .limit(200);
  const officers = (officersData ?? []) as {
    id: string;
    full_name: string;
    role: string;
  }[];

  // Lead list for the Lead filter and the deal form.
  const { data: leadsData } = await supabase
    .from("leads")
    .select("id, name, program")
    .order("created_at", { ascending: false })
    .limit(200);
  const leadOptions = (leadsData ?? []) as {
    id: string;
    name: string;
    program: string;
  }[];

  // Deal being edited (Super Admin only).
  let editDeal: DealRow | null = null;
  if (editId && isSuperAdmin) {
    const { data: editData } = await supabase
      .from("deals")
      .select(DEAL_COLUMNS)
      .eq("id", editId)
      .single();
    editDeal = (editData as DealRow | null) ?? null;
  }

  const formFields = (deal?: DealRow | null) => (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className={labelCls}>
          Deal Name *
          <input name="name" required defaultValue={deal?.name ?? ""} className={inputCls} placeholder="e.g. CSE Admission — Spring 2027" />
        </label>
        <label className={labelCls}>
          Lead
          <select name="lead_id" defaultValue={deal?.lead_id ?? ""} className={inputCls}>
            <option value="">No linked lead</option>
            {leadOptions.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
                {l.program ? ` — ${programShortCode(l.program)}` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className={labelCls}>
          Contact Name
          <input name="contact_name" defaultValue={deal?.contact_name ?? ""} className={inputCls} />
        </label>
        <label className={labelCls}>
          Email
          <input name="email" type="email" defaultValue={deal?.email ?? ""} className={inputCls} />
        </label>
        <label className={labelCls}>
          Mobile
          <input name="mobile" defaultValue={deal?.mobile ?? ""} className={inputCls} />
        </label>
        <label className={labelCls}>
          Value (৳)
          <input name="value" type="number" min="0" step="0.01" defaultValue={deal ? String(deal.value) : "0"} className={inputCls} />
        </label>
        <label className={labelCls}>
          Close Date
          <input name="close_date" type="date" defaultValue={deal?.close_date ?? ""} className={inputCls} />
        </label>
        <label className={labelCls}>
          Next Follow Up
          <input name="next_followup_at" type="datetime-local" defaultValue={toDateTimeLocal(deal?.next_followup_at ?? null)} className={inputCls} />
        </label>
        <label className={labelCls}>
          Deal Agent
          <select name="agent_id" defaultValue={deal?.agent_id ?? ""} className={inputCls}>
            <option value="">Unassigned</option>
            {officers.map((o) => (
              <option key={o.id} value={o.id}>{o.full_name}</option>
            ))}
          </select>
        </label>
        <label className={labelCls}>
          Deal Watcher
          <select name="watcher_id" defaultValue={deal?.watcher_id ?? ""} className={inputCls}>
            <option value="">None</option>
            {officers.map((o) => (
              <option key={o.id} value={o.id}>{o.full_name}</option>
            ))}
          </select>
        </label>
        <label className={labelCls}>
          Stage
          <select name="stage" defaultValue={deal?.stage ?? "Lead Generated"} className={inputCls}>
            {DEAL_STAGE_NAMES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </label>
        <label className={labelCls}>
          Pipeline
          <select name="pipeline" defaultValue={deal?.pipeline ?? "sales"} className={inputCls}>
            {PIPELINES.map((p) => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
        </label>
        <label className={labelCls}>
          Category
          <select name="category" defaultValue={deal?.category ?? "undergrad"} className={inputCls}>
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
        </label>
        <label className={labelCls}>
          Product
          <input name="product" defaultValue={deal?.product ?? ""} className={inputCls} placeholder="e.g. BSc in CSE" />
        </label>
        <label className={labelCls}>
          Lead Name (if no linked lead)
          <input name="lead_name" defaultValue={deal?.lead_name ?? ""} className={inputCls} />
        </label>
      </div>
    </>
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Deals"
        breadcrumb="Leads • Deals"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/deals/kanban" className={btnGhost}>
              Kanban View
            </Link>
          </div>
        }
      />

      {tableMissing && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          The deals table has not been set up yet. Ask the coordinator to run
          supabase/migrations/20261226-fullaccess-deals.sql — until then deals
          cannot be added or listed.
        </div>
      )}

      {isSuperAdmin && !tableMissing && (
        <details className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <summary className="cursor-pointer px-4 py-3 text-sm font-bold text-slate-900">
            Add Deal
          </summary>
          <form action={createDeal} className="border-t border-slate-100 px-4 py-4">
            {formFields(null)}
            <div className="mt-4">
              <button type="submit" className={btnPrimary}>
                Save Deal
              </button>
            </div>
          </form>
        </details>
      )}

      {editDeal && (
        <Card>
          <h2 className="mb-3 text-sm font-bold text-slate-900">
            Edit Deal — {editDeal.name}
          </h2>
          <form action={updateDeal}>
            <input type="hidden" name="id" value={editDeal.id} />
            {formFields(editDeal)}
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="submit" className={btnPrimary}>
                Save Changes
              </button>
              <Link href="/deals" className={btnGhost}>
                Cancel
              </Link>
            </div>
          </form>
        </Card>
      )}

      <Card>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="flex min-w-52 flex-col gap-1 text-xs font-semibold text-slate-500">
            Search
            <input
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Search by deal, lead, email or mobile"
              className={inputCls}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Duration (Close Date)
            <span className="flex items-center gap-1">
              <input type="date" name="from" defaultValue={from} className={inputCls} />
              <span className="text-slate-400">to</span>
              <input type="date" name="to" defaultValue={to} className={inputCls} />
            </span>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Pipeline
            <select name="pipeline" className={inputCls} defaultValue={pipeline}>
              <option value="">All Pipelines</option>
              {PIPELINES.map((p) => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Category
            <select name="category" className={inputCls} defaultValue={category}>
              <option value="">All Categories</option>
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Product
            <input type="text" name="product" defaultValue={product} className={inputCls} placeholder="Product" />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Deals Value (৳)
            <span className="flex items-center gap-1">
              <input type="number" name="min_value" min="0" defaultValue={minValue} placeholder="Min" className={inputCls} />
              <span className="text-slate-400">–</span>
              <input type="number" name="max_value" min="0" defaultValue={maxValue} placeholder="Max" className={inputCls} />
            </span>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Deal Stage
            <select name="stage" className={inputCls} defaultValue={stage}>
              <option value="">All Stages</option>
              {DEAL_STAGE_NAMES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Agent
            <select name="agent" className={inputCls} defaultValue={agent}>
              <option value="">All Agents</option>
              {officers.map((o) => (
                <option key={o.id} value={o.id}>{o.full_name}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Deal Watcher
            <select name="watcher" className={inputCls} defaultValue={watcher}>
              <option value="">All Watchers</option>
              {officers.map((o) => (
                <option key={o.id} value={o.id}>{o.full_name}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Lead
            <select name="lead" className={inputCls} defaultValue={lead}>
              <option value="">All Leads</option>
              {leadOptions.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
          </label>
          <button type="submit" className={btnPrimary}>
            Filter
          </button>
          <Link href="/deals" className={btnGhost}>
            Clear
          </Link>
        </form>
      </Card>

      <DataTableShell>
        <table className="w-full min-w-[1100px] text-left text-[13px]">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">Id</th>
              <th className="px-3 py-3 font-semibold">Deal Name</th>
              <th className="px-3 py-3 font-semibold">Lead Name</th>
              <th className="px-3 py-3 font-semibold">Contact Details</th>
              <th className="px-3 py-3 font-semibold">Value</th>
              <th className="px-3 py-3 font-semibold">Close Date</th>
              <th className="px-3 py-3 font-semibold">Next Follow Up</th>
              <th className="px-3 py-3 font-semibold">Deal Agent</th>
              <th className="px-3 py-3 font-semibold">Deal Watcher</th>
              <th className="px-3 py-3 font-semibold">Stage</th>
              <th className="px-3 py-3 font-semibold">Action</th>
            </tr>
          </thead>
          <tbody>
            {deals.length === 0 ? (
              <tr>
                <td colSpan={11} className="px-3 py-3">
                  <EmptyState text="No data available in table" />
                </td>
              </tr>
            ) : (
              deals.map((d) => (
                <tr key={d.id} className="border-t border-slate-100">
                  <td className="px-3 py-3 text-slate-500">{shortId(d.id)}</td>
                  <td className="px-3 py-3 font-semibold text-slate-900">
                    {d.name}
                    <span className="block text-xs font-normal text-slate-400">
                      {pipelineLabel(d.pipeline)} • {categoryLabel(d.category)}
                      {d.product ? ` • ${d.product}` : ""}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    {d.lead_id ? (
                      <Link href={`/leads/${d.lead_id}`} className="font-semibold text-blue-600">
                        {d.lead_name || "—"}
                      </Link>
                    ) : (
                      d.lead_name || "—"
                    )}
                  </td>
                  <td className="px-3 py-3">
                    {d.contact_name ? <span className="block">{d.contact_name}</span> : null}
                    {d.mobile ? <span className="block text-slate-500">{d.mobile}</span> : null}
                    {d.email ? <span className="block text-slate-500">{d.email}</span> : null}
                    {!d.contact_name && !d.mobile && !d.email ? "—" : null}
                  </td>
                  <td className="px-3 py-3 font-semibold">{formatMoney(Number(d.value || 0))}</td>
                  <td className="px-3 py-3">{d.close_date ? formatDate(d.close_date) : "—"}</td>
                  <td className="px-3 py-3">
                    {d.next_followup_at ? formatDateTime(d.next_followup_at) : "—"}
                  </td>
                  <td className="px-3 py-3">{d.agent_name || "—"}</td>
                  <td className="px-3 py-3">{d.watcher_name || "—"}</td>
                  <td className="px-3 py-3">
                    <Pill tone={DEAL_STAGE_TONES[d.stage] ?? "slate"}>{d.stage}</Pill>
                  </td>
                  <td className="px-3 py-3">
                    {isSuperAdmin ? (
                      <span className="flex items-center gap-2">
                        <Link href={`/deals?edit=${d.id}`} className="font-semibold text-blue-600">
                          Edit
                        </Link>
                        <form action={deleteDeal}>
                          <input type="hidden" name="id" value={d.id} />
                          <button type="submit" className="font-semibold text-red-600">
                            Delete
                          </button>
                        </form>
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </DataTableShell>

      <p className="text-sm text-slate-500">
        Showing {deals.length} {deals.length === 1 ? "entry" : "entries"}
        {deals.length > 0 ? ` • Total value ${formatMoney(totalValue)}` : ""}
      </p>
      <p className="text-xs text-slate-400">
        Deal stages: {DEAL_STAGES.map((s) => s.name).join(" • ")}
      </p>
    </div>
  );
}
