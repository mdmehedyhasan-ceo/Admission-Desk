import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState } from "@/components/ui";
import { formatDateTimeBn } from "@/lib/format";
import { SOURCE_LABELS, LOST_REASONS } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function LostPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const reason = params.reason ?? "";
  const supabase = await createServerSupabase();

  let query = supabase
    .from("leads")
    .select("id, name, mobile, program, source, owner_name, lost_reason, updated_at")
    .eq("stage", "rejected_lost")
    .order("updated_at", { ascending: false })
    .limit(100);
  if (reason) query = query.eq("lost_reason", reason);
  const { data: list } = await query;

  const counts: Record<string, number> = {};
  (list ?? []).forEach((l) => {
    counts[l.lost_reason ?? "অন্যান্য"] = (counts[l.lost_reason ?? "অন্যান্য"] ?? 0) + 1;
  });

  return (
    <div className="space-y-4">
      <PageTitle title="হারানো লিড" subtitle={`${list?.length ?? 0}টি হারানো লিড`} />

      <Card>
        <div className="flex flex-wrap gap-2">
          <Link href="/lost" className={`text-sm font-semibold rounded-full px-3 py-1.5 ${!reason ? "bg-su-purple text-white" : "bg-slate-100"}`}>সব</Link>
          {LOST_REASONS.map((r) => (
            <Link
              key={r}
              href={`/lost?reason=${encodeURIComponent(r)}`}
              className={`text-sm font-semibold rounded-full px-3 py-1.5 ${reason === r ? "bg-su-purple text-white" : "bg-slate-100"}`}
            >
              {r}
            </Link>
          ))}
        </div>
      </Card>

      <Card>
        <h2 className="font-bold mb-2">কারণ অনুযায়ী</h2>
        {Object.keys(counts).length === 0 ? (
          <EmptyState text="কোনো হারানো লিড নেই।" />
        ) : (
          <ul className="divide-y">
            {Object.entries(counts)
              .sort((a, b) => b[1] - a[1])
              .map(([r, c]) => (
                <li key={r} className="py-2 text-sm flex justify-between">
                  <span>{r}</span>
                  <span className="font-bold">{c}</span>
                </li>
              ))}
          </ul>
        )}
      </Card>

      {(list ?? []).length === 0 ? (
        <Card><EmptyState text="এই ফিল্টারে কোনো হারানো লিড নেই।" /></Card>
      ) : (
        <div className="space-y-2">
          {(list ?? []).map((l) => (
            <Link key={l.id} href={`/leads/${l.id}`}>
              <Card className="hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold truncate">{l.name}</p>
                    <p className="text-sm text-slate-600">
                      {l.mobile} • {l.program || "—"} • {SOURCE_LABELS[l.source as keyof typeof SOURCE_LABELS] ?? l.source}
                    </p>
                    <p className="text-xs text-slate-500">
                      দায়িত্বে: {l.owner_name || "—"} • {formatDateTimeBn(l.updated_at)}
                    </p>
                  </div>
                  <Badge tone="red">{l.lost_reason || "অন্যান্য"}</Badge>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
