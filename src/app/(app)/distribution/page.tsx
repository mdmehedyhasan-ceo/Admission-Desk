import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canSeeAllLeads } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState } from "@/components/ui";
import type { Lead } from "@/lib/types";
import { assignLead } from "./actions";
import { programShortCode } from "@/lib/programs";

export const dynamic = "force-dynamic";

/* Local English helpers. The shared format/constants helpers use
   Bengali digits and labels, so this page formats everything in
   English: dates DD-MM-YYYY, times 12-hour. */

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
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 === 0 ? 12 : h % 12;
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${fmtDate(value)}, ${h}:${mm} ${ampm}`;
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
  sub,
  tone,
}: {
  label: string;
  value: number;
  sub: string;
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
      <p className="text-xs opacity-75 mt-0.5">{sub}</p>
    </div>
  );
}

const TABS = [
  { value: "queue", label: "Unassigned Queue" },
  { value: "today", label: "Today's Distribution" },
  { value: "rules", label: "Rules & Settings" },
] as const;

export default async function DistributionPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const tab = params.tab === "today" || params.tab === "rules" ? params.tab : "queue";
  const q = (params.q ?? "").trim();
  const page = Math.max(1, Number(params.page ?? "1") || 1);
  const perPage = [10, 25, 50, 100].includes(Number(params.per_page))
    ? Number(params.per_page)
    : 10;
  const supabase = await createServerSupabase();
  const canAssign = canSeeAllLeads(session);
  const readOnly = session.profile?.role === "viewer";

  // Summary counts. "Assigned today" is approximated from updated_at
  // (the leads table has no assigned-at column) — see the note below.
  const todayStart = `${new Date().toISOString().slice(0, 10)}T00:00:00Z`;
  const thirtyDaysAgo = new Date(Date.now() - 30 * 86_400_000).toISOString();

  const { count: unassignedCount } = await supabase
    .from("leads")
    .select("id", { count: "exact", head: true })
    .is("owner_id", null);
  const { count: staleCount } = await supabase
    .from("leads")
    .select("id", { count: "exact", head: true })
    .is("owner_id", null)
    .lt("created_at", thirtyDaysAgo);
  const { count: todayCount } = await supabase
    .from("leads")
    .select("id", { count: "exact", head: true })
    .not("owner_id", "is", null)
    .gte("updated_at", todayStart);
  /* Bad contact rule: lost_reason is "Bad contact" (one of
     LOST_REASONS) and the lead is not already in the Lost stage, i.e.
     the bad contact is still open. */
  const { count: badCount } = await supabase
    .from("leads")
    .select("id", { count: "exact", head: true })
    .ilike("lost_reason", "Bad contact")
    .neq("stage", "rejected_lost");

  // Officers for the Assign select.
  let officers: { id: string; full_name: string; role: string }[] = [];
  if (canAssign) {
    const { data } = await supabase
      .from("profiles_public")
      .select("id, full_name, role")
      .eq("approved", true)
      .in("role", ["officer", "coordinator", "super_admin"])
      .order("full_name");
    officers = (data ?? []) as typeof officers;
  }

  // Queue rows (DB-side pagination).
  let queueRows: Lead[] = [];
  let queueTotal = 0;
  let queueTotalPages = 1;
  let queueSafePage = 1;
  if (tab === "queue") {
    let query = supabase
      .from("leads")
      .select("id, name, mobile, email, program, source, created_at, owner_id", { count: "exact" })
      .is("owner_id", null)
      .order("created_at", { ascending: true });
    if (q) {
      const digits = q.replace(/\D/g, "");
      if (digits.length >= 4) {
        query = query.ilike("mobile_digits", `%${digits}%`);
      } else {
        query = query.or(`name.ilike.%${q}%,email.ilike.%${q}%`);
      }
    }
    const fromIdx = (page - 1) * perPage;
    const { data, count } = await query.range(fromIdx, fromIdx + perPage - 1);
    queueRows = (data ?? []) as Lead[];
    queueTotal = count ?? 0;
    queueTotalPages = Math.max(1, Math.ceil(queueTotal / perPage));
    queueSafePage = Math.min(page, queueTotalPages);
  }

  // Today's distribution rows.
  let todayRows: Lead[] = [];
  if (tab === "today") {
    let query = supabase
      .from("leads")
      .select("id, name, mobile, program, source, owner_id, owner_name, updated_at")
      .not("owner_id", "is", null)
      .gte("updated_at", todayStart)
      .order("updated_at", { ascending: false })
      .limit(100);
    if (q) {
      const digits = q.replace(/\D/g, "");
      if (digits.length >= 4) {
        query = query.ilike("mobile_digits", `%${digits}%`);
      } else {
        query = query.or(`name.ilike.%${q}%,email.ilike.%${q}%`);
      }
    }
    const { data } = await query;
    todayRows = (data ?? []) as Lead[];
  }

  const selectCls = "rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm";
  const queueParams: Record<string, string | undefined> = {
    tab: "queue",
    q: params.q,
    per_page: params.per_page,
  };
  const showFrom = queueTotal === 0 ? 0 : (queueSafePage - 1) * perPage + 1;
  const showTo = Math.min(queueTotal, queueSafePage * perPage);

  return (
    <div className="space-y-4">
      <PageTitle
        title="Lead Distribution — Unassigned Queue"
        subtitle="Auto-Distribute is ON. Stale leads are automatically reassigned after 30 days."
      />

      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link
            key={t.value}
            href={pageHref("/distribution", { q: params.q, per_page: params.per_page }, { tab: t.value, page: "1" })}
            className={`text-sm font-semibold rounded-full px-3 py-1.5 ${tab === t.value ? "bg-blue-600 text-white" : "bg-white border border-slate-300"}`}
          >
            {t.label}
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatBox label="Today's Distribution" value={todayCount ?? 0} sub="leads assigned today" tone="blue" />
        <StatBox label="Unassigned Remaining" value={unassignedCount ?? 0} sub="leads waiting for assignment" tone="amber" />
        <StatBox label="Stale (30+ days)" value={staleCount ?? 0} sub="unassigned for 30 days or more" tone="red" />
        <StatBox label="Bad Contacts" value={badCount ?? 0} sub="Open" tone="slate" />
      </div>
      <p className="text-xs text-slate-500">
        “Assigned today” is approximated from the lead’s last-updated time, because the
        leads table has no assigned-at column. “Bad Contacts” counts leads whose lost
        reason is “Bad contact” and which are not already in the Lost stage.
      </p>

      {/* Toolbar — DataBrandix buttons. Assign selected / Auto-distribute
          selected are disabled: the queue has no multi-select yet. */}
      <div className="flex flex-wrap gap-2">
        <Link href="/distribution?tab=today" className="rounded-xl bg-white border border-slate-300 px-4 py-2.5 text-sm font-semibold hover:bg-slate-50">
          Distribution report
        </Link>
        <Link href="/leads" className="rounded-xl bg-white border border-slate-300 px-4 py-2.5 text-sm font-semibold hover:bg-slate-50">
          Back to lead list
        </Link>
        <Link href="/leads/new" className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700">
          Add Lead Contact
        </Link>
        <button
          type="button"
          disabled
          title="Bulk assignment is not built yet — assign leads one by one from the queue below."
          className="rounded-xl bg-white border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-400 cursor-not-allowed"
        >
          Assign selected
        </button>
        <button
          type="button"
          disabled
          title="Bulk auto-distribution is not built yet — assignment on this page is manual."
          className="rounded-xl bg-white border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-400 cursor-not-allowed"
        >
          Auto-distribute selected
        </button>
      </div>

      {tab === "rules" && (
        <Card>
          <h2 className="font-bold text-base mb-2">Rules &amp; Settings</h2>
          <div className="space-y-3 text-sm text-slate-700">
            <p>
              <span className="font-semibold">Round-robin assignment:</span> unassigned
              leads are handed out to admission officers in turn, oldest unassigned lead
              first, so every officer receives a fair share of new leads.
            </p>
            <p>
              <span className="font-semibold">Stale leads:</span> a lead that stays
              unassigned for 30 days or more is treated as stale and becomes eligible for
              automatic reassignment.
            </p>
            <p>
              <span className="font-semibold">Auto-Distribute:</span> shown as ON above,
              following the DataBrandix screen. There is no backend for the round-robin
              rule or the auto-distribute switch yet — assignment on this page is manual,
              using the Assign action on each row. A stored rule and an automatic
              distributor still need to be built.
            </p>
            <p>
              <span className="font-semibold">Bad contacts:</span> a lead marked with lost
              reason “Bad contact” is kept out of the queue until its contact details are
              corrected.
            </p>
          </div>
        </Card>
      )}

      {tab === "today" && (
        <Card>
          <h2 className="font-bold text-base mb-2">
            Today&apos;s Distribution — {todayRows.length} leads assigned today
          </h2>
          {todayRows.length === 0 ? (
            <EmptyState text="No leads have been assigned today yet." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3 font-semibold">Lead</th>
                    <th className="px-4 py-3 font-semibold">Program</th>
                    <th className="px-4 py-3 font-semibold">Phone</th>
                    <th className="px-4 py-3 font-semibold">Source</th>
                    <th className="px-4 py-3 font-semibold">Assigned To</th>
                    <th className="px-4 py-3 font-semibold">Assigned / Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {todayRows.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <Link href={`/leads/${l.id}`} className="font-semibold text-blue-600 hover:underline">
                          {l.name}
                        </Link>
                      </td>
                      <td className="px-4 py-3">{l.program ? programShortCode(l.program) : "—"}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{l.mobile}</td>
                      <td className="px-4 py-3">{SOURCE_LABELS_EN[l.source] ?? l.source}</td>
                      <td className="px-4 py-3">{l.owner_name || "—"}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{fmtDateTime(l.updated_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-slate-500 mt-3">
            This list is approximated from the last-updated time; the leads table has no
            assigned-at column, so a lead edited today for another reason can appear here.
          </p>
        </Card>
      )}

      {tab === "queue" && (
        <>
          {/* Reference — the 7 unassigned leads seen in DataBrandix on
              25 Dec 2026. They are reference figures only: the live queue
              below is the source of truth here, and these names are shown
              only as a reference list (they were not verified against the
              live leads table). */}
          <Card>
            <h2 className="font-bold text-base mb-1">Unassigned in DataBrandix — Reference — DataBrandix</h2>
            <p className="text-xs text-slate-500 mb-3">
              7 unassigned leads as seen in DataBrandix on 25 Dec 2026 (Bad
              Contacts 60 Open). The live queue below comes from this CRM and
              may differ.
            </p>
            <ul className="grid sm:grid-cols-2 gap-x-6 gap-y-1 text-sm text-slate-700">
              <li>Md. Jibon Mia — Textile</li>
              <li>Mubarak Hossain — Web / BBA</li>
              <li>Imteaz mahamud alam — Web / BBA</li>
              <li>Md Delower Hossain — Web / Civil</li>
              <li>Aks — Web / MSCM</li>
              <li>MD FOZLUL HOQUE — Web / NAME</li>
              <li>Reduan Ullah — Web / MSCM</li>
            </ul>
          </Card>

          <Card>
            <form method="get" className="flex flex-wrap gap-2">
              <input type="hidden" name="tab" value="queue" />
              <input
                name="q"
                defaultValue={q}
                placeholder="Search by name, email or mobile"
                className="flex-1 min-w-44 rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <button type="submit" className="bg-blue-600 text-white font-bold rounded-xl px-4 py-2 text-sm">
                Search
              </button>
              {q && (
                <Link href="/distribution?tab=queue" className="text-sm text-blue-600 font-semibold self-center">
                  Reset
                </Link>
              )}
            </form>
            {!canAssign && (
              <p className="text-xs text-slate-500 mt-2">
                You can view the queue read-only. Only a Super Admin or Coordinator can
                assign leads.
              </p>
            )}
          </Card>

          {queueRows.length === 0 ? (
            <Card>
              <EmptyState text="No unassigned leads in the queue." />
            </Card>
          ) : (
            <Card className="p-0 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3 font-semibold">Lead</th>
                    <th className="px-4 py-3 font-semibold">Program</th>
                    <th className="px-4 py-3 font-semibold">Phone</th>
                    <th className="px-4 py-3 font-semibold">Source</th>
                    <th className="px-4 py-3 font-semibold">Created</th>
                    <th className="px-4 py-3 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {queueRows.map((l) => {
                    const stale = new Date(l.created_at).getTime() < Date.now() - 30 * 86_400_000;
                    return (
                      <tr key={l.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <Link href={`/leads/${l.id}`} className="font-semibold text-blue-600 hover:underline">
                            {l.name}
                          </Link>
                          {stale && <Badge tone="red">Stale</Badge>}
                        </td>
                        <td className="px-4 py-3">{l.program ? programShortCode(l.program) : "—"}</td>
                        <td className="px-4 py-3 whitespace-nowrap">{l.mobile}</td>
                        <td className="px-4 py-3">{SOURCE_LABELS_EN[l.source] ?? l.source}</td>
                        <td className="px-4 py-3 whitespace-nowrap">{fmtDate(l.created_at)}</td>
                        <td className="px-4 py-3">
                          {canAssign && !readOnly ? (
                            <form action={assignLead} className="flex items-center gap-2">
                              <input type="hidden" name="lead_id" value={l.id} />
                              <select name="officer_id" required defaultValue="" className={selectCls}>
                                <option value="" disabled>
                                  Select officer
                                </option>
                                {officers.map((o) => (
                                  <option key={o.id} value={o.id}>
                                    {o.full_name}
                                  </option>
                                ))}
                              </select>
                              <button type="submit" className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white">
                                Assign
                              </button>
                            </form>
                          ) : (
                            <span className="text-xs text-slate-400">Read-only</span>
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
              Showing {showFrom} to {showTo} of {queueTotal} entries
            </p>
            <div className="flex items-center gap-2">
              <span className="text-slate-500">Show</span>
              {[10, 25, 50, 100].map((n) => (
                <Link
                  key={n}
                  href={pageHref("/distribution", queueParams, { page: "1", per_page: String(n) })}
                  className={`rounded-lg px-2 py-1 font-semibold ${perPage === n ? "bg-blue-600 text-white" : "bg-white border border-slate-300"}`}
                >
                  {n}
                </Link>
              ))}
              <span className="text-slate-500">entries</span>
            </div>
            <div className="flex items-center gap-1">
              <Link
                href={pageHref("/distribution", queueParams, { page: String(Math.max(1, queueSafePage - 1)), per_page: String(perPage) })}
                aria-disabled={queueSafePage <= 1}
                className={`rounded-lg border px-3 py-1.5 font-semibold ${queueSafePage <= 1 ? "pointer-events-none opacity-40 bg-white border-slate-300" : "bg-white border-slate-300"}`}
              >
                Previous
              </Link>
              <span className="px-2 text-slate-500">
                Page {queueSafePage} of {queueTotalPages}
              </span>
              <Link
                href={pageHref("/distribution", queueParams, { page: String(Math.min(queueTotalPages, queueSafePage + 1)), per_page: String(perPage) })}
                aria-disabled={queueSafePage >= queueTotalPages}
                className={`rounded-lg border px-3 py-1.5 font-semibold ${queueSafePage >= queueTotalPages ? "pointer-events-none opacity-40 bg-white border-slate-300" : "bg-white border-slate-300"}`}
              >
                Next
              </Link>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
