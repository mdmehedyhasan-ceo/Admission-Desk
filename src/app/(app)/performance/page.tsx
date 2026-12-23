import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, StatCard, EmptyState } from "@/components/ui";
import { MONTHLY_ADMISSION_TARGET } from "@/lib/constants";
import type { LeaderboardRow, DashboardStats } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function PerformancePage() {
  await requireUser();
  const supabase = await createServerSupabase();

  const { data: statsRaw } = await supabase.rpc("dashboard_stats");
  const stats = (statsRaw ?? {}) as DashboardStats;

  const { data: board } = await supabase.rpc("leaderboard");
  const rows = (board ?? []) as LeaderboardRow[];

  const top = rows[0];

  return (
    <div className="space-y-4">
      <PageTitle title="পারফরম্যান্স" subtitle="এ মাসের দলীয় পরিসংখ্যান ও লিডারবোর্ড" />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="মোট লিড" value={String(stats.total_leads ?? 0)} />
        <StatCard label="এ মাসে নতুন লিড" value={String(stats.new_leads_month ?? 0)} />
        <StatCard label="এ মাসের ভর্তি" value={`${stats.admissions_month ?? 0} / ${MONTHLY_ADMISSION_TARGET}`} tone="green" />
        <StatCard label="হট লিড" value={String(stats.hot_leads ?? 0)} tone="amber" />
      </div>

      <Card>
        <h2 className="font-bold mb-2">🏆 লিডারবোর্ড (এ মাস)</h2>
        {rows.length === 0 ? (
          <EmptyState text="এখনো কোনো পরিসংখ্যান নেই।" />
        ) : (
          <ol className="divide-y">
            {rows.map((r, i) => (
              <li key={r.officer_id} className="py-2.5 flex items-center gap-3 text-sm">
                <span className="w-7 h-7 shrink-0 rounded-full bg-su-light text-su-purple font-bold flex items-center justify-center">
                  {i + 1}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="font-semibold block truncate">
                    {r.officer_name}
                    {i === 0 && " 👑"}
                  </span>
                  <span className="text-xs text-slate-500">
                    কল {r.contacts} • ভিজিট {r.visits}
                  </span>
                </span>
                <span className="font-bold text-su-purple shrink-0">{r.admissions} ভর্তি</span>
              </li>
            ))}
          </ol>
        )}
        {top && (
          <p className="text-sm text-slate-600 mt-2">
            এ মাসের শীর্ষে: <strong>{top.officer_name}</strong> — {top.admissions}টি ভর্তি।
          </p>
        )}
      </Card>
    </div>
  );
}
