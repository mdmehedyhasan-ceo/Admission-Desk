import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { createConversation } from "../assets/actions";

export const dynamic = "force-dynamic";

const KIND_LABELS: Record<string, string> = {
  private: "Private",
  group: "Group",
  channel: "Channel",
};

export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const writable = canWrite(session);
  const params = await searchParams;
  const kind = params.kind ?? "";
  const supabase = await createServerSupabase();

  let query = supabase
    .from("conversations")
    .select("*")
    .order("last_at", { ascending: false, nullsFirst: false })
    .limit(100);
  if (kind) query = query.eq("kind", kind);
  const { data: convs } = await query;

  return (
    <div className="space-y-4">
      <PageTitle title="Messages" subtitle="Private, group and channel — no real-time in v1; refresh the page to see new messages" />

      <Card>
        <div className="flex flex-wrap gap-2">
          <Link href="/messages" className={`text-sm font-semibold rounded-full px-3 py-1.5 ${!kind ? "bg-[#2563EB] text-white" : "bg-slate-100"}`}>All</Link>
          {["private", "group", "channel"].map((k) => (
            <Link
              key={k}
              href={`/messages?kind=${k}`}
              className={`text-sm font-semibold rounded-full px-3 py-1.5 ${kind === k ? "bg-[#2563EB] text-white" : "bg-slate-100"}`}
            >
              {KIND_LABELS[k]}
            </Link>
          ))}
        </div>
      </Card>

      {writable && (
        <Card>
          <h2 className="font-bold mb-3">New Conversation</h2>
          <form action={createConversation} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-48">
              <label className={labelCls} htmlFor="name">Name *</label>
              <input id="name" name="name" required placeholder="Name of person / group / channel" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="kind">Type</label>
              <select id="kind" name="kind" className={inputCls}>
                <option value="private">Private</option>
                <option value="group">Group</option>
                <option value="channel">Channel</option>
              </select>
            </div>
            <button type="submit" className={btnPrimary}>Create</button>
          </form>
        </Card>
      )}

      {(convs ?? []).length === 0 ? (
        <Card><EmptyState text="No conversations yet." /></Card>
      ) : (
        <div className="space-y-2">
          {(convs ?? []).map((c) => (
            <Link key={c.id} href={`/messages/${c.id}`}>
              <Card className="hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold truncate">{c.name}</p>
                    <p className="text-sm text-slate-600 truncate">{c.last_message || "No messages yet"}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <Badge tone={c.kind === "private" ? "blue" : c.kind === "group" ? "purple" : "slate"}>
                      {KIND_LABELS[c.kind] ?? c.kind}
                    </Badge>
                    {c.last_at && <span className="text-xs text-slate-500">{formatDateTime(c.last_at)}</span>}
                  </div>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
