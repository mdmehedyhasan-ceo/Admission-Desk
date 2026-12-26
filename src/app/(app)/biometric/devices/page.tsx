import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, DataTableShell, Pill, EmptyState, inputCls, labelCls, btnPrimary, btnGhost } from "@/components/ui";
import { addDevice, deleteDevice, saveGuardSettings, pushEmployeesToDevices } from "../actions";
import { fmtDateTime } from "../employee-options";

export const dynamic = "force-dynamic";

/**
 * Biometric Devices — real page over biometric_devices + biometric_settings
 * (migration 20261226-fullaccess-hr-biometric.sql, proposal-only).
 * Records/UI only: device sync is not connected — "Online" here means the
 * last recorded status, not a live ping.
 */
export default async function BiometricDevicesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const isSuperAdmin = session.profile?.role === "super_admin";
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const statusFilter = params.status ?? "all";
  const supabase = await createServerSupabase();

  let query = supabase
    .from("biometric_devices")
    .select("id, device_name, serial_number, device_ip, status, last_online, created_at")
    .order("device_name", { ascending: true })
    .limit(200);
  if (q) query = query.or(`device_name.ilike.%${q}%,serial_number.ilike.%${q}%`);
  if (statusFilter === "online" || statusFilter === "offline") query = query.eq("status", statusFilter);
  const { data: devices, error } = await query;
  const tableMissing = Boolean(error);

  const { data: settingsRows } = await supabase
    .from("biometric_settings")
    .select("duplicate_punch_guard, guard_window_minutes")
    .eq("id", "default")
    .maybeSingle();
  const guardOn = settingsRows?.duplicate_punch_guard ?? true;
  const guardMinutes = settingsRows?.guard_window_minutes ?? 10;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Biometric Devices"
        breadcrumb="Biometric • Biometric Devices"
        actions={
          isSuperAdmin && !tableMissing ? (
            <form action={pushEmployeesToDevices}>
              <button type="submit" className={btnGhost} title="Queues a pending CREATEUSER command for each configured employee on each online device. Nothing is sent — no device sync is connected.">
                Push Employees To Devices
              </button>
            </form>
          ) : undefined
        }
      />

      <Card>
        <p className="text-sm text-slate-600">
          Device sync is not connected — records shown are manual entries. Status is the last recorded
          status, not a live ping from the device.
        </p>
        {tableMissing && (
          <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3">
            The biometric_devices table does not exist yet — run migration
            20261226-fullaccess-hr-biometric.sql to enable this page.
          </p>
        )}
      </Card>

      {isSuperAdmin && !tableMissing && (
        <Card>
          <h2 className="font-bold text-slate-900 mb-3">Add Biometric Device</h2>
          <form action={addDevice} className="flex flex-wrap gap-3 items-end">
            <div className="min-w-[200px] flex-1">
              <label className={labelCls} htmlFor="device_name">Device Name *</label>
              <input id="device_name" name="device_name" required placeholder="e.g. ZKTeco MB10-VL" className={inputCls} />
            </div>
            <div className="min-w-[200px] flex-1">
              <label className={labelCls} htmlFor="serial_number">Serial Number *</label>
              <input id="serial_number" name="serial_number" required placeholder="e.g. UDP3251601023" className={inputCls} />
            </div>
            <div className="min-w-[160px] flex-1">
              <label className={labelCls} htmlFor="device_ip">Device IP</label>
              <input id="device_ip" name="device_ip" placeholder="e.g. 172.68.218.176" className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>Add Device</button>
          </form>
        </Card>
      )}

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div className="flex-1 min-w-[200px]">
            <label className={labelCls} htmlFor="q">Search</label>
            <input id="q" name="q" defaultValue={q} placeholder="Search by device name or serial number" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="status">Status</label>
            <select id="status" name="status" defaultValue={statusFilter} className={inputCls}>
              <option value="all">All</option>
              <option value="online">Online</option>
              <option value="offline">Offline</option>
            </select>
          </div>
          <button type="submit" className={btnPrimary}>Filter</button>
          <a href="/biometric/devices" className={btnGhost}>Reset</a>
        </form>
      </Card>

      <DataTableShell>
        <table className="w-full min-w-[900px] text-left text-[13px]">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">Device Name</th>
              <th className="px-3 py-3 font-semibold">Serial Number</th>
              <th className="px-3 py-3 font-semibold">Device IP</th>
              <th className="px-3 py-3 font-semibold">Last Online</th>
              <th className="px-3 py-3 font-semibold">Status</th>
              {isSuperAdmin && <th className="px-3 py-3 font-semibold">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {(devices ?? []).length === 0 ? (
              <tr>
                <td colSpan={isSuperAdmin ? 6 : 5} className="px-3 py-3">
                  <EmptyState text="No devices found." />
                </td>
              </tr>
            ) : (
              (devices ?? []).map((d) => (
                <tr key={d.id} className="border-t border-slate-100">
                  <td className="px-3 py-3 font-semibold text-slate-900">{d.device_name}</td>
                  <td className="px-3 py-3">{d.serial_number}</td>
                  <td className="px-3 py-3">{d.device_ip || "—"}</td>
                  <td className="px-3 py-3 whitespace-nowrap">{fmtDateTime(d.last_online)}</td>
                  <td className="px-3 py-3">
                    <Pill tone={d.status === "online" ? "green" : "slate"}>
                      {d.status === "online" ? "Online" : "Offline"}
                    </Pill>
                  </td>
                  {isSuperAdmin && (
                    <td className="px-3 py-3">
                      <form action={deleteDevice}>
                        <input type="hidden" name="id" value={d.id} />
                        <button type="submit" className="text-sm font-semibold text-red-600 hover:text-red-800">Delete</button>
                      </form>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </DataTableShell>

      <Card>
        <h2 className="font-bold text-slate-900">Duplicate Punch Guard</h2>
        <p className="text-sm text-slate-500 mt-0.5">
          Ignore repeat punches within {guardMinutes} minutes from the same employee on the same device.
          This setting is stored in the CRM; it only takes effect once a device sync is connected.
        </p>
        {isSuperAdmin ? (
          <form action={saveGuardSettings} className="mt-3 flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
              <input
                type="checkbox"
                name="duplicate_punch_guard"
                defaultChecked={guardOn}
                className="h-5 w-5 accent-blue-600"
              />
              {guardOn ? "ON" : "OFF"}
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              Ignore repeat punches within
              <input
                type="number"
                name="guard_window_minutes"
                defaultValue={guardMinutes}
                min={1}
                max={60}
                className="w-20 rounded-lg border border-slate-300 px-2 py-1.5 text-[13px]"
              />
              minutes
            </label>
            <button type="submit" className={btnPrimary}>Save</button>
          </form>
        ) : (
          <p className="text-sm font-semibold text-slate-700 mt-3">
            {guardOn ? "ON" : "OFF"} — ignore repeat punches within {guardMinutes} minutes. Only the Super Admin can change this.
          </p>
        )}
      </Card>

      <Card>
        <h2 className="font-bold text-slate-900 mb-2">Device Configuration Guide</h2>
        <div className="space-y-2 text-sm text-slate-600">
          <p>1. Add the device with its serial number and IP address, then save it here.</p>
          <p>2. Point the device at this CRM so it can push attendance punches (device sync is not connected yet).</p>
          <p>3. Use &quot;Push Employees To Devices&quot; to queue CREATEUSER commands for configured employees.</p>
          <p>4. Map each employee to a biometric user ID on the Employees Mapping page.</p>
          <p>5. Attendance punches appear on the Attendance Logs page once the device is online.</p>
        </div>
      </Card>

      <p className="text-xs text-slate-500">
        Showing {(devices ?? []).length} device(s). Status values in DataBrandix: Online / Offline.
      </p>
    </div>
  );
}
