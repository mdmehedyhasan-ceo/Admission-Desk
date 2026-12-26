import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState } from "@/components/ui";
import { btnBlue, btnGhostSmall } from "../support-desk/en-format";

export const dynamic = "force-dynamic";

const TABS = [
  { value: "fee-policies", label: "Fee Policies" },
  { value: "program-rates", label: "Program Rates" },
  { value: "category-sister", label: "Category & Sister" },
  { value: "waivers", label: "Waivers" },
  { value: "pdf-content", label: "PDF Content" },
  { value: "documents", label: "Documents Library" },
] as const;

const POLICIES = [
  {
    name: "Spring-2027 Bi-Semester",
    rates: "13 rates",
    validity: "15-10-2026 → Open-ended",
    status: "Active",
  },
  {
    name: "Spring-2027 Tri-Semester",
    rates: "21 rates",
    validity: "15-10-2026 → Open-ended",
    status: "Active",
  },
];

export default async function FeeSettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const tab = (params.tab ?? "fee-policies") as (typeof TABS)[number]["value"];
  const q = (params.q ?? "").trim().toLowerCase();
  const status = params.status ?? "";
  const semester = params.semester ?? "";
  const year = params.year ?? "";
  const showAdd = params.add === "1";
  const writable = canWrite(session);
  const supabase = await createServerSupabase();

  // The policies table stores generic text policies (title/body), not fee
  // rates — count them only to show what actually exists.
  const { count: storedPolicies } = await supabase
    .from("policies")
    .select("id", { count: "exact", head: true });

  let cards = POLICIES;
  if (q) cards = cards.filter((p) => p.name.toLowerCase().includes(q));
  if (status) cards = cards.filter((p) => p.status.toLowerCase() === status);
  if (semester) cards = cards.filter((p) => p.name.toLowerCase().includes(semester.toLowerCase()));
  if (year) cards = cards.filter((p) => p.name.includes(year));

  const tabQs = (t: string) => {
    const sp = new URLSearchParams();
    sp.set("tab", t);
    return `/fee-settings?${sp.toString()}`;
  };
  const keepQs = (overrides: Record<string, string>) => {
    const sp = new URLSearchParams();
    sp.set("tab", tab);
    if (params.q) sp.set("q", params.q);
    if (status) sp.set("status", status);
    if (semester) sp.set("semester", semester);
    if (year) sp.set("year", year);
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
            {writable && (
              <Link href={keepQs({ add: "1" })} className={btnBlue}>Add New Policy</Link>
            )}
            <Link href="/settings" className={btnBlue}>Settings</Link>
          </span>
        }
      />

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

      {tab !== "fee-policies" ? (
        <Card>
          <EmptyState text={`${TABS.find((t) => t.value === tab)?.label ?? "This section"} is not set up yet.`} />
          <p className="text-center text-xs text-slate-500 pb-4">
            No data is stored for this section — there is no fee-rate, waiver or document table in the database yet.
          </p>
        </Card>
      ) : (
        <>
          {showAdd && writable && (
            <Card>
              <h2 className="font-bold mb-2">Add New Policy</h2>
              <p className="text-sm text-slate-600">
                A new fee policy cannot be saved yet. The policies table stores generic text policies (title and body) — it
                has no semester, rate list, validity or status fields, and there is no fee-rate table. Add a fee-rate table
                first, then this form can save a policy with its rates.
              </p>
              <Link href={keepQs({ add: "" })} className="inline-block mt-3 text-sm font-semibold text-blue-600">Close</Link>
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
              <button type="submit" className={btnBlue}>Filter</button>
            </form>
          </Card>

          {cards.length === 0 ? (
            <Card><EmptyState text="No fee policies found" /></Card>
          ) : (
            <div className="grid md:grid-cols-2 gap-3">
              {cards.map((p) => (
                <Card key={p.name}>
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-bold text-lg">{p.name}</h2>
                    <Badge tone="green">{p.status}</Badge>
                  </div>
                  <p className="text-sm text-slate-600 mt-2">{p.rates}</p>
                  <p className="text-sm text-slate-600">{p.validity}</p>
                  <div className="flex flex-wrap gap-2 mt-4">
                    <button type="button" disabled title="Fee-rate storage is not set up yet" className={`${btnGhostSmall} opacity-50 cursor-not-allowed`}>Edit</button>
                    <button type="button" disabled title="Fee-rate storage is not set up yet" className={`${btnGhostSmall} opacity-50 cursor-not-allowed`}>Clone</button>
                    <button type="button" disabled title="Fee-rate storage is not set up yet" className={`${btnGhostSmall} opacity-50 cursor-not-allowed`}>Deactivate</button>
                    <button type="button" disabled title="Fee-rate storage is not set up yet" className={`${btnGhostSmall} opacity-50 cursor-not-allowed`}>Delete</button>
                  </div>
                </Card>
              ))}
            </div>
          )}

          <p className="text-xs text-slate-500">
            Note: the two policy cards are the reference configuration from DataBrandix (Spring-2027 Bi-Semester with 13 rates
            and Tri-Semester with 21 rates). No fee-rate table exists in this system, so the rates themselves are not stored,
            editable or verifiable here, and Edit, Clone, Deactivate and Delete are unavailable. The policies table holds{" "}
            {storedPolicies ?? 0} generic text {storedPolicies === 1 ? "policy" : "policies"} — it does not store fee rates.
          </p>
        </>
      )}
    </div>
  );
}
