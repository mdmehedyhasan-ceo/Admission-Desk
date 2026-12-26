import Link from "next/link";
import { PageHeader, Card, EmptyState, Badge, inputCls, labelCls, btnPrimary, btnGhost } from "@/components/ui";
import { requireUser, canWrite } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import { createLink, updateLink, deleteLink } from "./actions";

export const dynamic = "force-dynamic";

export interface ExternalLinkRow {
  id: string;
  title: string;
  url: string;
  visible_to: string;
  created_by: string | null;
  created_at: string;
}

function LinkList({
  rows,
  emptyText,
  sessionAuthId,
  isSuperAdmin,
  writable,
  editId,
  backHref,
}: {
  rows: ExternalLinkRow[];
  emptyText: string;
  sessionAuthId: string;
  isSuperAdmin: boolean;
  writable: boolean;
  editId: string;
  backHref: string;
}) {
  if (rows.length === 0) return <EmptyState text={emptyText} />;
  return (
    <ul className="mt-3 divide-y divide-slate-100">
      {rows.map((row) => {
        const canManage = isSuperAdmin || row.created_by === sessionAuthId;
        const isEditing = editId === row.id;
        return (
          <li key={row.id} className="py-3">
            {isEditing && writable && canManage ? (
              <form action={updateLink} className="space-y-3">
                <input type="hidden" name="id" value={row.id} />
                <div>
                  <label className={labelCls} htmlFor={`edit-title-${row.id}`}>Link Title</label>
                  <input id={`edit-title-${row.id}`} name="title" type="text" required defaultValue={row.title} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls} htmlFor={`edit-url-${row.id}`}>Link URL</label>
                  <input id={`edit-url-${row.id}`} name="url" type="url" required defaultValue={row.url} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls} htmlFor={`edit-visible-${row.id}`}>Who can see this link?</label>
                  <select id={`edit-visible-${row.id}`} name="visible_to" defaultValue={row.visible_to} className={inputCls}>
                    <option value="everyone">Everyone (shared link)</option>
                    <option value="only_me">Only me</option>
                  </select>
                </div>
                <div className="flex gap-2">
                  <button type="submit" className={btnPrimary}>Save Changes</button>
                  <Link href={backHref} className={btnGhost}>Cancel</Link>
                </div>
              </form>
            ) : (
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <a href={row.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-600 hover:underline">
                    {row.title}
                  </a>
                  <p className="mt-0.5 break-all text-xs text-slate-500">{row.url}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <Badge tone={row.visible_to === "everyone" ? "green" : "slate"}>
                      {row.visible_to === "everyone" ? "Shared" : "Only me"}
                    </Badge>
                    <span>Added {formatDate(row.created_at.slice(0, 10))}</span>
                  </p>
                </div>
                {writable && canManage && (
                  <span className="flex gap-3">
                    <Link href={`${backHref}?edit=${row.id}`} className="text-xs font-bold text-blue-600 hover:underline">
                      Edit
                    </Link>
                    <form action={deleteLink}>
                      <input type="hidden" name="id" value={row.id} />
                      <button type="submit" className="text-xs font-bold text-red-600 hover:underline">
                        Delete
                      </button>
                    </form>
                  </span>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * External Links (DataBrandix /account/external-links).
 * "Every link you have access to. Each one opens in a new tab, already
 * logged in." Reads/writes the external_links table
 * (20261226-fullaccess-misc.sql, proposal only — until it runs, both lists
 * are honestly empty). Shared links (visible_to = 'everyone') appear in
 * All Links; personal links (visible_to = 'only_me') appear in My Links.
 */
export default async function LinksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const showForm = params.add === "1";
  const editId = params.edit ?? "";
  const q = (params.q ?? "").trim();

  const supabase = await createServerSupabase();
  let query = supabase
    .from("external_links")
    .select("id, title, url, visible_to, created_by, created_at")
    .order("created_at", { ascending: false });
  if (q) query = query.ilike("title", `%${q}%`);
  const { data } = await query;
  const rows = (data ?? []) as ExternalLinkRow[];
  const isSuperAdmin = session.profile?.role === "super_admin";
  const writable = canWrite(session);
  const sharedRows = rows.filter(
    (r) => r.visible_to === "everyone" || isSuperAdmin || r.created_by === session.authId
  );
  const myRows = rows.filter((r) => r.created_by === session.authId);

  return (
    <div className="space-y-4">
      <PageHeader title="External Links" breadcrumb="External Links" />

      <p className="text-sm text-slate-500">
        Every link you have access to. Each one opens in a new tab, already
        logged in.
      </p>

      <Card>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Search
            <input type="text" name="q" defaultValue={q} placeholder="Search by title" className={inputCls} />
          </label>
          <button type="submit" className={btnPrimary}>Search</button>
          {q && (
            <Link href="/links" className={btnGhost}>
              Reset
            </Link>
          )}
        </form>
      </Card>

      <Card>
        <h2 className="text-base font-bold text-slate-900">All Links</h2>
        <LinkList
          rows={sharedRows}
          emptyText="No Links"
          sessionAuthId={session.authId}
          isSuperAdmin={isSuperAdmin}
          writable={writable}
          editId={editId}
          backHref="/links"
        />
      </Card>

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">My Links</h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Who can see my links? Only you — unless you share one with everyone.
            </p>
          </div>
          <Link href="/links/mine" className={btnGhost}>
            Manage My Links
          </Link>
        </div>
        <LinkList
          rows={myRows}
          emptyText="No Links"
          sessionAuthId={session.authId}
          isSuperAdmin={isSuperAdmin}
          writable={writable}
          editId={editId}
          backHref="/links"
        />
      </Card>

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Manage My Links</h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Who can see my links? Only you.
            </p>
          </div>
          {writable && !showForm && (
            <Link href="/links?add=1" className={btnPrimary}>
              Add My Link
            </Link>
          )}
        </div>

        {showForm && writable ? (
          <form action={createLink} className="mt-4 space-y-3">
            <div>
              <label className={labelCls} htmlFor="link-title">Link Title</label>
              <input id="link-title" name="title" type="text" required placeholder="e.g. SU Employee Portal" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="link-url">Link URL</label>
              <input id="link-url" name="url" type="url" required placeholder="https://…" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="link-visible">Who can see this link?</label>
              <select id="link-visible" name="visible_to" defaultValue="only_me" className={inputCls}>
                <option value="only_me">Only me</option>
                <option value="everyone">Everyone (shared link)</option>
              </select>
            </div>
            <div className="flex gap-2">
              <button type="submit" className={btnPrimary}>
                Save Link
              </button>
              <Link href="/links" className={btnGhost}>
                Cancel
              </Link>
            </div>
          </form>
        ) : (
          <p className="mt-3 text-sm text-slate-500">No Links Yet</p>
        )}
      </Card>
    </div>
  );
}
