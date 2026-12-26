import Link from "next/link";
import { PageHeader, Card, EmptyState, Badge, inputCls, labelCls, btnPrimary, btnGhost, BackLink } from "@/components/ui";
import { requireUser, canWrite } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import { createLink, updateLink, deleteLink } from "../actions";
import type { ExternalLinkRow } from "../page";

export const dynamic = "force-dynamic";

/**
 * Manage My Links (DataBrandix /account/external-links/mine).
 * "No Links Yet", Add My Link button, "Who Can See My Links? Only you."
 * Reads/writes the external_links table (20261226-fullaccess-misc.sql,
 * proposal only — until it runs, the list is honestly empty). Only the
 * signed-in user's own links are listed here; Super Admin also sees their
 * own links here (shared links are managed from /links).
 */
export default async function MyLinksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const showForm = params.add === "1";
  const editId = params.edit ?? "";

  const supabase = await createServerSupabase();
  const { data } = await supabase
    .from("external_links")
    .select("id, title, url, visible_to, created_by, created_at")
    .eq("created_by", session.authId)
    .order("created_at", { ascending: false });
  const rows = (data ?? []) as ExternalLinkRow[];
  const writable = canWrite(session);
  const editing = editId ? rows.find((r) => r.id === editId) : undefined;

  return (
    <div className="space-y-4">
      <BackLink href="/links" label="External Links" />
      <PageHeader
        title="Manage My Links"
        breadcrumb="External Links / Manage My Links"
        actions={
          writable && !showForm ? (
            <Link href="/links/mine?add=1" className={btnPrimary}>
              Add My Link
            </Link>
          ) : undefined
        }
      />

      <p className="text-sm text-slate-500">
        Who can see my links? Only you — unless you share one with everyone.
      </p>

      {showForm && writable && (
        <Card>
          <h2 className="text-base font-bold text-slate-900">Add My Link</h2>
          <form action={createLink} className="mt-4 space-y-3">
            <div>
              <label className={labelCls} htmlFor="my-link-title">Link Title</label>
              <input id="my-link-title" name="title" type="text" required placeholder="e.g. SU Employee Portal" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="my-link-url">Link URL</label>
              <input id="my-link-url" name="url" type="url" required placeholder="https://…" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="my-link-visible">Who can see this link?</label>
              <select id="my-link-visible" name="visible_to" defaultValue="only_me" className={inputCls}>
                <option value="only_me">Only me</option>
                <option value="everyone">Everyone (shared link)</option>
              </select>
            </div>
            <div className="flex gap-2">
              <button type="submit" className={btnPrimary}>Save Link</button>
              <Link href="/links/mine" className={btnGhost}>Cancel</Link>
            </div>
          </form>
        </Card>
      )}

      {editing && writable && (
        <Card>
          <h2 className="text-base font-bold text-slate-900">Edit Link</h2>
          <form action={updateLink} className="mt-4 space-y-3">
            <input type="hidden" name="id" value={editing.id} />
            <div>
              <label className={labelCls} htmlFor="my-edit-title">Link Title</label>
              <input id="my-edit-title" name="title" type="text" required defaultValue={editing.title} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="my-edit-url">Link URL</label>
              <input id="my-edit-url" name="url" type="url" required defaultValue={editing.url} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="my-edit-visible">Who can see this link?</label>
              <select id="my-edit-visible" name="visible_to" defaultValue={editing.visible_to} className={inputCls}>
                <option value="only_me">Only me</option>
                <option value="everyone">Everyone (shared link)</option>
              </select>
            </div>
            <div className="flex gap-2">
              <button type="submit" className={btnPrimary}>Save Changes</button>
              <Link href="/links/mine" className={btnGhost}>Cancel</Link>
            </div>
          </form>
        </Card>
      )}

      <Card>
        <h2 className="text-base font-bold text-slate-900">My Links</h2>
        {rows.length === 0 ? (
          <EmptyState text="No Links Yet" />
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {rows.map((row) => (
              <li key={row.id} className="py-3">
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
                  {writable && (
                    <span className="flex gap-3">
                      <Link href={`/links/mine?edit=${row.id}`} className="text-xs font-bold text-blue-600 hover:underline">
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
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
