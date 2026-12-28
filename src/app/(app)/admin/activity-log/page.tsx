import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/constants";
import { isMissingColumnError } from "@/lib/lead-owner";
import {
  PageHeader,
  Card,
  EmptyState,
  Pill,
  inputCls,
  labelCls,
  btnPrimary,
} from "@/components/ui";
import { PANELS } from "@/lib/activity-log";
import { TOP_LEVEL_PANEL_NAMES } from "@/components/ActivityViewLogger";
import {
  dhakaClock,
  fmtDMY,
  dhakaDayStartTs,
  dhakaDayEndTs,
} from "@/components/desk/deskShared";

export const dynamic = "force-dynamic";

const PER_PAGE = 100;
const MIGRATION_FILE = "20261228-activity-log.sql";

/**
 * Panel/option names for the filter dropdown: the union of the panels
 * the action logger records (PANELS in src/lib/activity-log.ts) and the
 * top-level panel labels the page-view logger records — one source of
 * truth each, combined here so the dropdown never drifts from what is
 * actually logged. A logged panel outside this list still filters by
 * exact value; it just will not appear as an option until its source
 * list is updated.
 */
const PANEL_OPTIONS = [...new Set([...Object.values(PANELS), ...TOP_LEVEL_PANEL_NAMES])].sort();

/** Action values the logger records; the filter matches the exact value. */
const ACTIONS = [
  "lead_created",
  "contact_logged",
  "stage_changed",
  "lead_transferred",
  "lead_admitted",
  "lead_lost",
  "lead_updated",
  "added_by_changed",
  "academic_updated",
  "career_updated",
  "followup_set",
  "journey_updated",
  "visit_scheduled",
  "visit_status_changed",
  "seat_booked",
  "seat_booking_updated",
  "handover_created",
  "handover_done",
  "handover_handed_back",
  "number_fixed",
  "number_cant_fix",
  "walkin_created",
  "import_completed",
  "user_approved",
  "role_changed",
  "role_saved",
  "role_deleted",
  "fee_policy_changed",
  "fee_rate_changed",
  "lead_admin_changed",
  "settings_changed",
  "profile_updated",
  "password_changed",
  "login",
  "logout",
  "page_view",
] as const;

interface ActivityLogRow {
  id: string;
  user_id: string | null;
  username: string | null;
  user_role: string | null;
  ip_address: string | null;
  user_agent: string | null;
  device_type: string | null;
  browser: string | null;
  os: string | null;
  panel: string | null;
  action: string | null;
  lead_id: string | null;
  lead_mobile: string | null;
  detail: string | null;
  created_at: string;
}

/** "lead_created" -> "Lead Created". */
function actionLabel(action: string | null): string {
  if (!action) return "—";
  return action
    .split("_")
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(" ");
}

/** "Mobile · Chrome · Android" from the stored device parts. */
function deviceLabel(row: ActivityLogRow): string {
  const parts = [row.device_type, row.browser, row.os].filter(
    (p): p is string => !!p && p.trim() !== ""
  );
  return parts.length > 0 ? parts.join(" · ") : "—";
}

/** Timestamptz -> "DD-MM-YYYY hh:mm AM/PM" in Asia/Dhaka. Never uses the
    server-local clock (Vercel runs UTC, 6h behind Dhaka). */
function fmtDhakaDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const { hour, minute } = dhakaClock(d);
  const ampm = hour < 12 ? "AM" : "PM";
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${fmtDMY(d)} ${String(h12).padStart(2, "0")}:${String(
    minute
  ).padStart(2, "0")} ${ampm}`;
}

/** "YYYY-MM-DD" only; anything else is ignored (never sent to Postgres). */
function validDateParam(value: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(value.trim()) ? value.trim() : "";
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

export default async function ActivityLogPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  // Super Admin only. The /admin/* middleware gate already redirects any
  // logged-in non-Super Admin to /access-denied; this guard is the
  // defence in depth (requireRole redirects a wrong role to /home).
  await requireRole(["super_admin"]);
  const params = await searchParams;
  const supabase = await createServerSupabase();

  const userFilter = (params.user ?? "").trim();
  const panelFilter = (params.panel ?? "").trim();
  const leadFilter = (params.lead ?? "").trim();
  const actionFilter = (params.action ?? "").trim();
  const fromFilter = validDateParam(params.from ?? "");
  const toFilter = validDateParam(params.to ?? "");
  const viewId = (params.view ?? "").trim();
  const page = Math.max(1, parseInt(params.page || "1", 10) || 1);

  const baseParams: Record<string, string | undefined> = {
    user: params.user,
    panel: panelFilter || undefined,
    lead: params.lead,
    action: actionFilter || undefined,
    from: fromFilter || undefined,
    to: toFilter || undefined,
  };

  // Newest first. The count is the total matching rows (PostgREST
  // count=exact ignores the range), so "showing X of Y" is honest.
  let query = supabase
    .from("activity_logs")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false });
  if (userFilter) query = query.ilike("username", `%${userFilter}%`);
  if (panelFilter) query = query.eq("panel", panelFilter);
  if (leadFilter) query = query.ilike("lead_mobile", `%${leadFilter}%`);
  if (actionFilter) query = query.eq("action", actionFilter);
  if (fromFilter) query = query.gte("created_at", dhakaDayStartTs(fromFilter));
  if (toFilter) query = query.lte("created_at", dhakaDayEndTs(toFilter));
  const from = (page - 1) * PER_PAGE;
  const { data, count, error } = await query.range(from, from + PER_PAGE - 1);

  const tableMissing = isMissingColumnError(error);
  const rows = (tableMissing ? [] : (data ?? [])) as ActivityLogRow[];
  const total = tableMissing ? 0 : (count ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const showingFrom = total === 0 ? 0 : (safePage - 1) * PER_PAGE + 1;
  const showingTo = Math.min(total, (safePage - 1) * PER_PAGE + PER_PAGE);

  // Detail panel: one row fetched by id (?view=<id>). Only when the table
  // exists; a stale/unknown id simply shows no detail card.
  let viewRow: ActivityLogRow | null = null;
  if (viewId && !tableMissing) {
    const { data: one } = await supabase
      .from("activity_logs")
      .select("*")
      .eq("id", viewId)
      .maybeSingle();
    viewRow = (one ?? null) as ActivityLogRow | null;
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Activity Log"
        breadcrumb="Monitor Center • Activity Log"
      />

      <Card>
        <p className="text-sm text-slate-600">
          Every recorded action across the CRM — who did what, from where, on
          which lead. Super Admin only.
        </p>
        <p className="text-xs text-slate-500 mt-2">
          IP is the public/network IP as seen by the server (mobile network or
          office NAT, not the device&apos;s private IP); a VPN or proxy can
          mask it. The Windows version comes from the browser&apos;s user
          agent and may only say &ldquo;Windows 10&rdquo; even on Windows 11.
        </p>
        {tableMissing && (
          <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3">
            Activity Log table is not set up yet — run migration{" "}
            {MIGRATION_FILE}. No activity has been recorded, so there is
            nothing to list until the table exists.
          </p>
        )}
        {error && !tableMissing && (
          <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-3">
            Could not load the activity log: {error.message}
          </p>
        )}
      </Card>

      {!tableMissing && (
        <>
          <Card>
            <form
              method="get"
              action="/admin/activity-log"
              className="flex flex-wrap gap-2 items-end"
            >
              <div className="flex-1 min-w-40">
                <label className={labelCls} htmlFor="user">
                  User
                </label>
                <input
                  id="user"
                  name="user"
                  defaultValue={userFilter}
                  placeholder="Username"
                  className={inputCls}
                />
              </div>
              <div className="min-w-44">
                <label className={labelCls} htmlFor="panel">
                  Panel / Option
                </label>
                <select
                  id="panel"
                  name="panel"
                  defaultValue={panelFilter}
                  className={inputCls}
                >
                  <option value="">All panels</option>
                  {PANEL_OPTIONS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex-1 min-w-40">
                <label className={labelCls} htmlFor="lead">
                  Lead mobile
                </label>
                <input
                  id="lead"
                  name="lead"
                  defaultValue={leadFilter}
                  placeholder="01XXXXXXXXX"
                  className={inputCls}
                />
              </div>
              <div className="min-w-44">
                <label className={labelCls} htmlFor="action">
                  Action
                </label>
                <select
                  id="action"
                  name="action"
                  defaultValue={actionFilter}
                  className={inputCls}
                >
                  <option value="">All actions</option>
                  {ACTIONS.map((a) => (
                    <option key={a} value={a}>
                      {actionLabel(a)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls} htmlFor="from">
                  From date
                </label>
                <input
                  id="from"
                  name="from"
                  type="date"
                  defaultValue={fromFilter}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls} htmlFor="to">
                  To date
                </label>
                <input
                  id="to"
                  name="to"
                  type="date"
                  defaultValue={toFilter}
                  className={inputCls}
                />
              </div>
              <button type="submit" className={btnPrimary}>
                Filter
              </button>
              <Link
                href="/admin/activity-log"
                className="inline-block bg-white border border-slate-300 text-slate-700 font-semibold rounded-lg px-4 py-2.5 text-center hover:bg-slate-50"
              >
                Clear
              </Link>
            </form>
            <p className="text-xs text-slate-500 mt-2">
              Dates are Dhaka calendar days — &ldquo;From&rdquo; starts at
              12:00 AM and &ldquo;To&rdquo; ends at 11:59 PM Dhaka time.
            </p>
          </Card>

          {viewRow && (
            <Card className="border-blue-300 bg-blue-50/40">
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-base font-bold text-slate-900">
                  Log entry detail
                </h2>
                <Link
                  href={pageHref("/admin/activity-log", baseParams, {
                    view: undefined,
                    page: String(safePage),
                  })}
                  className="text-sm font-semibold text-blue-600 hover:underline whitespace-nowrap"
                >
                  Close
                </Link>
              </div>
              <dl className="mt-3 grid sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Time (Dhaka)
                  </dt>
                  <dd className="text-slate-900">{fmtDhakaDateTime(viewRow.created_at)}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    User
                  </dt>
                  <dd className="text-slate-900">
                    {viewRow.username ?? "—"}{" "}
                    <span className="text-slate-500">
                      ({viewRow.user_role ? ROLE_LABELS[viewRow.user_role] ?? viewRow.user_role : "—"})
                    </span>
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    User ID
                  </dt>
                  <dd className="text-slate-900 break-all">{viewRow.user_id ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    IP address
                  </dt>
                  <dd className="text-slate-900">{viewRow.ip_address ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Device
                  </dt>
                  <dd className="text-slate-900">{deviceLabel(viewRow)}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Panel / Option
                  </dt>
                  <dd className="text-slate-900">{viewRow.panel ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Action
                  </dt>
                  <dd className="text-slate-900">{actionLabel(viewRow.action)}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Lead
                  </dt>
                  <dd className="text-slate-900">
                    {viewRow.lead_id ? (
                      <Link
                        href={`/leads/${viewRow.lead_id}`}
                        className="font-semibold text-blue-600 hover:underline"
                      >
                        {viewRow.lead_mobile ?? viewRow.lead_id}
                      </Link>
                    ) : (
                      (viewRow.lead_mobile ?? "—")
                    )}
                    {viewRow.lead_id && (
                      <span className="block text-xs text-slate-500 break-all">
                        {viewRow.lead_id}
                      </span>
                    )}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Detail
                  </dt>
                  <dd className="text-slate-900 whitespace-pre-wrap break-words">
                    {viewRow.detail ?? "—"}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    User agent (raw)
                  </dt>
                  <dd className="text-slate-900 break-all text-xs">
                    {viewRow.user_agent ?? "—"}
                  </dd>
                </div>
              </dl>
            </Card>
          )}

          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">
                Activity{" "}
                <span className="ml-1 inline-block rounded-md bg-blue-600 px-2 py-0.5 text-xs font-bold text-white align-middle">
                  {total}
                </span>
              </h2>
              <p className="text-sm text-slate-600">
                Showing {showingFrom} to {showingTo} of {total} entries
              </p>
            </div>

            {rows.length === 0 ? (
              <div className="mt-4">
                <EmptyState text="No activity found. Try clearing the filters — nothing has been logged yet, or nothing matches." />
              </div>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[1100px] text-left text-[13px]">
                  <thead>
                    <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <th className="px-3 py-3 font-semibold">Time</th>
                      <th className="px-3 py-3 font-semibold">User</th>
                      <th className="px-3 py-3 font-semibold">IP Address</th>
                      <th className="px-3 py-3 font-semibold">Device</th>
                      <th className="px-3 py-3 font-semibold">Panel / Option</th>
                      <th className="px-3 py-3 font-semibold">Action</th>
                      <th className="px-3 py-3 font-semibold">Lead</th>
                      <th className="px-3 py-3 font-semibold">Detail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr
                        key={r.id}
                        className="border-t border-slate-100 hover:bg-slate-50"
                      >
                        <td className="px-3 py-3 whitespace-nowrap">
                          <Link
                            href={pageHref("/admin/activity-log", baseParams, {
                              view: r.id,
                              page: String(safePage),
                            })}
                            className="font-semibold text-blue-600 hover:underline"
                            title="View full log entry"
                          >
                            {fmtDhakaDateTime(r.created_at)}
                          </Link>
                        </td>
                        <td className="px-3 py-3">
                          <span className="font-semibold text-slate-900">
                            {r.username ?? "—"}
                          </span>
                          <div className="text-xs text-slate-500">
                            {r.user_role
                              ? ROLE_LABELS[r.user_role] ?? r.user_role
                              : "—"}
                          </div>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          {r.ip_address ?? "—"}
                        </td>
                        <td className="px-3 py-3">{deviceLabel(r)}</td>
                        <td className="px-3 py-3">{r.panel ?? "—"}</td>
                        <td className="px-3 py-3">
                          <Pill tone="blue">{actionLabel(r.action)}</Pill>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          {r.lead_id ? (
                            <Link
                              href={`/leads/${r.lead_id}`}
                              className="font-semibold text-blue-600 hover:underline"
                            >
                              {r.lead_mobile ?? "—"}
                            </Link>
                          ) : (
                            (r.lead_mobile ?? "—")
                          )}
                        </td>
                        <td className="px-3 py-3 max-w-[280px]">
                          <span className="block truncate" title={r.detail ?? ""}>
                            {r.detail ?? "—"}
                          </span>
                          <Link
                            href={pageHref("/admin/activity-log", baseParams, {
                              view: r.id,
                              page: String(safePage),
                            })}
                            className="text-xs font-semibold text-blue-600 hover:underline"
                          >
                            View
                          </Link>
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
                  href={pageHref("/admin/activity-log", baseParams, {
                    page: String(safePage - 1),
                    view: viewId || undefined,
                  })}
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
                  href={pageHref("/admin/activity-log", baseParams, {
                    page: String(safePage + 1),
                    view: viewId || undefined,
                  })}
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
        </>
      )}
    </div>
  );
}
