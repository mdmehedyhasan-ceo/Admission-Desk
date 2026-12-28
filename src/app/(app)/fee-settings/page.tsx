import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, inputCls, labelCls, btnPrimary, btnGhost } from "@/components/ui";
import {
  createPolicy,
  updatePolicy,
  setPolicyStatus,
  clonePolicy,
  deletePolicy,
  createRate,
  deleteRate,
} from "./actions";
import { programShortCode } from "@/lib/programs";

export const dynamic = "force-dynamic";

/* ------------------------------------------------------------------ */
/* Fee Settings (page title "Fee Policies") — DataBrandix spec.         */
/* English only. Fee Policies + Program Rates tabs read/write the      */
/* fee_policies / fee_rates tables                                     */
/* (supabase/migrations/20261226-fullaccess-kpi-fees.sql — proposal    */
/* only, not run yet, so the tables may not exist in the live database */
/* and the page then shows honest empty states).                       */
/* Deferred tabs (no data model in this package): Category & Sister,   */
/* Waivers, PDF Content, Documents Library.                            */
/* ------------------------------------------------------------------ */

const TABS = [
  { value: "fee-policies", label: "Fee Policies" },
  { value: "program-rates", label: "Program Rates" },
  { value: "category-sister", label: "Category & Sister" },
  { value: "waivers", label: "Waivers" },
  { value: "pdf-content", label: "PDF Content" },
  { value: "documents", label: "Documents Library" },
] as const;

type TabValue = (typeof TABS)[number]["value"];

const DEFERRED_NOTE: Partial<Record<TabValue, string>> = {
  "category-sister":
    "Category and sister-concern rates are not set up yet — there is no category or sister-concern table in this package.",
  waivers:
    "Waiver rules are not set up yet — there is no waiver table in this package. Waiver amounts live on each program rate instead.",
  "pdf-content":
    "PDF content is not set up yet — there is no fee PDF content table in this package.",
  documents:
    "The documents library is not set up yet — there is no fee document table in this package.",
};

interface FeePolicy {
  id: string;
  name: string;
  semester: string;
  year: number;
  valid_from: string;
  valid_to: string | null;
  status: string;
}

interface FeeRate {
  id: string;
  policy_id: string;
  program: string;
  level: string;
  admission_fee: number;
  waiver: number;
  registration_fee: number;
  per_credit_fee: number;
}

function fmtDate(d: string): string {
  const dt = new Date(`${d}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return d;
  return dt.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function money(n: number): string {
  return `৳${Number(n).toLocaleString("en-US")}`;
}

export default async function FeeSettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const tab = (TABS.some((t) => t.value === params.tab) ? params.tab : "fee-policies") as TabValue;
  const q = (params.q ?? "").trim().toLowerCase();
  const status = params.status ?? "";
  const semester = params.semester ?? "";
  const year = params.year ?? "";
  const showAdd = params.add === "1";
  const editId = params.edit ?? "";
  const selectedPolicyId = params.policy ?? "";
  const writable = canWrite(session);
  const supabase = await createServerSupabase();

  const { data: policiesData, error: policiesError } = await supabase
    .from("fee_policies")
    .select("*")
    .order("year", { ascending: false })
    .order("name");
  const policies = (policiesData ?? []) as FeePolicy[];
  const tableMissing = !!policiesError;

  // Rate counts per policy (for the policy cards).
  const { data: allRatesData } = await supabase
    .from("fee_rates")
    .select("id, policy_id");
  const rateCount = new Map<string, number>();
  for (const r of (allRatesData ?? []) as { id: string; policy_id: string }[]) {
    rateCount.set(r.policy_id, (rateCount.get(r.policy_id) ?? 0) + 1);
  }

  let cards = policies;
  if (q) cards = cards.filter((p) => p.name.toLowerCase().includes(q));
  if (status) cards = cards.filter((p) => p.status.toLowerCase() === status.toLowerCase());
  if (semester) cards = cards.filter((p) => p.semester === semester);
  if (year) cards = cards.filter((p) => String(p.year) === year);

  const editPolicy = editId ? policies.find((p) => p.id === editId) : undefined;

  // Program Rates tab data.
  const activePolicyId =
    selectedPolicyId && policies.some((p) => p.id === selectedPolicyId)
      ? selectedPolicyId
      : (policies[0]?.id ?? "");
  const { data: ratesData } = activePolicyId
    ? await supabase
        .from("fee_rates")
        .select("*")
        .eq("policy_id", activePolicyId)
        .order("program")
    : { data: null };
  const rates = (ratesData ?? []) as FeeRate[];
  const activePolicy = policies.find((p) => p.id === activePolicyId);

  const tabQs = (t: string) => `/fee-settings?tab=${t}`;
  const keepQs = (overrides: Record<string, string>) => {
    const sp = new URLSearchParams();
    sp.set("tab", tab);
    if (params.q) sp.set("q", params.q);
    if (status) sp.set("status", status);
    if (semester) sp.set("semester", semester);
    if (year) sp.set("year", year);
    if (selectedPolicyId) sp.set("policy", selectedPolicyId);
    for (const [k, v] of Object.entries(overrides)) {
      if (v) sp.set(k, v);
      else sp.delete(k);
    }
    return `/fee-settings?${sp.toString()}`;
  };

  return (
    <div className="space-y-4">
      <PageTitle
        title="Fee Policies"
        subtitle="Admission fee policies and program rates for each semester."
        action={
          <span className="flex gap-2">
            {writable && tab === "fee-policies" && (
              <Link href={keepQs({ add: "1" })} className={btnPrimary}>
                Add New Policy
              </Link>
            )}
            <Link href="/settings" className={btnPrimary}>
              Settings
            </Link>
          </span>
        }
      />

      {tableMissing && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm p-4">
          The fee tables have not been set up in the database yet (migration
          20261226-fullaccess-kpi-fees.sql is proposal-only and not run). No
          fee policies or rates can be stored until the migration runs.
        </div>
      )}

      <Card>
        <div className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <Link
              key={t.value}
              href={tabQs(t.value)}
              className={`text-sm font-semibold rounded-full px-3 py-1.5 ${tab === t.value ? "bg-blue-600 text-white" : "bg-slate-100"}`}
            >
              {t.label}
            </Link>
          ))}
        </div>
      </Card>

      {tab !== "fee-policies" && tab !== "program-rates" ? (
        <Card>
          <EmptyState text={`${TABS.find((t) => t.value === tab)?.label ?? "This section"} is not set up yet.`} />
          <p className="text-center text-xs text-slate-500 pb-4">
            {DEFERRED_NOTE[tab]}
          </p>
        </Card>
      ) : tab === "program-rates" ? (
        <>
          <Card>
            <form method="get" className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="tab" value="program-rates" />
              <div>
                <label htmlFor="policy" className={labelCls}>
                  Fee Policy
                </label>
                <select id="policy" name="policy" defaultValue={activePolicyId} className={inputCls}>
                  {policies.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.semester} {p.year})
                    </option>
                  ))}
                </select>
              </div>
              <button type="submit" className={btnGhost}>
                Show Rates
              </button>
            </form>
          </Card>

          {writable && activePolicy && (
            <Card>
              <h2 className="font-bold mb-2">Add Program Rate — {activePolicy.name}</h2>
              <form action={createRate} className="flex flex-wrap items-end gap-3">
                <input type="hidden" name="policy_id" value={activePolicy.id} />
                <div>
                  <label htmlFor="rate-program" className={labelCls}>
                    Program
                  </label>
                  <input id="rate-program" name="program" type="text" className={inputCls} placeholder="e.g. BSc in CSE" required />
                </div>
                <div>
                  <label htmlFor="rate-level" className={labelCls}>
                    Level
                  </label>
                  <select id="rate-level" name="level" className={inputCls}>
                    <option value="Undergraduate">Undergraduate</option>
                    <option value="Postgraduate">Postgraduate</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="rate-admission" className={labelCls}>
                    Admission Fee (৳)
                  </label>
                  <input id="rate-admission" name="admission_fee" type="number" min="0" step="1" defaultValue="0" className={inputCls} />
                </div>
                <div>
                  <label htmlFor="rate-waiver" className={labelCls}>
                    Waiver (৳)
                  </label>
                  <input id="rate-waiver" name="waiver" type="number" min="0" step="1" defaultValue="0" className={inputCls} />
                </div>
                <div>
                  <label htmlFor="rate-registration" className={labelCls}>
                    Registration Fee (৳)
                  </label>
                  <input id="rate-registration" name="registration_fee" type="number" min="0" step="1" defaultValue="0" className={inputCls} />
                </div>
                <div>
                  <label htmlFor="rate-per-credit" className={labelCls}>
                    Per-Credit Fee (৳)
                  </label>
                  <input id="rate-per-credit" name="per_credit_fee" type="number" min="0" step="1" defaultValue="0" className={inputCls} />
                </div>
                <button type="submit" className={btnPrimary}>
                  Add Rate
                </button>
              </form>
            </Card>
          )}

          <Card>
            <h2 className="font-bold mb-2">
              Program Rates{activePolicy ? ` — ${activePolicy.name}` : ""}
            </h2>
            {rates.length === 0 ? (
              <EmptyState
                text={
                  tableMissing
                    ? "No program rates found — the fee tables have not been set up yet."
                    : activePolicy
                      ? `No program rates saved for ${activePolicy.name} yet.`
                      : "No fee policy exists yet — add a policy first."
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[760px]">
                  <thead>
                    <tr className="text-left text-slate-500 border-b">
                      <th className="py-2 pr-2">#</th>
                      <th className="py-2 pr-2">Program</th>
                      <th className="py-2 pr-2">Level</th>
                      <th className="py-2 pr-2">Admission Fee</th>
                      <th className="py-2 pr-2">Waiver</th>
                      <th className="py-2 pr-2">Registration Fee</th>
                      <th className="py-2 pr-2">Per-Credit Fee</th>
                      {writable && <th className="py-2 text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {rates.map((r, i) => (
                      <tr key={r.id} className="border-b last:border-0">
                        <td className="py-2 pr-2">{i + 1}</td>
                        <td className="py-2 pr-2 font-semibold">{r.program ? programShortCode(r.program) : "—"}</td>
                        <td className="py-2 pr-2">{r.level}</td>
                        <td className="py-2 pr-2">{money(r.admission_fee)}</td>
                        <td className="py-2 pr-2">{money(r.waiver)}</td>
                        <td className="py-2 pr-2">{money(r.registration_fee)}</td>
                        <td className="py-2 pr-2">{money(r.per_credit_fee)}</td>
                        {writable && (
                          <td className="py-2 text-right">
                            <form action={deleteRate} className="inline">
                              <input type="hidden" name="rate_id" value={r.id} />
                              <button type="submit" className="text-red-600 font-semibold">
                                Delete
                              </button>
                            </form>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      ) : (
        <>
          {(showAdd || editPolicy) && writable && (
            <Card>
              <h2 className="font-bold mb-2">
                {editPolicy ? `Edit Policy — ${editPolicy.name}` : "Add New Policy"}
              </h2>
              <form action={editPolicy ? updatePolicy : createPolicy} className="flex flex-wrap items-end gap-3">
                {editPolicy && <input type="hidden" name="policy_id" value={editPolicy.id} />}
                <div>
                  <label htmlFor="pol-name" className={labelCls}>
                    Policy Name
                  </label>
                  <input
                    id="pol-name"
                    name="name"
                    type="text"
                    className={inputCls}
                    placeholder="e.g. Spring-2027 Bi-Semester"
                    defaultValue={editPolicy?.name ?? ""}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="pol-semester" className={labelCls}>
                    Semester
                  </label>
                  <select id="pol-semester" name="semester" defaultValue={editPolicy?.semester ?? "Spring"} className={inputCls}>
                    <option value="Spring">Spring</option>
                    <option value="Summer">Summer</option>
                    <option value="Fall">Fall</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="pol-year" className={labelCls}>
                    Year
                  </label>
                  <input id="pol-year" name="year" type="number" min="2000" max="2100" defaultValue={editPolicy?.year ?? new Date().getFullYear()} className={inputCls} />
                </div>
                <div>
                  <label htmlFor="pol-from" className={labelCls}>
                    Effective From
                  </label>
                  <input id="pol-from" name="valid_from" type="date" defaultValue={editPolicy?.valid_from ?? ""} className={inputCls} required />
                </div>
                <div>
                  <label htmlFor="pol-to" className={labelCls}>
                    Effective To (leave blank for open-ended)
                  </label>
                  <input id="pol-to" name="valid_to" type="date" defaultValue={editPolicy?.valid_to ?? ""} className={inputCls} />
                </div>
                {editPolicy && (
                  <div>
                    <label htmlFor="pol-status" className={labelCls}>
                      Status
                    </label>
                    <select id="pol-status" name="status" defaultValue={editPolicy.status} className={inputCls}>
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                  </div>
                )}
                <button type="submit" className={btnPrimary}>
                  {editPolicy ? "Save Changes" : "Create Policy"}
                </button>
                <Link href={keepQs({ add: "", edit: "" })} className={btnGhost}>
                  Cancel
                </Link>
              </form>
            </Card>
          )}

          <Card>
            <form method="get" className="flex flex-wrap gap-2">
              <input type="hidden" name="tab" value="fee-policies" />
              <input
                name="q"
                defaultValue={params.q ?? ""}
                placeholder="Search policies…"
                className="flex-1 min-w-48 rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <select name="status" defaultValue={status} className="rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm">
                <option value="">All Statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
              <select name="semester" defaultValue={semester} className="rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm">
                <option value="">All Semesters</option>
                <option value="Spring">Spring</option>
                <option value="Summer">Summer</option>
                <option value="Fall">Fall</option>
              </select>
              <select name="year" defaultValue={year} className="rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm">
                <option value="">All Years</option>
                <option value="2027">2027</option>
                <option value="2026">2026</option>
              </select>
              <button type="submit" className={btnPrimary}>
                Filter
              </button>
            </form>
          </Card>

          {cards.length === 0 ? (
            <Card>
              <EmptyState
                text={
                  tableMissing
                    ? "No fee policies found — the fee tables have not been set up yet."
                    : "No fee policies found"
                }
              />
            </Card>
          ) : (
            <div className="grid md:grid-cols-2 gap-3">
              {cards.map((p) => (
                <Card key={p.id}>
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-bold text-lg">{p.name}</h2>
                    <Badge tone={p.status === "Active" ? "green" : "slate"}>{p.status}</Badge>
                  </div>
                  <p className="text-sm text-slate-600 mt-2">
                    {rateCount.get(p.id) ?? 0} rates · {p.semester} {p.year}
                  </p>
                  <p className="text-sm text-slate-600">
                    {fmtDate(p.valid_from)} → {p.valid_to ? fmtDate(p.valid_to) : "Open-ended"}
                  </p>
                  {writable && (
                    <div className="flex flex-wrap gap-2 mt-4">
                      <Link href={keepQs({ edit: p.id })} className="text-sm font-semibold text-blue-600">
                        Edit
                      </Link>
                      <form action={clonePolicy} className="inline">
                        <input type="hidden" name="policy_id" value={p.id} />
                        <button type="submit" className="text-sm font-semibold text-blue-600">
                          Clone
                        </button>
                      </form>
                      <form action={setPolicyStatus} className="inline">
                        <input type="hidden" name="policy_id" value={p.id} />
                        <input type="hidden" name="status" value={p.status === "Active" ? "Inactive" : "Active"} />
                        <button type="submit" className="text-sm font-semibold text-blue-600">
                          {p.status === "Active" ? "Deactivate" : "Activate"}
                        </button>
                      </form>
                      <form action={deletePolicy} className="inline">
                        <input type="hidden" name="policy_id" value={p.id} />
                        <button type="submit" className="text-sm font-semibold text-red-600">
                          Delete
                        </button>
                      </form>
                      <Link
                        href={`/fee-settings?tab=program-rates&policy=${p.id}`}
                        className="text-sm font-semibold text-blue-600"
                      >
                        View Rates
                      </Link>
                    </div>
                  )}
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
