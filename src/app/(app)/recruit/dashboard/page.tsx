import { requireUser } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase/server";
import { PageHeader, Card, KpiCard, EmptyState, Pill } from "@/components/ui";
import { formatDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

const STAGE_LABELS: Record<string, string> = {
  applied: "Applied",
  screening: "Screening",
  interview: "Interview",
  offer: "Offer",
  hired: "Hired",
  rejected: "Rejected",
};
const STAGE_TONES: Record<string, "slate" | "blue" | "amber" | "purple" | "green" | "red"> = {
  applied: "slate",
  screening: "blue",
  interview: "amber",
  offer: "purple",
  hired: "green",
  rejected: "red",
};
const FUNNEL = ["applied", "screening", "interview", "offer", "hired"];

/**
 * Recruit Dashboard — summary over the existing jobs table plus
 * recruit_candidates: open jobs, candidates by stage, hiring funnel.
 * (DataBrandix /account/recruit-dashboard was 403 for this role.)
 */
export default async function RecruitDashboardPage() {
  await requireUser();
  const supabase = await createServerSupabase();

  const { data: jobs } = await supabase.from("jobs").select("*").order("created_at", { ascending: false }).limit(100);
  const { data: candidates } = await supabase.from("recruit_candidates").select("*").order("created_at", { ascending: false }).limit(200);

  const jobList = jobs ?? [];
  const candList = candidates ?? [];
  const openJobs = jobList.filter((j) => j.status === "open").length;
  const totalCandidates = candList.length;
  const hired = candList.filter((c) => c.stage === "hired").length;
  const inProcess = candList.filter((c) => ["screening", "interview", "offer"].includes(c.stage)).length;

  const byStage = new Map<string, number>();
  for (const c of candList) byStage.set(c.stage, (byStage.get(c.stage) ?? 0) + 1);

  const byJob = new Map<string, number>();
  for (const c of candList) {
    const key = c.job_title || "No job";
    byJob.set(key, (byJob.get(key) ?? 0) + 1);
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Recruit Dashboard" breadcrumb="Recruit • Recruit Dashboard" />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KpiCard label="Open Jobs" value={String(openJobs)} sub={`${jobList.length} positions total`} accent="blue" />
        <KpiCard label="Total Candidates" value={String(totalCandidates)} accent="green" />
        <KpiCard label="In Process" value={String(inProcess)} sub="Screening, interview or offer" accent="amber" />
        <KpiCard label="Hired" value={String(hired)} accent="green" />
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <Card>
          <h2 className="font-bold mb-3">Hiring Funnel</h2>
          {totalCandidates === 0 ? (
            <EmptyState text="No candidates yet." />
          ) : (
            <div className="space-y-3">
              {FUNNEL.map((stage) => {
                const n = byStage.get(stage) ?? 0;
                const pct = totalCandidates > 0 ? Math.round((n / totalCandidates) * 100) : 0;
                return (
                  <div key={stage}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-semibold">{STAGE_LABELS[stage]}</span>
                      <span className="text-slate-500">{n} ({pct}%)</span>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full bg-[#2563EB] rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
              <p className="text-sm text-slate-500">
                Rejected: {byStage.get("rejected") ?? 0}
              </p>
            </div>
          )}
        </Card>

        <Card>
          <h2 className="font-bold mb-3">Candidates by Job</h2>
          {candList.length === 0 ? (
            <EmptyState text="No candidates yet." />
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left border-b">
                  <th className="py-2 pr-2">Job</th>
                  <th className="py-2">Candidates</th>
                </tr>
              </thead>
              <tbody>
                {[...byJob.entries()]
                  .sort((a, b) => b[1] - a[1])
                  .map(([job, n]) => (
                    <tr key={job} className="border-b">
                      <td className="py-2 pr-2">{job}</td>
                      <td className="py-2">{n}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      <Card>
        <h2 className="font-bold mb-3">Open Positions</h2>
        {jobList.filter((j) => j.status === "open").length === 0 ? (
          <EmptyState text="No open positions." />
        ) : (
          <div className="space-y-2">
            {jobList.filter((j) => j.status === "open").map((j) => (
              <div key={j.id} className="flex items-start justify-between gap-2 border-b pb-2 last:border-b-0 last:pb-0">
                <div>
                  <p className="font-semibold text-sm">{j.title}</p>
                  <p className="text-xs text-slate-500">
                    {j.department || "—"} • {j.job_type} • {j.location}
                  </p>
                </div>
                <Pill tone="green">{byJob.get(j.title) ?? 0} candidate{(byJob.get(j.title) ?? 0) === 1 ? "" : "s"}</Pill>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <h2 className="font-bold mb-3">Recent Candidates</h2>
        {candList.length === 0 ? (
          <EmptyState text="No candidates yet. Add candidates from the Candidates page." />
        ) : (
          <div className="space-y-2">
            {candList.slice(0, 10).map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-2 border-b pb-2 last:border-b-0 last:pb-0">
                <div>
                  <p className="font-semibold text-sm">{c.name}</p>
                  <p className="text-xs text-slate-500">
                    {c.job_title || "No job"} • {c.email || "—"} • {formatDateTime(c.created_at)}
                  </p>
                </div>
                <Pill tone={STAGE_TONES[c.stage] ?? "slate"}>{STAGE_LABELS[c.stage] ?? c.stage}</Pill>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
