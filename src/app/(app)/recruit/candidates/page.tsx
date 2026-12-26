import { requireUser } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase/server";
import { PageHeader, Card, EmptyState, Pill, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { addCandidate, updateCandidateStage } from "./actions";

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

/**
 * Recruit Candidates — candidates against job postings, from the
 * recruit_candidates table (DataBrandix /account/candidates was 404).
 * Search + stage/job filters, add candidate, change stage.
 */
export default async function RecruitCandidatesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const stage = params.stage ?? "";
  const jobId = params.job_id ?? "";
  const supabase = await createServerSupabase();

  let query = supabase.from("recruit_candidates").select("*").order("created_at", { ascending: false }).limit(200);
  if (stage) query = query.eq("stage", stage);
  if (jobId) query = query.eq("job_id", jobId);
  if (q) {
    const safe = q.replace(/[%_,]/g, "");
    query = query.or(`name.ilike.%${safe}%,email.ilike.%${safe}%,phone.ilike.%${safe}%`);
  }
  const { data: candidates } = await query;

  const { data: jobs } = await supabase.from("jobs").select("id, title, status").order("title").limit(100);

  const list = candidates ?? [];
  const isSuperAdmin = session.profile?.role === "super_admin";

  return (
    <div className="space-y-4">
      <PageHeader title="Recruit Candidates" breadcrumb="Recruit • Recruit Candidates" />

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div className="flex-1 min-w-48">
            <label className={labelCls} htmlFor="q">Search</label>
            <input id="q" name="q" defaultValue={q} placeholder="Search by name, email or phone" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="stage">Stage</label>
            <select id="stage" name="stage" defaultValue={stage} className={inputCls}>
              <option value="">All stages</option>
              <option value="applied">Applied</option>
              <option value="screening">Screening</option>
              <option value="interview">Interview</option>
              <option value="offer">Offer</option>
              <option value="hired">Hired</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="job_id">Job</label>
            <select id="job_id" name="job_id" defaultValue={jobId} className={inputCls}>
              <option value="">All jobs</option>
              {(jobs ?? []).map((j) => (
                <option key={j.id} value={j.id}>{j.title}</option>
              ))}
            </select>
          </div>
          <button type="submit" className={btnPrimary}>Filter</button>
        </form>
        <p className="text-sm text-slate-500 mt-3">
          {list.length} candidate{list.length === 1 ? "" : "s"}
        </p>
      </Card>

      {isSuperAdmin && (
        <Card>
          <h2 className="font-bold mb-3">Add Candidate</h2>
          <form action={addCandidate} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-40">
              <label className={labelCls} htmlFor="name">Name *</label>
              <input id="name" name="name" required placeholder="Candidate name" className={inputCls} />
            </div>
            <div className="flex-1 min-w-40">
              <label className={labelCls} htmlFor="email">Email</label>
              <input id="email" name="email" type="email" placeholder="Email" className={inputCls} />
            </div>
            <div className="flex-1 min-w-32">
              <label className={labelCls} htmlFor="phone">Phone</label>
              <input id="phone" name="phone" placeholder="Phone" className={inputCls} />
            </div>
            <div className="flex-1 min-w-40">
              <label className={labelCls} htmlFor="job_id">Job</label>
              <select id="job_id" name="job_id" className={inputCls} defaultValue="">
                <option value="">— No job —</option>
                {(jobs ?? []).filter((j) => j.status === "open").map((j) => (
                  <option key={j.id} value={j.id}>{j.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="stage">Stage</label>
              <select id="stage" name="stage" className={inputCls}>
                <option value="applied">Applied</option>
                <option value="screening">Screening</option>
                <option value="interview">Interview</option>
                <option value="offer">Offer</option>
                <option value="hired">Hired</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="source">Source</label>
              <input id="source" name="source" placeholder="e.g. Website, Referral" className={inputCls} />
            </div>
            <div className="flex-1 min-w-48">
              <label className={labelCls} htmlFor="notes">Notes</label>
              <input id="notes" name="notes" placeholder="Notes" className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>Add Candidate</button>
          </form>
        </Card>
      )}

      {list.length === 0 ? (
        <Card><EmptyState text="No candidates found for the selected filters." /></Card>
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left border-b">
                  <th className="py-2 pr-2">Candidate</th>
                  <th className="py-2 pr-2">Job</th>
                  <th className="py-2 pr-2">Contact</th>
                  <th className="py-2 pr-2">Source</th>
                  <th className="py-2 pr-2">Stage</th>
                  <th className="py-2 pr-2">Added</th>
                  <th className="py-2">Change Stage</th>
                </tr>
              </thead>
              <tbody>
                {list.map((c) => (
                  <tr key={c.id} className="border-b">
                    <td className="py-2 pr-2">
                      <p className="font-semibold">{c.name}</p>
                      {c.notes && <p className="text-xs text-slate-500">{c.notes}</p>}
                    </td>
                    <td className="py-2 pr-2">{c.job_title || "—"}</td>
                    <td className="py-2 pr-2">
                      <p>{c.email || "—"}</p>
                      <p className="text-xs text-slate-500">{c.phone || ""}</p>
                    </td>
                    <td className="py-2 pr-2">{c.source || "—"}</td>
                    <td className="py-2 pr-2">
                      <Pill tone={STAGE_TONES[c.stage] ?? "slate"}>{STAGE_LABELS[c.stage] ?? c.stage}</Pill>
                    </td>
                    <td className="py-2 pr-2 whitespace-nowrap">{formatDateTime(c.created_at)}</td>
                    <td className="py-2">
                      {isSuperAdmin ? (
                        <form action={updateCandidateStage} className="flex gap-1 items-center">
                          <input type="hidden" name="id" value={c.id} />
                          <select name="stage" defaultValue={c.stage} className="rounded-lg border border-slate-300 px-2 py-1.5 text-[13px]" aria-label="Candidate stage">
                            <option value="applied">Applied</option>
                            <option value="screening">Screening</option>
                            <option value="interview">Interview</option>
                            <option value="offer">Offer</option>
                            <option value="hired">Hired</option>
                            <option value="rejected">Rejected</option>
                          </select>
                          <button type="submit" className="bg-white border border-slate-300 text-sm font-semibold rounded-xl px-3 py-1.5">Save</button>
                        </form>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
