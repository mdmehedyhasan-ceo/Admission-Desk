import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite, canSeeAllLeads } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, StatCard, inputCls, labelCls } from "@/components/ui";
import { fmtDate, btnBlue, btnBlueSmall, btnGhostSmall } from "../support-desk/en-format";
import { createReferrer, updateReferrer, deactivateReferrer } from "./actions";
import CopyButton from "./CopyButton";
import type { Referrer } from "@/lib/types";

export const dynamic = "force-dynamic";

const TYPE_OPTIONS = [
  { value: "running_student", label: "Running Student" },
  { value: "staff", label: "Staff" },
  { value: "ex_student", label: "Ex-Student" },
  { value: "outsider", label: "Outsider" },
] as const;

const TYPE_LABELS: Record<string, string> = {
  running_student: "Running Student",
  staff: "Staff",
  ex_student: "Ex-Student",
  outsider: "Outsider",
};
const TYPE_TONE: Record<string, "blue" | "green" | "purple" | "slate"> = {
  running_student: "blue",
  staff: "green",
  ex_student: "purple",
  outsider: "slate",
};

const PAGE_SIZE = 10;

export default async function ReferrersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const q = (params.q ?? "").trim().toLowerCase();
  const type = params.type ?? "";
  const status = params.status ?? "";
  const viewId = params.view ?? "";
  const editId = params.edit ?? "";
  const deleteId = params.delete ?? "";
  const page = Math.max(1, Number(params.page ?? "1") || 1);
  const supabase = await createServerSupabase();
  const writable = canWrite(session);
  const isAdmin = canSeeAllLeads(session);
  const myName = session.profile?.full_name ?? "";

  const { data: listRaw } = await supabase
    .from("referrers")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);
  const allRows = (listRaw ?? []) as Referrer[];
  // Role scoping: officers see only referrers they added (added_by stores
  // the creator's name). Super Admin / Coordinator see all.
  const scoped = isAdmin ? allRows : allRows.filter((r) => r.added_by === myName);

  const total = scoped.length;
  const active = scoped.filter((r) => r.status === "active").length;
  const inactive = total - active;

  let filtered = scoped;
  if (type) {
    // "Outsider" has no stored value (see actions.ts) — it is stored as
    // ex_student, so filtering by Outsider matches stored ex_student rows.
    filtered = filtered.filter((r) => (type === "outsider" ? r.type === "ex_student" : r.type === type));
  }
  if (status) filtered = filtered.filter((r) => r.status === status);
  if (q) {
    filtered = filtered.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q) ||
        r.su_id.toLowerCase().includes(q)
    );
  }

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const viewed = viewId ? scoped.find((r) => r.id === viewId) : undefined;
  const edited = editId ? scoped.find((r) => r.id === editId) : undefined;
  const deleted = deleteId ? scoped.find((r) => r.id === deleteId) : undefined;

  const queryString = (overrides: Record<string, string>) => {
    const sp = new URLSearchParams();
    if (q) sp.set("q", q);
    if (type) sp.set("type", type);
    if (status) sp.set("status", status);
    for (const [k, v] of Object.entries(overrides)) {
      if (v) sp.set(k, v);
      else sp.delete(k);
    }
    const s = sp.toString();
    return s ? `/referrers?${s}` : "/referrers";
  };

  const waDigits = (phone: string) => {
    const d = phone.replace(/[^0-9]/g, "");
    if (d.length === 11 && d.startsWith("01")) return "880" + d.slice(1);
    return d;
  };

  return (
    <div className="space-y-4">
      <PageTitle
        title="Referrers"
        subtitle="People who refer students for admission."
        action={
          writable ? (
            <details className="relative">
              <summary className={`${btnBlue} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
                Add Referrer
              </summary>
              <div className="absolute right-0 z-10 mt-2 w-[min(92vw,420px)] bg-white rounded-2xl shadow-card border border-slate-200 p-4">
                <h2 className="font-bold mb-3">Add Referrer</h2>
                <form action={createReferrer} className="space-y-3">
                  <div>
                    <label className={labelCls} htmlFor="name">Name *</label>
                    <input id="name" name="name" required className={inputCls} placeholder="Referrer name" />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="phone">Phone</label>
                    <input id="phone" name="phone" inputMode="tel" className={inputCls} placeholder="01XXXXXXXXX" />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="type">Type</label>
                    <select id="type" name="type" className={inputCls}>
                      {TYPE_OPTIONS.map((t) => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="su_id">SU ID Number</label>
                    <input id="su_id" name="su_id" className={inputCls} placeholder="SU-..." />
                  </div>
                  <button type="submit" className={btnBlue}>Add Referrer</button>
                </form>
              </div>
            </details>
          ) : undefined
        }
      />

      <div className="grid grid-cols-3 gap-3">
        <StatCard label="Total Referrers" value={String(total)} tone="purple" />
        <StatCard label="Active Referrers" value={String(active)} tone="green" />
        <StatCard label="Inactive Referrers" value={String(inactive)} tone="slate" />
      </div>

      {!isAdmin && (
        <p className="text-xs text-slate-500">Showing only referrers you added.</p>
      )}

      {viewed && (
        <Card>
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-bold text-lg">{viewed.name}</h2>
              <p className="text-sm text-slate-600 mt-1">
                Phone: {viewed.phone || "—"} • Type: {TYPE_LABELS[viewed.type] ?? viewed.type} • SU ID: {viewed.su_id || "—"}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Added by {viewed.added_by || "—"} • {fmtDate(viewed.created_at)} • Status: {viewed.status}
              </p>
            </div>
            <Link href={queryString({ view: "" })} className={btnGhostSmall}>Close</Link>
          </div>
        </Card>
      )}

      {edited && isAdmin && (
        <Card>
          <h2 className="font-bold mb-3">Edit Referrer</h2>
          <form action={updateReferrer} className="flex flex-wrap gap-2 items-end">
            <input type="hidden" name="id" value={edited.id} />
            <div className="flex-1 min-w-40">
              <label className={labelCls} htmlFor="edit-name">Name *</label>
              <input id="edit-name" name="name" required defaultValue={edited.name} className={inputCls} />
            </div>
            <div className="flex-1 min-w-32">
              <label className={labelCls} htmlFor="edit-phone">Phone</label>
              <input id="edit-phone" name="phone" inputMode="tel" defaultValue={edited.phone} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="edit-type">Type</label>
              <select id="edit-type" name="type" defaultValue={edited.type} className={inputCls}>
                {TYPE_OPTIONS.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
            <div className="flex-1 min-w-28">
              <label className={labelCls} htmlFor="edit-su_id">SU ID Number</label>
              <input id="edit-su_id" name="su_id" defaultValue={edited.su_id} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="edit-status">Status</label>
              <select id="edit-status" name="status" defaultValue={edited.status} className={inputCls}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            <button type="submit" className={btnBlue}>Save</button>
            <Link href={queryString({ edit: "" })} className={btnGhostSmall}>Cancel</Link>
          </form>
        </Card>
      )}

      {deleted && isAdmin && (
        <Card>
          <h2 className="font-bold mb-2">Delete Referrer</h2>
          <p className="text-sm text-slate-600">
            {deleted.name} cannot be hard-deleted: the referrers table has no delete policy in the database, so deletes are
            blocked. You can set this referrer to Inactive instead — they will no longer count as an active referrer.
          </p>
          <form action={deactivateReferrer} className="mt-3 flex gap-2">
            <input type="hidden" name="id" value={deleted.id} />
            <button type="submit" className={btnBlue}>Set Inactive</button>
            <Link href={queryString({ delete: "" })} className={btnGhostSmall}>Cancel</Link>
          </form>
        </Card>
      )}

      <Card>
        <form method="get" className="flex flex-wrap gap-2">
          <input
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Search by name, phone, email or ID"
            className="flex-1 min-w-48 rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <select name="type" defaultValue={type} className="rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm">
            <option value="">All Types</option>
            {TYPE_OPTIONS.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
          <select name="status" defaultValue={status} className="rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm">
            <option value="">All Status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
          <button type="submit" className={btnBlue}>Filter</button>
        </form>
      </Card>

      <Card>
        {pageRows.length === 0 ? (
          <EmptyState text="No referrers found" />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-slate-500 border-b">
                    <th className="py-2 pr-2 font-semibold">Referrer</th>
                    <th className="py-2 pr-2 font-semibold">Phone</th>
                    <th className="py-2 pr-2 font-semibold">Type</th>
                    <th className="py-2 pr-2 font-semibold">SU ID Number</th>
                    <th className="py-2 pr-2 font-semibold">Added By</th>
                    <th className="py-2 pr-2 font-semibold">Status</th>
                    <th className="py-2 font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((r) => (
                    <tr key={r.id} className="border-b last:border-0">
                      <td className="py-2.5 pr-2">
                        <span className="font-semibold">{r.name}</span>
                        <span className="block text-xs text-slate-500">{fmtDate(r.created_at)}</span>
                      </td>
                      <td className="py-2.5 pr-2 whitespace-nowrap">{r.phone || "—"}</td>
                      <td className="py-2.5 pr-2">
                        <Badge tone={TYPE_TONE[r.type] ?? "slate"}>{TYPE_LABELS[r.type] ?? r.type}</Badge>
                      </td>
                      <td className="py-2.5 pr-2">{r.su_id || "—"}</td>
                      <td className="py-2.5 pr-2">{r.added_by || "—"}</td>
                      <td className="py-2.5 pr-2">
                        <Badge tone={r.status === "active" ? "green" : "slate"}>
                          {r.status === "active" ? "Active" : "Inactive"}
                        </Badge>
                      </td>
                      <td className="py-2.5">
                        <span className="flex flex-wrap gap-1.5 items-center">
                          <Link href={queryString({ view: r.id })} className={btnGhostSmall}>View</Link>
                          {isAdmin && (
                            <>
                              <Link href={queryString({ edit: r.id })} className={btnGhostSmall}>Edit</Link>
                              <Link href={queryString({ delete: r.id })} className={btnGhostSmall}>Delete</Link>
                            </>
                          )}
                          {r.phone && (
                            <>
                              <CopyButton text={r.phone} label="phone number" />
                              <Link href={`/leads?q=${encodeURIComponent(r.phone)}`} className={btnGhostSmall} title="Find this referrer's leads">Call</Link>
                              <a
                                href={`https://wa.me/${waDigits(r.phone)}`}
                                target="_blank"
                                rel="noreferrer"
                                className={btnGhostSmall}
                                title="Open WhatsApp chat"
                              >
                                WhatsApp
                              </a>
                            </>
                          )}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between mt-3 text-sm text-slate-600">
              <span>
                Showing {(page - 1) * PAGE_SIZE + 1} to {Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length} entries
              </span>
              <span className="flex gap-2">
                <Link
                  href={queryString({ page: String(Math.max(1, page - 1)) })}
                  className={`${btnGhostSmall} ${page <= 1 ? "opacity-50 pointer-events-none" : ""}`}
                >
                  Previous
                </Link>
                <Link
                  href={queryString({ page: String(Math.min(totalPages, page + 1)) })}
                  className={`${btnGhostSmall} ${page >= totalPages ? "opacity-50 pointer-events-none" : ""}`}
                >
                  Next
                </Link>
              </span>
            </div>
          </>
        )}
      </Card>

      <p className="text-xs text-slate-500">
        Note: the referrers table stores only Running Student, Ex-Student and Staff as types — &ldquo;Outsider&rdquo; is not a
        stored value, so an Outsider is saved as Ex-Student. Referrers have no email column, so search covers name, phone and
        SU ID only. The Call link opens the lead list filtered by the referrer&apos;s phone; it does not place a call.
      </p>
    </div>
  );
}
