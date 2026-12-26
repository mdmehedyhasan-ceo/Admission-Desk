import Link from "next/link";
import { PageHeader, Card, EmptyState } from "@/components/ui";

export const dynamic = "force-dynamic";

/* Role-denied stub: the Biometric main page was not observable in
   DataBrandix for this role — the route returned 404 and there is no
   standalone landing page; the section's pages are Devices, Attendance
   Logs, Employees Mapping and Commands. No data is invented here. */
export default function BiometricPage() {
  return (
    <div className="space-y-4">
      <PageHeader title="Biometric" />
      <Card>
        <EmptyState text="Biometric was not observable in DataBrandix for this role — the route returned 404 and there is no standalone landing page. Nothing is shown here yet." />
        <div className="flex flex-wrap justify-center gap-2 pb-4">
          <Link href="/biometric/devices" className="rounded-lg bg-white border border-slate-300 px-3 py-2 text-sm font-semibold text-blue-600 hover:bg-slate-50">
            Devices
          </Link>
          <Link href="/biometric/logs" className="rounded-lg bg-white border border-slate-300 px-3 py-2 text-sm font-semibold text-blue-600 hover:bg-slate-50">
            Attendance Logs
          </Link>
          <Link href="/biometric/mapping" className="rounded-lg bg-white border border-slate-300 px-3 py-2 text-sm font-semibold text-blue-600 hover:bg-slate-50">
            Employees Mapping
          </Link>
          <Link href="/biometric/commands" className="rounded-lg bg-white border border-slate-300 px-3 py-2 text-sm font-semibold text-blue-600 hover:bg-slate-50">
            Commands
          </Link>
        </div>
      </Card>
    </div>
  );
}
