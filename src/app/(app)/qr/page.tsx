import Link from "next/link";
import { PageHeader, Card, DataTableShell, EmptyState, Badge, inputCls, labelCls, btnPrimary, btnGhost } from "@/components/ui";
import { requireUser, canWrite } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import { createQrCode, updateQrCode, deleteQrCode } from "./actions";
import { QR_TYPES } from "./qr-types";

export const dynamic = "force-dynamic";

interface QrCodeRow {
  id: string;
  title: string;
  type: string;
  content: string;
  created_by: string | null;
  created_at: string;
}

/**
 * QR Code Generator (DataBrandix /account/qrcode).
 * Reads/writes the qr_codes table (20261226-fullaccess-misc.sql, proposal
 * only — until it runs, the list is honestly empty).
 *
 * NOTE: no QR image library is installed in this project (package.json has
 * no `qrcode` / `react-qr-code` dependency), so no QR image is rendered.
 * The content + type are stored and shown; the image renders once a QR
 * library decision is made. Nothing is invented here.
 */
export default async function QrPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const type = params.type ?? "";
  const q = (params.q ?? "").trim();
  const showForm = params.add === "1";
  const editId = params.edit ?? "";

  const supabase = await createServerSupabase();
  let query = supabase
    .from("qr_codes")
    .select("id, title, type, content, created_by, created_at")
    .order("created_at", { ascending: false });
  if (type) query = query.eq("type", type);
  if (q) query = query.ilike("title", `%${q}%`);
  const { data } = await query;
  const rows = (data ?? []) as QrCodeRow[];
  const editing = editId ? rows.find((r) => r.id === editId) : undefined;
  const isSuperAdmin = session.profile?.role === "super_admin";
  const writable = canWrite(session);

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
          writable && !showForm ? (
            <Link href="/qr?add=1" className={btnPrimary}>
              Create QR Code
            </Link>
          ) : undefined
        }
      />

      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
        QR image renders after the QR library decision — no QR library is
        installed yet, so codes are stored as content + type and listed below.
      </div>

      {showForm && writable && (
        <Card>
          <h2 className="text-base font-bold text-slate-900">Create QR Code</h2>
          <form action={createQrCode} className="mt-4 space-y-3">
            <div>
              <label className={labelCls} htmlFor="qr-title">QR Title</label>
              <input id="qr-title" name="title" type="text" required placeholder="e.g. Sonargaon University - Counselling" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="qr-type">Type</label>
              <select id="qr-type" name="type" defaultValue="URL" className={inputCls}>
                {QR_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="qr-content">Content</label>
              <input id="qr-content" name="content" type="text" required placeholder="URL, text, phone number, email address…" className={inputCls} />
              <p className="mt-1 text-xs text-slate-500">The text, link or number the QR code will encode.</p>
            </div>
            <div className="flex gap-2">
              <button type="submit" className={btnPrimary}>Save QR Code</button>
              <Link href="/qr" className={btnGhost}>Cancel</Link>
            </div>
          </form>
        </Card>
      )}

      {editing && writable && (
        <Card>
          <h2 className="text-base font-bold text-slate-900">Edit QR Code</h2>
          <form action={updateQrCode} className="mt-4 space-y-3">
            <input type="hidden" name="id" value={editing.id} />
            <div>
              <label className={labelCls} htmlFor="qr-edit-title">QR Title</label>
              <input id="qr-edit-title" name="title" type="text" required defaultValue={editing.title} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="qr-edit-type">Type</label>
              <select id="qr-edit-type" name="type" defaultValue={editing.type} className={inputCls}>
                {QR_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="qr-edit-content">Content</label>
              <input id="qr-edit-content" name="content" type="text" required defaultValue={editing.content} className={inputCls} />
            </div>
            <div className="flex gap-2">
              <button type="submit" className={btnPrimary}>Save Changes</button>
              <Link href="/qr" className={btnGhost}>Cancel</Link>
            </div>
          </form>
        </Card>
      )}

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
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-3">
                  <EmptyState text="No QR codes yet" />
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const canManage = isSuperAdmin || row.created_by === session.authId;
                return (
                  <tr key={row.id} className="border-t border-slate-100 align-top">
                    <td className="px-3 py-3">
                      <span className="inline-flex h-14 w-14 flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-1 text-center text-[10px] font-semibold leading-tight text-slate-500">
                        QR image pending
                      </span>
                      <span className="mt-1 block max-w-[180px] truncate text-xs text-slate-500" title={row.content}>
                        {row.content}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-semibold text-slate-900">{row.title}</td>
                    <td className="px-3 py-3">
                      <Badge tone="blue">{row.type}</Badge>
                    </td>
                    <td className="px-3 py-3 text-slate-600">{formatDate(row.created_at.slice(0, 10))}</td>
                    <td className="px-3 py-3">
                      {writable && canManage ? (
                        <span className="flex flex-wrap gap-2">
                          <Link href={`/qr?edit=${row.id}`} className="text-xs font-bold text-blue-600 hover:underline">
                            Edit
                          </Link>
                          <form action={deleteQrCode}>
                            <input type="hidden" name="id" value={row.id} />
                            <button type="submit" className="text-xs font-bold text-red-600 hover:underline">
                              Delete
                            </button>
                          </form>
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </DataTableShell>

      <p className="text-sm text-slate-500">Showing {rows.length} of {rows.length} entries</p>
    </div>
  );
}
