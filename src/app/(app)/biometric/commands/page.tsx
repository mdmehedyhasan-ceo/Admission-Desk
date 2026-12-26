import { requireUser } from "@/lib/auth";
import { PageHeader, Card, DataTableShell, EmptyState, Pill } from "@/components/ui";

export const dynamic = "force-dynamic";

/**
 * Commands — DataBrandix parity layout.
 * No biometric commands table exists in this CRM yet
 * (no biometric_commands table), so the list is an honest empty state.
 */
export default async function BiometricCommandsPage() {
  await requireUser();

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
          No biometric commands are stored in this CRM yet — there is no biometric_commands table.
          Commands such as CREATEUSER, DELETEUSER and QUERYUSER are sent to devices when employees are
          pushed or removed.
        </p>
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
            </tr>
          </thead>
          <tbody>
            <tr>
              <td colSpan={9} className="px-3 py-3">
                <EmptyState text="No commands found." />
              </td>
            </tr>
          </tbody>
        </table>
      </DataTableShell>

      <p className="text-xs text-slate-500">Showing 0 to 0 of 0 entries.</p>
    </div>
  );
}
