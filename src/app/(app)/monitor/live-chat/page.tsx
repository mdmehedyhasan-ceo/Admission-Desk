import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, EmptyState, Pill } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import type { SupportRequest } from "../monitor-lib";

export const dynamic = "force-dynamic";

/**
 * Live Support Chat — honest empty-state page backed by support_requests.
 * There is no live-chat widget, no real-time messaging and no agent
 * connected, so a selected request shows its details and states plainly
 * that no live chat session exists. Pick a request to see what the chat
 * thread will hold once a widget is connected.
 */
export default async function LiveChatPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const selectedId = params.request ?? "";
  const supabase = await createServerSupabase();

  const { data, error } = await supabase
    .from("support_requests")
    .select("*")
    .in("status", ["open", "in_progress"])
    .order("created_at", { ascending: false })
    .limit(100);
  const openRequests = (data ?? []) as SupportRequest[];
  const selected = openRequests.find((r) => r.id === selectedId) ?? null;

  return (
    <div className="space-y-4">
      <PageHeader title="Live Support Chat" breadcrumb="Monitor Center • Live Support Chat" />

      <Card>
        <p className="text-sm text-slate-600">
          Live chat is not connected — there is no chat widget, no real-time messaging and no agent online.
          This page lists the open support requests; selecting one shows what its chat thread will hold once a
          live-chat service is connected. No messages are shown because none exist.
        </p>
        {error && (
          <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3">
            The support_requests table is not set up yet — migration 20261226-fullaccess-monitor-reports.sql is
            proposal-only and has not been run.
          </p>
        )}
      </Card>

      <div className="grid md:grid-cols-3 gap-4">
        <Card>
          <h2 className="font-bold text-slate-900 mb-2">Open requests</h2>
          {openRequests.length === 0 ? (
            <EmptyState text="No open support requests." />
          ) : (
            <div className="space-y-2">
              {openRequests.map((r) => (
                <Link
                  key={r.id}
                  href={`/monitor/live-chat?request=${r.id}`}
                  className={`block rounded-lg border px-3 py-2 text-sm ${
                    selected?.id === r.id ? "border-blue-600 bg-blue-50" : "border-slate-200"
                  }`}
                >
                  <span className="font-semibold block">{r.requester_name}</span>
                  <span className="text-slate-500 block truncate">{r.subject}</span>
                  <span className="text-xs text-slate-400">
                    {r.channel} • {formatDateTime(r.created_at)}
                  </span>
                </Link>
              ))}
            </div>
          )}
          <p className="text-xs text-slate-500 mt-3">
            <Link href="/monitor/live-requests" className="text-blue-600 font-semibold">
              View all requests →
            </Link>
          </p>
        </Card>

        <div className="md:col-span-2">
          <Card>
            {selected ? (
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-bold text-slate-900">{selected.requester_name}</h2>
                  <Pill tone={selected.status === "in_progress" ? "blue" : "amber"}>
                    {selected.status.replace("_", " ")}
                  </Pill>
                </div>
                <p className="text-sm text-slate-600 mt-1">
                  {selected.subject}
                  {selected.requester_email ? ` • ${selected.requester_email}` : ""} • via {selected.channel} •{" "}
                  {formatDateTime(selected.created_at)}
                </p>
                <div className="mt-4 rounded-lg bg-slate-50 border border-slate-200 px-4 py-6">
                  <EmptyState text="No messages yet — live chat is not connected." />
                  <p className="text-xs text-slate-500 text-center">
                    When a live-chat widget is connected, this thread will show the conversation with{" "}
                    {selected.requester_name}. Until then, follow up by phone, WhatsApp or email and update the
                    request status on the Live Support Requests page.
                  </p>
                </div>
              </div>
            ) : (
              <div>
                <h2 className="font-bold text-slate-900 mb-2">Chat</h2>
                <EmptyState text="Select an open request to see its chat thread." />
                <p className="text-xs text-slate-500 mt-2 text-center">
                  What this page will show once live chat is connected: the visitor&apos;s messages, the
                  agent&apos;s replies, and the request status — in real time.
                </p>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
