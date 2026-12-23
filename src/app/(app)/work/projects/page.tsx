import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateBn } from "@/lib/format";
import { createProject } from "../actions";

export const dynamic = "force-dynamic";

export default async function ProjectsPage() {
  const session = await requireUser();
  const supabase = await createServerSupabase();

  const { data: projects } = await supabase
    .from("projects")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);

  const isCoordinator =
    session.profile?.role === "super_admin" || session.profile?.role === "coordinator";

  return (
    <div className="space-y-4">
      <PageTitle title="প্রজেক্ট" subtitle={`${projects?.length ?? 0}টি প্রজেক্ট`} />

      {isCoordinator && (
        <Card>
          <h2 className="font-bold mb-3">নতুন প্রজেক্ট</h2>
          <form action={createProject} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-48">
              <label className={labelCls} htmlFor="name">নাম *</label>
              <input id="name" name="name" required placeholder="প্রজেক্টের নাম" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="department">বিভাগ</label>
              <input id="department" name="department" defaultValue="SU Admission" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="category">ক্যাটাগরি</label>
              <input id="category" name="category" placeholder="যেমন: Development" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="priority">অগ্রাধিকার</label>
              <select id="priority" name="priority" className={inputCls}>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="deadline">ডেডলাইন</label>
              <input id="deadline" name="deadline" type="date" className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>তৈরি করুন</button>
          </form>
        </Card>
      )}

      {(projects ?? []).length === 0 ? (
        <Card><EmptyState text="কোনো প্রজেক্ট নেই।" /></Card>
      ) : (
        <div className="space-y-2">
          {(projects ?? []).map((p) => (
            <Card key={p.id}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold">{p.name}</p>
                  <p className="text-sm text-slate-600">
                    {p.code} • {p.department} • {p.category || "—"}
                    {p.deadline ? ` • ডেডলাইন: ${formatDateBn(p.deadline)}` : ""}
                  </p>
                  <div className="h-2 bg-slate-200 rounded-full mt-2 overflow-hidden max-w-xs">
                    <div className="h-full bg-su-purple" style={{ width: `${p.progress}%` }} />
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{p.progress}% সম্পন্ন</p>
                </div>
                <Badge tone={p.priority === "high" ? "red" : p.priority === "medium" ? "amber" : "slate"}>
                  {p.priority}
                </Badge>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
