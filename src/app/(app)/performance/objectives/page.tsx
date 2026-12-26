import { requireUser } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase/server";
import { PageHeader, Card, DataTableShell, EmptyState, Pill, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { createObjective, updateObjective } from "./actions";

export const dynamic = "force-dynamic";

const STATUS_LABELS: Record<string, string> = {
  on_track: "On Track",
  at_risk: "At Risk",
  off_track: "Off Track",
  completed: "Completed",
};
const STATUS_TONES: Record<string, "green" | "amber" | "red" | "blue"> = {
  on_track: "green",
  at_risk: "amber",
  off_track: "red",
  completed: "blue",
};

/**
 * Objectives — DataBrandix columns: Objective, Owner, Department,
 * Start Date, End Date, Progress & Status, Action; filters Owner /
 * Department / Project / Status; Add Objective.
 */
export default async function ObjectivesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const owner = params.owner ?? "";
  const department = params.department ?? "";
  const project = params.project ?? "";
  const status = params.status ?? "";
  const supabase = await createServerSupabase();

  let query = supabase.from("objectives").select("*").order("start_date", { ascending: true }).limit(200);
  if (owner) query = query.ilike("owner_name", `%${owner.replace(/[%_,]/g, "")}%`);
  if (department) query = query.ilike("department", `%${department.replace(/[%_,]/g, "")}%`);
  if (project) query = query.ilike("project", `%${project.replace(/[%_,]/g, "")}%`);
  if (status) query = query.eq("status", status);
  const { data: objectives } = await query;

  const list = objectives ?? [];
  const isSuperAdmin = session.profile?.role === "super_admin";

  return (
    <div className="space-y-4">
      <PageHeader title="Objectives" breadcrumb="Performance • Objectives" />

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div>
            <label className={labelCls} htmlFor="owner">Owner</label>
            <input id="owner" name="owner" defaultValue={owner} placeholder="All owners" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="department">Department</label>
            <input id="department" name="department" defaultValue={department} placeholder="All departments" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="project">Project</label>
            <input id="project" name="project" defaultValue={project} placeholder="All projects" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="status">Status</label>
            <select id="status" name="status" defaultValue={status} className={inputCls}>
              <option value="">All</option>
              <option value="on_track">On Track</option>
              <option value="at_risk">At Risk</option>
              <option value="off_track">Off Track</option>
              <option value="completed">Completed</option>
            </select>
          </div>
          <button type="submit" className={btnPrimary}>Filter</button>
        </form>
      </Card>

      {isSuperAdmin && (
        <Card>
          <h2 className="font-bold mb-3">Add Objective</h2>
          <form action={createObjective} className="flex flex-wrap gap-2 items-end">
            <div className="flex-[2] min-w-48">
              <label className={labelCls} htmlFor="title">Objective *</label>
              <input id="title" name="title" required placeholder="Objective title" className={inputCls} />
            </div>
            <div className="flex-1 min-w-32">
              <label className={labelCls} htmlFor="owner_name">Owner</label>
              <input id="owner_name" name="owner_name" placeholder="Owner name" className={inputCls} />
            </div>
            <div className="flex-1 min-w-32">
              <label className={labelCls} htmlFor="department">Department</label>
              <input id="department" name="department" placeholder="Department" className={inputCls} />
            </div>
            <div className="flex-1 min-w-32">
              <label className={labelCls} htmlFor="project">Project</label>
              <input id="project" name="project" placeholder="Project" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="start_date">Start Date</label>
              <input id="start_date" name="start_date" type="date" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="end_date">End Date</label>
              <input id="end_date" name="end_date" type="date" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="progress">Progress %</label>
              <input id="progress" name="progress" type="number" min="0" max="100" defaultValue="0" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="status">Status</label>
              <select id="status" name="status" className={inputCls}>
                <option value="on_track">On Track</option>
                <option value="at_risk">At Risk</option>
                <option value="off_track">Off Track</option>
                <option value="completed">Completed</option>
              </select>
            </div>
            <button type="submit" className={btnPrimary}>Add Objective</button>
          </form>
        </Card>
      )}

      <DataTableShell>
        <table className="w-full min-w-[1000px] text-left text-[13px]">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">Objective</th>
              <th className="px-3 py-3 font-semibold">Owner</th>
              <th className="px-3 py-3 font-semibold">Department</th>
              <th className="px-3 py-3 font-semibold">Start Date</th>
              <th className="px-3 py-3 font-semibold">End Date</th>
              <th className="px-3 py-3 font-semibold">Progress &amp; Status</th>
              <th className="px-3 py-3 font-semibold">Action</th>
            </tr>
          </thead>
          <tbody>
            {list.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3 py-3">
                  <EmptyState text="No objective found." />
                </td>
              </tr>
            ) : (
              list.map((o) => (
                <tr key={o.id} className="border-t">
                  <td className="px-3 py-3 font-semibold">{o.title}</td>
                  <td className="px-3 py-3">{o.owner_name || "—"}</td>
                  <td className="px-3 py-3">{o.department || "—"}</td>
                  <td className="px-3 py-3 whitespace-nowrap">{o.start_date ? formatDate(o.start_date) : "—"}</td>
                  <td className="px-3 py-3 whitespace-nowrap">{o.end_date ? formatDate(o.end_date) : "—"}</td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-2">
                      <div className="w-20 h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div className="h-full bg-[#2563EB] rounded-full" style={{ width: `${Number(o.progress) || 0}%` }} />
                      </div>
                      <span>{Number(o.progress) || 0}%</span>
                      <Pill tone={STATUS_TONES[o.status] ?? "slate"}>{STATUS_LABELS[o.status] ?? o.status}</Pill>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    {isSuperAdmin ? (
                      <form action={updateObjective} className="flex gap-1 items-center">
                        <input type="hidden" name="id" value={o.id} />
                        <input name="progress" type="number" min="0" max="100" defaultValue={Number(o.progress) || 0} className="w-16 rounded-lg border border-slate-300 px-2 py-1.5 text-[13px]" aria-label="Progress percent" />
                        <select name="status" defaultValue={o.status} className="rounded-lg border border-slate-300 px-2 py-1.5 text-[13px]" aria-label="Status">
                          <option value="on_track">On Track</option>
                          <option value="at_risk">At Risk</option>
                          <option value="off_track">Off Track</option>
                          <option value="completed">Completed</option>
                        </select>
                        <button type="submit" className="bg-white border border-slate-300 text-sm font-semibold rounded-xl px-3 py-1.5">Save</button>
                      </form>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </DataTableShell>

      <p className="text-xs text-slate-500">
        Showing {list.length} of {list.length} entries.
      </p>
    </div>
  );
}
