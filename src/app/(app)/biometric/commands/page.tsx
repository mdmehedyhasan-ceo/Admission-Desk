import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, DataTableShell, EmptyState, Pill, inputCls, labelCls, btnPrimary, btnGhost } from "@/components/ui";
import { addCommand, updateCommandStatus, deleteCommand } from "../actions";
import { getEmployeeOptions, fmtDateTime, COMMAND_TYPES } from "../employee-options";

export const dynamic = "force-dynamic";

const STATUS_TONES: Record<string, "slate" | "blue" | "green" | "red"> = {
  pending: "slate",
  sent: "blue",
  executed: "green",
  failed: "red",
};

/**
 * Commands — real page over biometric_commands
 * (migration 20261226-fullaccess-hr-biometric.sql, proposal-only).
 * Records/UI only: no device sync is connected, so commands are never
 * actually sent to a device — status changes here are manual records.
 */
export default async function BiometricCommandsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const isSuperAdmin = session.profile?.role === "super_admin";
  const params = await searchParams;
  const statusFilter = params.status ?? "all";
  const typeFilter = params.type ?? "all";
  const q = (params.q ?? "").trim();
  const supabase = await createServerSupabase();
  const { options: employees, directoryReady } = await getEmployeeOptions(supabase);

  const { data: devices } = await supabase
    .from("biometric_devices")
    .select("id, device_name")
    .order("device_name", { ascending: true });

  let query = supabase
    .from("biometric_commands")
    .select("id, employee_name, employee_code, device_name, command_type, status, created_at, sent_at, executed_at, failed_at")
    .order("created_at", { ascending: false })
    .limit(500);
  if (statusFilter !== "all") query = query.eq("status", statusFilter);
  if (typeFilter !== "all") query = query.eq("command_type", typeFilter);
  if (q) query = query.ilike("employee_name", `%${q}%`);
  const { data: commands, error } = await query;
  const tableMissing = Boolean(error);

  return (
    <div className="space-y-4">
      <PageHeader title="Commands" breadcrumb="Biometric • Commands" />

      <Card>
        <h2 className="font-bold text-slate-900 mb-2">Command status definitions</h2>
        <div className="flex flex-wrap gap-2">
          <Pill tone="slate">Pending — waiting to be sent to the device</Pill>
          <Pill tone="blue">Sent — sent to the device, awaiting execution</Pill>
          <Pill tone="green">Executed — the device carried out the command</Pill>
          <Pill tone="red">Failed — the device could not carry out the command</Pill>
        </div>
        <p className="text-sm text-slate-600 mt-3">
          Device sync is not connected — commands are records only and are never actually sent to a
          device. Status changes below are manual records made by the Super Admin. Commands such as
          CREATEUSER, DELETEUSER and QUERYUSER are queued when employees are pushed to devices or removed.
        </p>
        {!directoryReady && (
          <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3">
            The employee directory table does not exist yet (migration not run), so employee names are
            picked from registered profiles for now.
          </p>
        )}
        {tableMissing && (
          <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3">
            The biometric_commands table does not exist yet — run migration
            20261226-fullaccess-hr-biometric.sql to enable this page.
          </p>
        )}
      </Card>

      {isSuperAdmin && !tableMissing && (
        <Card>
          <h2 className="font-bold text-slate-900 mb-3">Queue a command (manual record)</h2>
          <form action={addCommand} className="flex flex-wrap gap-3 items-end">
            <div className="min-w-[200px] flex-1">
              <label className={labelCls} htmlFor="employee_name">Employee *</label>
              <input
                id="employee_name"
                name="employee_name"
                list="cmd-employees"
                required
                placeholder="Employee name"
                className={inputCls}
              />
              <datalist id="cmd-employees">
                {employees.map((e) => (
                  <option key={`${e.name}-${e.code}`} value={e.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className={labelCls} htmlFor="employee_code">Employee code</label>
              <input id="employee_code" name="employee_code" placeholder="e.g. 00001" className={inputCls} />
            </div>
            <div className="min-w-[200px] flex-1">
              <label className={labelCls} htmlFor="device_id">Device</label>
              <select id="device_id" name="device_id" className={inputCls} defaultValue="">
                <option value="">No device</option>
                {(devices ?? []).map((d) => (
                  <option key={d.id} value={d.id}>{d.device_name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="command_type">Command type *</label>
              <select id="command_type" name="command_type" className={inputCls}>
                {COMMAND_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <button type="submit" className={btnPrimary}>Queue Command</button>
          </form>
        </Card>
      )}

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div className="flex-1 min-w-[180px]">
            <label className={labelCls} htmlFor="q">Employee</label>
            <input id="q" name="q" defaultValue={q} placeholder="Search employee" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="status">Status</label>
            <select id="status" name="status" defaultValue={statusFilter} className={inputCls}>
              <option value="all">All</option>
              <option value="pending">Pending</option>
              <option value="sent">Sent</option>
              <option value="executed">Executed</option>
              <option value="failed">Failed</option>
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="type">Command type</label>
            <select id="type" name="type" defaultValue={typeFilter} className={inputCls}>
              <option value="all">All</option>
              {COMMAND_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <button type="submit" className={btnPrimary}>Filter</button>
          <a href="/biometric/commands" className={btnGhost}>Reset</a>
        </form>
      </Card>

      <DataTableShell>
        <table className="w-full min-w-[1000px] text-left text-[13px]">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">#</th>
              <th className="px-3 py-3 font-semibold">Employee</th>
              <th className="px-3 py-3 font-semibold">Device Name</th>
              <th className="px-3 py-3 font-semibold">Command Type</th>
              <th className="px-3 py-3 font-semibold">Status</th>
              <th className="px-3 py-3 font-semibold">Created</th>
              <th className="px-3 py-3 font-semibold">Sent At</th>
              <th className="px-3 py-3 font-semibold">Executed At</th>
              <th className="px-3 py-3 font-semibold">Failed At</th>
              {isSuperAdmin && <th className="px-3 py-3 font-semibold">Action</th>}
            </tr>
          </thead>
          <tbody>
            {(commands ?? []).length === 0 ? (
              <tr>
                <td colSpan={isSuperAdmin ? 10 : 9} className="px-3 py-3">
                  <EmptyState text="No commands found." />
                </td>
              </tr>
            ) : (
              (commands ?? []).map((c, i) => (
                <tr key={c.id} className="border-t border-slate-100">
                  <td className="px-3 py-3">{i + 1}</td>
                  <td className="px-3 py-3">
                    <span className="font-semibold text-slate-900">{c.employee_name}</span>
                    {c.employee_code && <span className="block text-xs text-slate-500">{c.employee_code}</span>}
                  </td>
                  <td className="px-3 py-3">{c.device_name || "—"}</td>
                  <td className="px-3 py-3">{c.command_type}</td>
                  <td className="px-3 py-3">
                    <Pill tone={STATUS_TONES[c.status] ?? "slate"}>{c.status}</Pill>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">{fmtDateTime(c.created_at)}</td>
                  <td className="px-3 py-3 whitespace-nowrap">{fmtDateTime(c.sent_at)}</td>
                  <td className="px-3 py-3 whitespace-nowrap">{fmtDateTime(c.executed_at)}</td>
                  <td className="px-3 py-3 whitespace-nowrap">{fmtDateTime(c.failed_at)}</td>
                  {isSuperAdmin && (
                    <td className="px-3 py-3 whitespace-nowrap">
                      <form action={updateCommandStatus} className="inline-flex gap-1">
                        <input type="hidden" name="id" value={c.id} />
                        {c.status === "pending" && (
                          <button type="submit" name="status" value="sent" className="text-sm font-semibold text-blue-600 hover:text-blue-800">Mark Sent</button>
                        )}
                        {c.status === "sent" && (
                          <>
                            <button type="submit" name="status" value="executed" className="text-sm font-semibold text-green-600 hover:text-green-800">Mark Executed</button>
                            <button type="submit" name="status" value="failed" className="text-sm font-semibold text-red-600 hover:text-red-800">Mark Failed</button>
                          </>
                        )}
                      </form>
                      <form action={deleteCommand} className="inline ml-2">
                        <input type="hidden" name="id" value={c.id} />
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

      <p className="text-xs text-slate-500">
        Showing {(commands ?? []).length} command(s). Command types in DataBrandix: mostly QUERYUSER / DELETEUSER / CREATEUSER.
      </p>
    </div>
  );
}
