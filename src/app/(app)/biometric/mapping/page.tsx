import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, DataTableShell, EmptyState, Pill, inputCls, labelCls, btnPrimary, btnGhost } from "@/components/ui";
import { saveMapping, deleteMapping } from "../actions";
import { getEmployeeOptions } from "../employee-options";

export const dynamic = "force-dynamic";

/**
 * Employees Mapping — real page over biometric_mappings, joined in code
 * against the employee directory (or the profiles fallback, same pattern
 * as /hr/employees). Migration 20261226-fullaccess-hr-biometric.sql is
 * proposal-only. Records/UI only: no device sync exists, so "Fetch All
 * Biometric Data" cannot pull anything from a device.
 */
export default async function BiometricMappingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const isSuperAdmin = session.profile?.role === "super_admin";
  const params = await searchParams;
  const tab = params.tab === "configured" ? "configured" : params.tab === "not_configured" ? "not_configured" : "all";
  const q = (params.q ?? "").trim().toLowerCase();
  const supabase = await createServerSupabase();

  const { options: employees, directoryReady } = await getEmployeeOptions(supabase);
  const { data: mappings, error } = await supabase
    .from("biometric_mappings")
    .select("id, employee_name, employee_code, biometric_user_id, fingerprint_registered, status")
    .order("employee_name", { ascending: true })
    .limit(500);
  const tableMissing = Boolean(error);

  // Map by employee code (fall back to name) so each directory row can show
  // its mapping, or "Not Configured" when none exists yet.
  const byCode = new Map<string, NonNullable<typeof mappings>[number]>();
  const byName = new Map<string, NonNullable<typeof mappings>[number]>();
  for (const m of mappings ?? []) {
    if (m.employee_code) byCode.set(m.employee_code, m);
    byName.set(m.employee_name.toLowerCase(), m);
  }

  type Row = {
    key: string;
    name: string;
    code: string;
    status: string;
    mappingId: string | null;
    biometricUserId: string;
    fingerprintRegistered: boolean;
    mappingStatus: string;
  };
  let rows: Row[] = employees.map((e) => {
    const m = (e.code && byCode.get(e.code)) || byName.get(e.name.toLowerCase());
    return {
      key: e.code || e.name,
      name: e.name,
      code: e.code,
      status: e.status,
      mappingId: m?.id ?? null,
      biometricUserId: m?.biometric_user_id ?? "",
      fingerprintRegistered: m?.fingerprint_registered ?? false,
      mappingStatus: m?.status ?? "not_configured",
    };
  });
  // Mappings whose employee is not in the directory still show.
  const seen = new Set(rows.map((r) => r.key));
  for (const m of mappings ?? []) {
    const key = m.employee_code || m.employee_name;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({
      key,
      name: m.employee_name,
      code: m.employee_code ?? "",
      status: "Active",
      mappingId: m.id,
      biometricUserId: m.biometric_user_id,
      fingerprintRegistered: m.fingerprint_registered,
      mappingStatus: m.status,
    });
  }
  if (q) rows = rows.filter((r) => r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q));
  if (tab === "configured") rows = rows.filter((r) => r.mappingStatus === "configured");
  if (tab === "not_configured") rows = rows.filter((r) => r.mappingStatus !== "configured");

  const tabHref = (t: string) => {
    const sp = new URLSearchParams();
    sp.set("tab", t);
    if (q) sp.set("q", q);
    return `/biometric/mapping?${sp.toString()}`;
  };
  const configuredCount = rows.filter((r) => r.mappingStatus === "configured").length;

  return (
    <div className="space-y-4">
      <PageHeader title="Employees Mapping" breadcrumb="Biometric • Employees Mapping" />

      <Card>
        <h2 className="font-bold text-slate-900">How mapping works</h2>
        <p className="text-sm text-slate-600 mt-1">
          Map each employee to a Biometric User ID on the device so attendance punches can be matched to
          the right person. An employee is Configured once a Biometric User ID is set and a fingerprint is
          registered. Device sync is not connected — mappings are records only; nothing is pushed to or
          fetched from a device.
        </p>
        {!directoryReady && (
          <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3">
            The employee directory table does not exist yet (migration not run), so employees are listed
            from registered profiles for now.
          </p>
        )}
        {tableMissing && (
          <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3">
            The biometric_mappings table does not exist yet — run migration
            20261226-fullaccess-hr-biometric.sql to enable saving mappings.
          </p>
        )}
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            {(["all", "configured", "not_configured"] as const).map((t) => (
              <Link
                key={t}
                href={tabHref(t)}
                className={`text-sm font-semibold rounded-full px-3 py-1.5 ${tab === t ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700"}`}
              >
                {t === "all" ? "All Employees" : t === "configured" ? "Configured" : "Not Configured"}
              </Link>
            ))}
          </div>
          <form method="get" className="flex gap-2">
            <input type="hidden" name="tab" value={tab} />
            <input name="q" defaultValue={q} placeholder="Search employees" className={inputCls} />
            <button type="submit" className={btnPrimary}>Search</button>
          </form>
        </div>
        <p className="text-xs text-slate-500 mt-2">
          {configuredCount} of {rows.length} shown employee(s) configured. Tabs filter by mapping status;
          in DataBrandix the tabs were Active / Inactive / All Employees by employee status.
        </p>
      </Card>

      <DataTableShell>
        <table className="w-full min-w-[900px] text-left text-[13px]">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">Employee Details</th>
              <th className="px-3 py-3 font-semibold">Employee ID</th>
              <th className="px-3 py-3 font-semibold">Biometric User ID</th>
              <th className="px-3 py-3 font-semibold">Fingerprint</th>
              <th className="px-3 py-3 font-semibold">Status</th>
              {isSuperAdmin && <th className="px-3 py-3 font-semibold">Action</th>}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={isSuperAdmin ? 6 : 5} className="px-3 py-3">
                  <EmptyState text="No employees found." />
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.key} className="border-t border-slate-100">
                  <td className="px-3 py-3">
                    <span className="font-semibold text-slate-900">{r.name}</span>
                    <span className="block text-xs text-slate-500">{r.status}</span>
                  </td>
                  <td className="px-3 py-3">{r.code || "—"}</td>
                  {isSuperAdmin && !tableMissing ? (
                    <>
                      <td className="px-3 py-3" colSpan={2}>
                        <form action={saveMapping} className="flex flex-wrap items-center gap-2">
                          <input type="hidden" name="employee_name" value={r.name} />
                          <input type="hidden" name="employee_code" value={r.code} />
                          <input type="hidden" name="id" value={r.mappingId ?? ""} />
                          <input
                            name="biometric_user_id"
                            defaultValue={r.biometricUserId}
                            placeholder="e.g. 101"
                            className="w-28 rounded-lg border border-slate-300 px-2 py-1.5 text-[13px]"
                          />
                          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                            <input
                              type="checkbox"
                              name="fingerprint_registered"
                              defaultChecked={r.fingerprintRegistered}
                              className="h-4 w-4 accent-blue-600"
                            />
                            Fingerprint registered
                          </label>
                          <button type="submit" className={btnPrimary}>Save</button>
                          {r.mappingId && (
                            <button
                              type="submit"
                              formAction={deleteMapping}
                              className="text-sm font-semibold text-red-600 hover:text-red-800"
                            >
                              Remove
                            </button>
                          )}
                        </form>
                      </td>
                      <td className="px-3 py-3">
                        <Pill tone={r.mappingStatus === "configured" ? "green" : "amber"}>
                          {r.mappingStatus === "configured" ? "Configured" : "Not Configured"}
                        </Pill>
                      </td>
                      <td className="px-3 py-3" />
                    </>
                  ) : (
                    <>
                      <td className="px-3 py-3">{r.biometricUserId || "—"}</td>
                      <td className="px-3 py-3">
                        <Pill tone={r.fingerprintRegistered ? "green" : "slate"}>
                          {r.fingerprintRegistered ? "Registered" : "Not registered"}
                        </Pill>
                      </td>
                      <td className="px-3 py-3">
                        <Pill tone={r.mappingStatus === "configured" ? "green" : "amber"}>
                          {r.mappingStatus === "configured" ? "Configured" : "Not Configured"}
                        </Pill>
                      </td>
                    </>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </DataTableShell>

      <p className="text-xs text-slate-500">
        Showing {rows.length} employee(s). Only the Super Admin can edit mappings.
      </p>
    </div>
  );
}
