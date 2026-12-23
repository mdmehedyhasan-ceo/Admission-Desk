import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateTimeBn } from "@/lib/format";
import { createPolicy } from "../assets/actions";

export const dynamic = "force-dynamic";

export default async function PoliciesPage() {
  const session = await requireUser();
  const supabase = await createServerSupabase();

  const { data: policies } = await supabase
    .from("policies")
    .select("*")
    .order("published_at", { ascending: false })
    .limit(100);

  const isCoordinator =
    session.profile?.role === "super_admin" || session.profile?.role === "coordinator";

  return (
    <div className="space-y-4">
      <PageTitle title="পলিসি সেন্টার" subtitle={`${policies?.length ?? 0}টি পলিসি`} />

      {isCoordinator && (
        <Card>
          <h2 className="font-bold mb-3">নতুন পলিসি</h2>
          <form action={createPolicy} className="space-y-3">
            <div>
              <label className={labelCls} htmlFor="title">শিরোনাম *</label>
              <input id="title" name="title" required placeholder="পলিসির শিরোনাম" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="body">বিষয়বস্তু</label>
              <textarea id="body" name="body" rows={4} placeholder="পলিসির বিষয়বস্তু…" className={inputCls} />
            </div>
            <div className="flex flex-wrap gap-2 items-end">
              <div className="flex-1 min-w-40">
                <label className={labelCls} htmlFor="departments">বিভাগ</label>
                <input id="departments" name="departments" defaultValue="All" placeholder="All / SU Admission" className={inputCls} />
              </div>
              <button type="submit" className={btnPrimary}>প্রকাশ করুন</button>
            </div>
          </form>
        </Card>
      )}

      {(policies ?? []).length === 0 ? (
        <Card><EmptyState text="কোনো পলিসি নেই।" /></Card>
      ) : (
        <div className="space-y-2">
          {(policies ?? []).map((p) => (
            <Link key={p.id} href={`/policies/${p.id}`}>
              <Card className="hover:shadow-md transition-shadow">
                <p className="font-bold">{p.title}</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  বিভাগ: {p.departments} • {formatDateTimeBn(p.published_at)}
                </p>
                <p className="text-sm text-slate-600 mt-1 line-clamp-2">{p.body}</p>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
