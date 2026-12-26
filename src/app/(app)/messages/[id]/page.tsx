import { notFound } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { PageTitle, Card, EmptyState, BackLink, inputCls, btnPrimary } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { sendMessage } from "../../assets/actions";

export const dynamic = "force-dynamic";

const KIND_LABELS: Record<string, string> = {
  private: "Private",
  group: "Group",
  channel: "Channel",
};

export default async function ConversationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireUser();
  const writable = canWrite(session);
  const { id } = await params;
  const supabase = await createServerSupabase();

  const { data: conv } = await supabase.from("conversations").select("*").eq("id", id).single();
  if (!conv) notFound();

  const { data: messages } = await supabase
    .from("messages")
    .select("*")
    .eq("conversation_id", id)
    .order("created_at")
    .limit(200);

  return (
    <div className="space-y-4">
      <BackLink href="/messages" label="Messages" />
      <PageTitle title={conv.name} subtitle={KIND_LABELS[conv.kind] ?? conv.kind} />

      <Card>
        {(messages ?? []).length === 0 ? (
          <EmptyState text="No messages yet — write the first one." />
        ) : (
          <ul className="space-y-3">
            {(messages ?? []).map((m) => {
              const mine = m.sender_id === session.authId;
              return (
                <li key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 ${mine ? "bg-[#2563EB] text-white" : "bg-slate-100"}`}>
                    {!mine && <p className="text-xs font-bold opacity-80">{m.sender_name}</p>}
                    <p className="text-sm whitespace-pre-wrap">{m.body}</p>
                    <p className={`text-[11px] mt-1 ${mine ? "opacity-70" : "text-slate-500"}`}>
                      {formatDateTime(m.created_at)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {writable && (
        <Card>
          <form action={sendMessage} className="flex gap-2">
            <input type="hidden" name="conversation_id" value={conv.id} />
            <input name="body" required placeholder="Write a message…" className={inputCls + " flex-1"} />
            <button type="submit" className={btnPrimary}>Send</button>
          </form>
          <p className="text-xs text-slate-500 mt-2">No real-time in v1 — refresh the page to see new messages.</p>
        </Card>
      )}
    </div>
  );
}
