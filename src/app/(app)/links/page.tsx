import Link from "next/link";
import { PageHeader, Card, EmptyState, inputCls, btnPrimary, btnGhost } from "@/components/ui";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * External Links (DataBrandix /account/external-links).
 * There is NO external_links table in the schema, so both the shared list
 * and My Links are honest empty states. The Add My Link form below explains
 * that links are not stored yet — saving needs an external_links table.
 */
export default async function LinksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const showForm = params.add === "1";

  return (
    <div className="space-y-4">
      <PageHeader title="External Links" breadcrumb="External Links" />

      <p className="text-sm text-slate-500">
        Every link you have access to. Each one opens in a new tab, already
        logged in.
      </p>

      <Card>
        <h2 className="text-base font-bold text-slate-900">All Links</h2>
        <EmptyState text="No Links" />
      </Card>

      <Card>
        <h2 className="text-base font-bold text-slate-900">My Links</h2>
        <EmptyState text="No Links" />
      </Card>

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Manage My Links</h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Who can see my links? Only you.
            </p>
          </div>
          {!showForm && (
            <Link href="/links?add=1" className={btnPrimary}>
              Add My Link
            </Link>
          )}
        </div>

        {showForm ? (
          <form className="mt-4 space-y-3">
            <div>
              <label htmlFor="link-title" className="block text-sm font-semibold text-slate-700">
                Link Title
              </label>
              <input id="link-title" type="text" placeholder="e.g. SU Employee Portal" className={inputCls} />
            </div>
            <div>
              <label htmlFor="link-url" className="block text-sm font-semibold text-slate-700">
                Link URL
              </label>
              <input id="link-url" type="url" placeholder="https://…" className={inputCls} />
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Links are not stored yet. There is no external_links table in the
              database, so this link cannot be saved — it will be kept once the
              table exists.
            </div>
            <div className="flex gap-2">
              <button type="submit" className={btnPrimary} disabled title="Saving needs an external_links table, which does not exist yet.">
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
