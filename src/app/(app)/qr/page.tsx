import Link from "next/link";
import { PageHeader, Card, DataTableShell, EmptyState, inputCls, btnPrimary, btnGhost } from "@/components/ui";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** QR types as shown in DataBrandix (/account/qrcode). */
const QR_TYPES = [
  "Email",
  "Event",
  "Location",
  "PayPal",
  "Skype",
  "SMS",
  "Phone",
  "Text",
  "UPI",
  "URL",
  "WhatsApp",
  "WiFi",
  "Zoom",
];

/**
 * QR Code Generator (DataBrandix /account/qrcode).
 * There is NO qr_codes table in the schema, so this page is an honest empty
 * state. The type filter, search and columns below mirror DataBrandix; they
 * become live once a qr_codes table exists.
 */
export default async function QrPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const type = params.type ?? "";
  const q = (params.q ?? "").trim();

  const typeHref = (t: string) => {
    const sp = new URLSearchParams();
    if (t) sp.set("type", t);
    if (q) sp.set("q", q);
    return `/qr${sp.toString() ? `?${sp.toString()}` : ""}`;
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="QR Code Generator"
        breadcrumb="QR Code Generator"
        actions={
          <button type="button" className={btnPrimary} disabled title="Creating a QR code needs a qr_codes table, which does not exist yet.">
            Create QR Code
          </button>
        }
      />

      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        No QR codes yet. There is no qr_codes table in the database, so QR codes
        cannot be created or listed from this page.
      </div>

      <Card>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Search
            <input
              type="text"
              name="q"
              defaultValue={q}
              placeholder="Search by title"
              className={inputCls}
            />
          </label>
          <input type="hidden" name="type" value={type} />
          <button type="submit" className={btnPrimary}>Search</button>
          {(type || q) && (
            <Link href="/qr" className={btnGhost}>
              Reset
            </Link>
          )}
        </form>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link
            href={typeHref("")}
            className={`rounded-full px-3 py-1 text-xs font-semibold ${!type ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
          >
            All
          </Link>
          {QR_TYPES.map((t) => (
            <Link
              key={t}
              href={typeHref(t)}
              className={`rounded-full px-3 py-1 text-xs font-semibold ${type === t ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
            >
              {t}
            </Link>
          ))}
        </div>
      </Card>

      <DataTableShell>
        <table className="w-full min-w-[700px] text-left text-[13px]">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">QR Code</th>
              <th className="px-3 py-3 font-semibold">QR Title</th>
              <th className="px-3 py-3 font-semibold">Type</th>
              <th className="px-3 py-3 font-semibold">Created</th>
              <th className="px-3 py-3 font-semibold">Action</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td colSpan={5} className="px-3 py-3">
                <EmptyState text="No data available in table" />
              </td>
            </tr>
          </tbody>
        </table>
      </DataTableShell>

      <p className="text-sm text-slate-500">Showing 0 to 0 of 0 entries</p>
    </div>
  );
}
