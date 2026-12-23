import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateTimeBn } from "@/lib/format";
import { KB_CATEGORIES } from "@/lib/constants";
import { createKbArticle } from "../actions";

export const dynamic = "force-dynamic";

export default async function KnowledgePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const category = params.category ?? "";
  const q = (params.q ?? "").trim();
  const supabase = await createServerSupabase();

  const { data: categories } = await supabase
    .from("kb_categories")
    .select("*")
    .order("name");

  let query = supabase
    .from("kb_articles")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);
  if (category) query = query.eq("category_name", category);
  if (q) query = query.ilike("title", `%${q}%`);
  const { data: articles } = await query;

  const isCoordinator =
    session.profile?.role === "super_admin" || session.profile?.role === "coordinator";

  return (
    <div className="space-y-4">
      <PageTitle title="নলেজ বেস" subtitle={`${articles?.length ?? 0}টি নিবন্ধ`} />

      <Card>
        <form method="get" className="flex flex-wrap gap-2">
          <input name="q" defaultValue={q} placeholder="নিবন্ধ খুঁজুন…" className="flex-1 min-w-40 rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          <select name="category" defaultValue={category} className="rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm">
            <option value="">সব ক্যাটাগরি</option>
            {KB_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
            {(categories ?? [])
              .filter((c) => !KB_CATEGORIES.includes(c.name))
              .map((c) => (
                <option key={c.id} value={c.name}>{c.name}</option>
              ))}
          </select>
          <button type="submit" className="bg-su-purple text-white font-bold rounded-xl px-4 py-2 text-sm">খুঁজুন</button>
        </form>
      </Card>

      <Card>
        <h2 className="font-bold mb-2">ক্যাটাগরি</h2>
        <div className="flex flex-wrap gap-2">
          <Link href="/work/knowledge" className={`text-sm font-semibold rounded-full px-3 py-1.5 ${!category ? "bg-su-purple text-white" : "bg-slate-100"}`}>সব</Link>
          {(categories ?? []).map((c) => (
            <Link
              key={c.id}
              href={`/work/knowledge?category=${encodeURIComponent(c.name)}`}
              className={`text-sm font-semibold rounded-full px-3 py-1.5 ${category === c.name ? "bg-su-purple text-white" : "bg-slate-100"}`}
            >
              {c.name}
            </Link>
          ))}
        </div>
      </Card>

      {isCoordinator && (
        <Card>
          <h2 className="font-bold mb-3">নতুন নিবন্ধ</h2>
          <form action={createKbArticle} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls} htmlFor="category_id">ক্যাটাগরি (থাকলে)</label>
                <select id="category_id" name="category_id" className={inputCls} defaultValue="">
                  <option value="">— নতুন ক্যাটাগরি —</option>
                  {(categories ?? []).map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls} htmlFor="category_name">নতুন ক্যাটাগরির নাম</label>
                <input id="category_name" name="category_name" placeholder="যেমন: SOP" className={inputCls} />
              </div>
            </div>
            <div>
              <label className={labelCls} htmlFor="title">শিরোনাম *</label>
              <input id="title" name="title" required placeholder="নিবন্ধের শিরোনাম" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="body">বিষয়বস্তু *</label>
              <textarea id="body" name="body" required rows={6} placeholder="নিবন্ধের বিষয়বস্তু লিখুন…" className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>নিবন্ধ যোগ করুন</button>
          </form>
        </Card>
      )}

      {(articles ?? []).length === 0 ? (
        <Card><EmptyState text="কোনো নিবন্ধ পাওয়া যায়নি।" /></Card>
      ) : (
        <div className="space-y-2">
          {(articles ?? []).map((a) => (
            <Link key={a.id} href={`/work/knowledge/${a.id}`}>
              <Card className="hover:shadow-md transition-shadow">
                <p className="font-bold">{a.title}</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {a.category_name} • {formatDateTimeBn(a.created_at)}
                </p>
                <p className="text-sm text-slate-600 mt-1 line-clamp-2">{a.body}</p>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
