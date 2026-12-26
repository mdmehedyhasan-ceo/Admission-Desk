import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDate } from "@/lib/format";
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
      <PageTitle title="Projects" subtitle={`${projects?.length ?? 0} projects`} />

      {isCoordinator && (
        <Card>
          <h2 className="font-bold mb-3">New Project</h2>
          <form action={createProject} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-48">
              <label className={labelCls} htmlFor="name">Name *</label>
              <input id="name" name="name" required placeholder="Project name" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="department">Department</label>
              <input id="department" name="department" defaultValue="SU Admission" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="category">Category</label>
              <input id="category" name="category" placeholder="e.g. Development" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="priority">Priority</label>
              <select id="priority" name="priority" className={inputCls}>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="deadline">Deadline</label>
              <input id="deadline" name="deadline" type="date" className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>Create</button>
          </form>
        </Card>
      )}

      {(projects ?? []).length === 0 ? (
        <Card><EmptyState text="No projects yet." /></Card>
      ) : (
        <div className="space-y-2">
          {(projects ?? []).map((p) => (
            <Card key={p.id}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold">{p.name}</p>
                  <p className="text-sm text-slate-600">
                    {p.code} • {p.department} • {p.category || "—"}
                    {p.deadline ? ` • Deadline: ${formatDate(p.deadline)}` : ""}
                  </p>
                  <div className="h-2 bg-slate-200 rounded-full mt-2 overflow-hidden max-w-xs">
                    <div className="h-full bg-[#2563EB]" style={{ width: `${p.progress}%` }} />
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{p.progress}% complete</p>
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
