import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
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
      <PageTitle title="Policy Center" subtitle={`${policies?.length ?? 0} policies`} />

      {isCoordinator && (
        <Card>
          <h2 className="font-bold mb-3">New Policy</h2>
          <form action={createPolicy} className="space-y-3">
            <div>
              <label className={labelCls} htmlFor="title">Title *</label>
              <input id="title" name="title" required placeholder="Policy title" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="body">Content</label>
              <textarea id="body" name="body" rows={4} placeholder="Policy content…" className={inputCls} />
            </div>
            <div className="flex flex-wrap gap-2 items-end">
              <div className="flex-1 min-w-40">
                <label className={labelCls} htmlFor="departments">Department</label>
                <input id="departments" name="departments" defaultValue="All" placeholder="All / SU Admission" className={inputCls} />
              </div>
              <button type="submit" className={btnPrimary}>Publish</button>
            </div>
          </form>
        </Card>
      )}

      {(policies ?? []).length === 0 ? (
        <Card><EmptyState text="No policies yet." /></Card>
      ) : (
        <div className="space-y-2">
          {(policies ?? []).map((p) => (
            <Link key={p.id} href={`/policies/${p.id}`}>
              <Card className="hover:shadow-md transition-shadow">
                <p className="font-bold">{p.title}</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Department: {p.departments} • {formatDateTime(p.published_at)}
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
