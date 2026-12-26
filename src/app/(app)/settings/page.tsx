import Link from "next/link";
import { requireUser, canWrite } from "@/lib/auth";
import { PageTitle, Card, EmptyState } from "@/components/ui";
import { SOURCES } from "@/lib/constants";
import { btnBlue, btnGhostSmall } from "../support-desk/en-format";

export const dynamic = "force-dynamic";

const TABS = [
  { value: "lead-source", label: "Lead Source" },
  { value: "round-robin", label: "Round Robin" },
  { value: "admission-policies", label: "Admission Policies" },
  { value: "incentive-periods", label: "Incentive Periods" },
  { value: "career-university", label: "Career & University" },
  { value: "campus-office-program", label: "Campus, Office & Program" },
  { value: "officer-profile", label: "Officer Profile" },
] as const;

// Lead sources as shown in the reference system.
const LEAD_SOURCES = ["Web", "Phone", "Email", "Referral", "Walk-in", "Facebook", "WhatsApp"];

// Source mapping (Lead Source → Source Category). The SOURCES constant in
// this app only stores five values (web, facebook, referral, walk_in,
// phone); Email and WhatsApp have no stored value, so they map to
// themselves here as display categories.
const SOURCE_MAPPING: { source: string; category: string }[] = [
  ...SOURCES.map((s) => ({ source: s.label, category: s.label })),
  { source: "Email", category: "Email" },
  { source: "WhatsApp", category: "WhatsApp" },
];

const LEAD_ADMIN_LINKS = [
  { href: "/lead-admin/sources", label: "Lead Sources", note: "Sources + Source Mapping" },
  { href: "/lead-admin/custom-fields", label: "Manage Custom Fields", note: "Extra fields on leads" },
  { href: "/lead-admin/labels", label: "Lead Labels", note: "Coloured lead tags" },
  { href: "/lead-admin/import", label: "Lead Import", note: "CSV upload & preview" },
  { href: "/lead-admin/duplicates", label: "Lead Duplicates", note: "Same mobile / email" },
  { href: "/hr/departments", label: "Departments", note: "HR departments" },
] as const;

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const tab = (params.tab ?? "lead-source") as (typeof TABS)[number]["value"];
  const showAdd = params.add === "1";
  const writable = canWrite(session);

  return (
    <div className="space-y-4">
      <PageTitle title="Lead Setting" subtitle="Admission lead settings." />

      <Card>
        <h2 className="font-bold mb-2">Lead Admin</h2>
        <p className="text-sm text-slate-600 mb-3">
          The working lead-admin pages. The Lead Source tab below is the
          reference view; sources are managed from Lead Sources.
        </p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {LEAD_ADMIN_LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="rounded-xl border border-slate-200 px-3 py-2.5 hover:border-blue-300 hover:bg-blue-50/50"
            >
              <span className="block text-sm font-semibold text-blue-700">{l.label}</span>
              <span className="block text-xs text-slate-500 mt-0.5">{l.note}</span>
            </Link>
          ))}
        </div>
      </Card>

      <Card>
        <div className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <Link
              key={t.value}
              href={`/settings?tab=${t.value}`}
              className={`text-sm font-semibold rounded-full px-3 py-1.5 ${tab === t.value ? "bg-blue-600 text-white" : "bg-slate-100"}`}
            >
              {t.label}
            </Link>
          ))}
        </div>
      </Card>

      {tab !== "lead-source" ? (
        <Card>
          <EmptyState text={`${TABS.find((t) => t.value === tab)?.label ?? "This section"} is not set up yet.`} />
          <p className="text-center text-xs text-slate-500 pb-4">
            No settings are stored for this section yet — there is no table for it in the database.
          </p>
        </Card>
      ) : (
        <>
          {showAdd && writable && (
            <Card>
              <h2 className="font-bold mb-2">Add Lead Source</h2>
              <p className="text-sm text-slate-600">
                Lead sources cannot be added yet. Sources are fixed in the system — there is no lead-source table in the
                database, so a new source has nowhere to be stored. The seven sources below are the full list.
              </p>
              <Link href="/settings?tab=lead-source" className="inline-block mt-3 text-sm font-semibold text-blue-600">Close</Link>
            </Card>
          )}

          <Card>
            <div className="flex items-start justify-between gap-2 mb-3">
              <h2 className="font-bold">Lead Sources</h2>
              {writable && (
                <Link href="/settings?tab=lead-source&add=1" className={btnBlue}>Add Lead Source</Link>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-slate-500 border-b">
                    <th className="py-2 pr-2 font-semibold">Source</th>
                    <th className="py-2 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {LEAD_SOURCES.map((s) => (
                    <tr key={s} className="border-b last:border-0">
                      <td className="py-2.5 pr-2 font-semibold">{s}</td>
                      <td className="py-2.5">
                        <span className="flex gap-2">
                          <button type="button" disabled title="Lead sources are fixed in the system" className={`${btnGhostSmall} opacity-50 cursor-not-allowed`}>Edit</button>
                          <button type="button" disabled title="Lead sources are fixed in the system" className={`${btnGhostSmall} opacity-50 cursor-not-allowed`}>Delete</button>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-slate-500 mt-3">
              Lead sources are fixed in the system — there is no lead-source table, so Edit and Delete are unavailable.
            </p>
          </Card>

          <Card>
            <h2 className="font-bold mb-3">Source Mapping (Lead Source → Source Category)</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-slate-500 border-b">
                    <th className="py-2 pr-2 font-semibold">Lead Source</th>
                    <th className="py-2 font-semibold">Source Category</th>
                  </tr>
                </thead>
                <tbody>
                  {SOURCE_MAPPING.map((m) => (
                    <tr key={m.source} className="border-b last:border-0">
                      <td className="py-2.5 pr-2">{m.source}</td>
                      <td className="py-2.5">{m.category}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-slate-500 mt-3">
              Email and WhatsApp have no stored source value in the leads table (it only allows web, facebook, referral,
              walk-in and phone), so they map to themselves here as display categories only.
            </p>
          </Card>
        </>
      )}
    </div>
  );
}
