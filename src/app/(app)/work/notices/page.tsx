import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { NOTICE_CATEGORIES } from "@/lib/constants";
import { createNotice } from "../actions";

export const dynamic = "force-dynamic";

export default async function NoticesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const category = params.category ?? "";
  const supabase = await createServerSupabase();

  let query = supabase
    .from("notices")
    .select("*")
    .order("published_at", { ascending: false })
    .limit(100);
  if (category) query = query.eq("category", category);
  const { data: notices } = await query;

  const isCoordinator =
    session.profile?.role === "super_admin" || session.profile?.role === "coordinator";

  return (
    <div className="space-y-4">
      <PageTitle title="Notice Board" subtitle={`${notices?.length ?? 0} notices`} />

      <Card>
        <div className="flex flex-wrap gap-2">
          <a href="/work/notices" className={`text-sm font-semibold rounded-full px-3 py-1.5 ${!category ? "bg-[#2563EB] text-white" : "bg-slate-100"}`}>All</a>
          {NOTICE_CATEGORIES.map((c) => (
            <a
              key={c}
              href={`/work/notices?category=${encodeURIComponent(c)}`}
              className={`text-sm font-semibold rounded-full px-3 py-1.5 ${category === c ? "bg-[#2563EB] text-white" : "bg-slate-100"}`}
            >
              {c}
            </a>
          ))}
        </div>
      </Card>

      {isCoordinator && (
        <Card>
          <h2 className="font-bold mb-3">New Notice</h2>
          <form action={createNotice} className="space-y-3">
            <div>
              <label className={labelCls} htmlFor="title">Title *</label>
              <input id="title" name="title" required placeholder="Notice title" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="body">Details</label>
              <textarea id="body" name="body" rows={3} placeholder="Notice details…" className={inputCls} />
            </div>
            <div className="flex flex-wrap gap-3 items-end">
              <div>
                <label className={labelCls} htmlFor="category">Category</label>
                <select id="category" name="category" className={inputCls}>
                  {NOTICE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 text-sm font-semibold pb-3">
                <input type="checkbox" name="is_urgent" className="w-4 h-4" />
                Urgent notice
              </label>
              <button type="submit" className={btnPrimary}>Publish</button>
            </div>
          </form>
        </Card>
      )}

      {(notices ?? []).length === 0 ? (
        <Card><EmptyState text="No notices yet." /></Card>
      ) : (
        <div className="space-y-2">
          {(notices ?? []).map((n) => (
            <Card key={n.id}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold">
                    {n.is_urgent ? "🔴 " : ""}
                    {n.title}
                  </p>
                  {n.body && <p className="text-sm text-slate-700 mt-0.5">{n.body}</p>}
                  <p className="text-xs text-slate-500 mt-1">
                    {n.category} • {formatDateTime(n.published_at)}
                  </p>
                </div>
                {n.is_urgent && <Badge tone="red">Urgent</Badge>}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
