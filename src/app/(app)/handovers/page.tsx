import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, btnPrimary } from "@/components/ui";
import { formatDateTimeBn } from "@/lib/format";
import { markHandoverDone } from "./actions";

export const dynamic = "force-dynamic";

export default async function HandoversPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const status = params.status ?? "";
  const supabase = await createServerSupabase();

  let query = supabase
    .from("handovers")
    .select("*")
    .order("handed_at", { ascending: false })
    .limit(100);
  if (status) query = query.eq("status", status);
  const { data: list } = await query;

  const writable = canWrite(session);

  return (
    <div className="space-y-4">
      <PageTitle title="হ্যান্ডওভার" subtitle={`${list?.length ?? 0}টি হ্যান্ডওভার`} />
      <Card>
        <div className="flex flex-wrap gap-2">
          <Link href="/handovers" className={`text-sm font-semibold rounded-full px-3 py-1.5 ${!status ? "bg-su-purple text-white" : "bg-slate-100"}`}>সব</Link>
          <Link href="/handovers?status=to_call" className={`text-sm font-semibold rounded-full px-3 py-1.5 ${status === "to_call" ? "bg-su-purple text-white" : "bg-slate-100"}`}>To Call</Link>
          <Link href="/handovers?status=done" className={`text-sm font-semibold rounded-full px-3 py-1.5 ${status === "done" ? "bg-su-purple text-white" : "bg-slate-100"}`}>Done</Link>
        </div>
      </Card>

      {(list ?? []).length === 0 ? (
        <Card><EmptyState text="কোনো হ্যান্ডওভার নেই। লিডের বিস্তারিত পাতা থেকে হ্যান্ডওভার করুন।" /></Card>
      ) : (
        <div className="space-y-2">
          {(list ?? []).map((h) => (
            <Card key={h.id}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold">
                    <Link href={`/leads/${h.lead_id}`} className="hover:text-su-purple">{h.lead_name}</Link>
                  </p>
                  <p className="text-sm text-slate-600">
                    {h.program} • থেকে: {h.from_officer} • কাছে: {h.to_officer_name}
                  </p>
                  <p className="text-xs text-slate-500">{formatDateTimeBn(h.handed_at)}</p>
                </div>
                <Badge tone={h.status === "to_call" ? "amber" : "green"}>
                  {h.status === "to_call" ? "To Call" : "Done"}
                </Badge>
              </div>
              {writable && h.status === "to_call" && (
                <form action={markHandoverDone} className="mt-3">
                  <input type="hidden" name="id" value={h.id} />
                  <button type="submit" className={btnPrimary}>✅ কল সম্পন্ন — Done করুন</button>
                </form>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
