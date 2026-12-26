import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { createJob, closeJob } from "../../assets/actions";

export const dynamic = "force-dynamic";

export default async function JobsPage() {
  const session = await requireUser();
  const supabase = await createServerSupabase();

  const { data: jobs } = await supabase
    .from("jobs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);

  const isCoordinator =
    session.profile?.role === "super_admin" || session.profile?.role === "coordinator";

  return (
    <div className="space-y-4">
      <PageTitle title="Recruit — Jobs" subtitle={`${jobs?.length ?? 0} positions • Job circulars are published regularly at Sonargaon University`} />

      {isCoordinator && (
        <Card>
          <h2 className="font-bold mb-3">New Position</h2>
          <form action={createJob} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-48">
              <label className={labelCls} htmlFor="title">Position Name *</label>
              <input id="title" name="title" required placeholder="e.g. Junior Executive, Digital Marketing" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="department">Department</label>
              <input id="department" name="department" placeholder="Marketing" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="job_type">Type</label>
              <select id="job_type" name="job_type" className={inputCls}>
                <option value="Full time">Full time</option>
                <option value="Part time">Part time</option>
                <option value="Internship">Internship</option>
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="location">Location</label>
              <input id="location" name="location" defaultValue="Dhaka" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="experience">Experience</label>
              <input id="experience" name="experience" placeholder="0–1 years" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="salary_note">Salary</label>
              <input id="salary_note" name="salary_note" placeholder="Negotiable" className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>Publish</button>
          </form>
        </Card>
      )}

      {(jobs ?? []).length === 0 ? (
        <Card><EmptyState text="No open positions." /></Card>
      ) : (
        <div className="space-y-2">
          {(jobs ?? []).map((j) => (
            <Card key={j.id}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold">{j.title}</p>
                  <p className="text-sm text-slate-600">
                    {j.department || "—"} • {j.job_type} • {j.location}
                    {j.experience ? ` • Experience: ${j.experience}` : ""}
                    {j.salary_note ? ` • Salary: ${j.salary_note}` : ""}
                  </p>
                  <p className="text-xs text-slate-500">{formatDateTime(j.created_at)}</p>
                </div>
                <Badge tone={j.status === "open" ? "green" : "slate"}>
                  {j.status === "open" ? "Open" : "Closed"}
                </Badge>
              </div>
              {isCoordinator && j.status === "open" && (
                <form action={closeJob} className="mt-3">
                  <input type="hidden" name="id" value={j.id} />
                  <button type="submit" className="bg-white border border-slate-300 text-sm font-semibold rounded-xl px-3 py-2">Close Position</button>
                </form>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
