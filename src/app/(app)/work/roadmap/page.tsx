import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, DataTableShell, EmptyState, Pill, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { escapeLike } from "../../monitor/monitor-lib";

export const dynamic = "force-dynamic";

interface ProjectRow {
  id: string;
  code: string;
  name: string;
  department: string;
  category: string;
  status: string;
  priority: string;
  progress: number;
  deadline: string | null;
  created_at: string;
}

const STATUS_TONE: Record<string, "slate" | "blue" | "amber" | "green" | "red"> = {
  not_started: "slate",
  in_progress: "blue",
  on_hold: "amber",
  completed: "green",
  cancelled: "red",
};

const STATUS_LABEL: Record<string, string> = {
  not_started: "Not Started",
  in_progress: "In Progress",
  on_hold: "On Hold",
  completed: "Completed",
  cancelled: "Cancelled",
};

/**
 * Project Roadmap — projects from the EXISTING projects table, grouped by
 * status and ordered on a timeline by deadline. Same columns as the
 * DataBrandix roadmap: Code, Project Name, Members, Start Date, Deadline,
 * Client, Status. Projects have no members or client field in this CRM,
 * so those columns show "—"; Start Date is the project creation date.
 */
export default async function ProjectRoadmapPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const status = params.status ?? "all";
  const search = params.search ?? "";
  const supabase = await createServerSupabase();

  let query = supabase
    .from("projects")
    .select("*")
    .order("deadline", { ascending: true, nullsFirst: false })
    .limit(200);
  if (status !== "all") query = query.eq("status", status);
  if (search) query = query.ilike("name", `%${escapeLike(search)}%`);

  const { data } = await query;
  const rows = (data ?? []) as ProjectRow[];

  const byStatus = new Map<string, ProjectRow[]>();
  for (const p of rows) {
    const list = byStatus.get(p.status) ?? [];
    list.push(p);
    byStatus.set(p.status, list);
  }
  // Stable group order: in progress first, then the rest alphabetically.
  const statusOrder = ["in_progress", "not_started", "on_hold", "completed", "cancelled"];
  const groups = [...byStatus.entries()].sort(
    ([a], [b]) => (statusOrder.indexOf(a) === -1 ? 99 : statusOrder.indexOf(a)) - (statusOrder.indexOf(b) === -1 ? 99 : statusOrder.indexOf(b))
  );

  const total = rows.length;
  const done = rows.filter((p) => p.status === "completed").length;

  return (
    <div className="space-y-4">
      <PageHeader title="Project Roadmap" breadcrumb="Work • Project Roadmap" />

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div>
            <label className={labelCls} htmlFor="status">Status</label>
            <select id="status" name="status" defaultValue={status} className={inputCls}>
              <option value="all">All</option>
              <option value="not_started">Not Started</option>
              <option value="in_progress">In Progress</option>
              <option value="on_hold">On Hold</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
          <div className="flex-1 min-w-48">
            <label className={labelCls} htmlFor="search">Search project</label>
            <input id="search" name="search" defaultValue={search} placeholder="Project name" className={inputCls} />
          </div>
          <button type="submit" className={btnPrimary}>Filter</button>
        </form>
        <p className="text-xs text-slate-500 mt-3">
          {total} project{total === 1 ? "" : "s"} — {done} completed. Projects have no members or client field in
          this CRM, so those columns show &quot;—&quot;; Start Date is the creation date.
        </p>
      </Card>

      {rows.length === 0 ? (
        <Card>
          <EmptyState text="No projects found for the selected filters." />
        </Card>
      ) : (
        groups.map(([groupStatus, projects]) => (
          <Card key={groupStatus}>
            <div className="flex items-center gap-2 mb-3">
              <h2 className="font-bold text-slate-900">{STATUS_LABEL[groupStatus] ?? groupStatus}</h2>
              <Pill tone={STATUS_TONE[groupStatus] ?? "slate"}>{projects.length}</Pill>
            </div>
            <DataTableShell>
              <table className="w-full min-w-[900px] text-left text-[13px]">
                <thead>
                  <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <th className="px-3 py-3 font-semibold">Code</th>
                    <th className="px-3 py-3 font-semibold">Project Name</th>
                    <th className="px-3 py-3 font-semibold">Members</th>
                    <th className="px-3 py-3 font-semibold">Start Date</th>
                    <th className="px-3 py-3 font-semibold">Deadline</th>
                    <th className="px-3 py-3 font-semibold">Client</th>
                    <th className="px-3 py-3 font-semibold">Status</th>
                    <th className="px-3 py-3 font-semibold">Progress</th>
                  </tr>
                </thead>
                <tbody>
                  {projects.map((p) => (
                    <tr key={p.id} className="border-t border-slate-100">
                      <td className="px-3 py-3 font-semibold">{p.code}</td>
                      <td className="px-3 py-3">
                        {p.name}
                        <span className="block text-xs text-slate-500">
                          {p.department}
                          {p.category ? ` • ${p.category}` : ""}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-slate-500">—</td>
                      <td className="px-3 py-3">{formatDate(p.created_at)}</td>
                      <td className="px-3 py-3">{p.deadline ? formatDate(p.deadline) : "—"}</td>
                      <td className="px-3 py-3 text-slate-500">—</td>
                      <td className="px-3 py-3">
                        <Pill tone={STATUS_TONE[p.status] ?? "slate"}>{STATUS_LABEL[p.status] ?? p.status}</Pill>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-20 rounded-full bg-slate-100 overflow-hidden">
                            <div className="h-2 rounded-full bg-blue-600" style={{ width: `${p.progress}%` }} />
                          </div>
                          <span>{p.progress}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataTableShell>
          </Card>
        ))
      )}
    </div>
  );
}
