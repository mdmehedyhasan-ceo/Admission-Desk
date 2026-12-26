import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, StatCard, DataTableShell, EmptyState, Pill } from "@/components/ui";
import { fmtDateTime } from "./employee-options";

export const dynamic = "force-dynamic";

/**
 * Biometric landing page — summary over the biometric tables
 * (migration 20261226-fullaccess-hr-biometric.sql, proposal-only).
 * Records/UI only: device sync is not connected, so every figure below
 * comes from manual records, never from a live device.
 */
export default async function BiometricPage() {
  await requireUser();
  const supabase = await createServerSupabase();

  const { data: devices } = await supabase
    .from("biometric_devices")
    .select("id, device_name, status, last_online");
  const { data: recentLogs } = await supabase
    .from("biometric_logs")
    .select("id, employee_name, device_name, status, punched_at")
    .order("punched_at", { ascending: false })
    .limit(10);
  const { data: mappings } = await supabase
    .from("biometric_mappings")
    .select("id, status");
  const { data: pendingCommands } = await supabase
    .from("biometric_commands")
    .select("id, status");

  const totalDevices = devices?.length ?? 0;
  const onlineDevices = (devices ?? []).filter((d) => d.status === "online").length;
  const totalMappings = mappings?.length ?? 0;
  const configuredMappings = (mappings ?? []).filter((m) => m.status === "configured").length;
  const pendingCount = (pendingCommands ?? []).filter((c) => c.status === "pending").length;
  const tablesMissing = devices === null && recentLogs === null && mappings === null && pendingCommands === null;

  const subPages = [
    { href: "/biometric/devices", label: "Biometric Devices", desc: "Devices, status and Duplicate Punch Guard" },
    { href: "/biometric/logs", label: "Attendance Logs", desc: "Clock-in / clock-out records" },
    { href: "/biometric/mapping", label: "Employees Mapping", desc: "Employee ↔ biometric user ID" },
    { href: "/biometric/commands", label: "Commands", desc: "Device command queue and status" },
  ];

  return (
    <div className="space-y-4">
      <PageHeader title="Biometric" breadcrumb="Biometric" />

      <Card>
        <p className="text-sm text-slate-600">
          Device sync is not connected — records shown are manual entries. No attendance punch arrives
          automatically from a device until a biometric sync is built; the pages below store and show
          records only.
        </p>
        {tablesMissing && (
          <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3">
            The biometric tables do not exist yet — run migration 20261226-fullaccess-hr-biometric.sql
            to enable this section.
          </p>
        )}
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Devices Online" value={`${onlineDevices} / ${totalDevices}`} sub="Online of total devices" tone="green" />
        <StatCard label="Recent Logs" value={String(recentLogs?.length ?? 0)} sub="Latest punches shown below" tone="blue" />
        <StatCard
          label="Mapping Coverage"
          value={totalMappings ? `${configuredMappings} / ${totalMappings}` : "0 / 0"}
          sub="Configured employees"
          tone="amber"
        />
        <StatCard label="Pending Commands" value={String(pendingCount)} sub="Waiting to be sent" tone="red" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
        {subPages.map((p) => (
          <Link key={p.href} href={p.href}>
            <Card className="hover:border-blue-400 h-full">
              <p className="font-bold text-slate-900">{p.label}</p>
              <p className="text-sm text-slate-500 mt-0.5">{p.desc}</p>
            </Card>
          </Link>
        ))}
      </div>

      <Card>
        <h2 className="font-bold text-slate-900 mb-3">Recent attendance logs</h2>
        {(recentLogs ?? []).length === 0 ? (
          <EmptyState text="No attendance logs yet." />
        ) : (
          <DataTableShell>
            <table className="w-full min-w-[700px] text-left text-[13px]">
              <thead>
                <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-3 font-semibold">Employee</th>
                  <th className="px-3 py-3 font-semibold">Device Name</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                  <th className="px-3 py-3 font-semibold">Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {recentLogs!.map((l) => (
                  <tr key={l.id} className="border-t border-slate-100">
                    <td className="px-3 py-3 font-semibold text-slate-900">{l.employee_name}</td>
                    <td className="px-3 py-3">{l.device_name || "—"}</td>
                    <td className="px-3 py-3">
                      <Pill tone={l.status === "clock-in" ? "green" : "amber"}>
                        {l.status === "clock-in" ? "Clock In" : "Clock Out"}
                      </Pill>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">{fmtDateTime(l.punched_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableShell>
        )}
        <div className="mt-3">
          <Link href="/biometric/logs" className="text-sm font-semibold text-blue-600 hover:text-blue-800">
            View all attendance logs →
          </Link>
        </div>
      </Card>
    </div>
  );
}
