import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { createZoomMeeting, updateZoomMeetingStatus } from "../../assets/actions";

export const dynamic = "force-dynamic";

function cap(s: string | null | undefined): string {
  if (!s) return "—";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export default async function ZoomMeetingsPage() {
  const session = await requireUser();
  const supabase = await createServerSupabase();

  const { data: meetings } = await supabase
    .from("zoom_meetings")
    .select("*")
    .order("start_at", { ascending: false })
    .limit(100);

  const isCoordinator =
    session.profile?.role === "super_admin" || session.profile?.role === "coordinator";

  return (
    <div className="space-y-4">
      <PageTitle title="Recruit — Zoom Meetings" subtitle={`${meetings?.length ?? 0} meetings`} />

      {isCoordinator && (
        <Card>
          <h2 className="font-bold mb-3">New Zoom Meeting</h2>
          <form action={createZoomMeeting} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-48">
              <label className={labelCls} htmlFor="title">Title *</label>
              <input id="title" name="title" required placeholder="e.g. Interview — Junior Executive" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="meeting_id">Meeting ID</label>
              <input id="meeting_id" name="meeting_id" placeholder="Zoom Meeting ID" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="host">Host</label>
              <input id="host" name="host" defaultValue={session.profile?.full_name ?? ""} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="start_at">Start *</label>
              <input id="start_at" name="start_at" type="datetime-local" required className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="end_at">End</label>
              <input id="end_at" name="end_at" type="datetime-local" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="attendees">Attendees</label>
              <input id="attendees" name="attendees" type="number" defaultValue={0} className={inputCls + " !w-24"} />
            </div>
            <button type="submit" className={btnPrimary}>Create</button>
          </form>
        </Card>
      )}

      {(meetings ?? []).length === 0 ? (
        <Card><EmptyState text="No Zoom meetings yet." /></Card>
      ) : (
        <div className="space-y-2">
          {(meetings ?? []).map((m) => (
            <Card key={m.id}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold">{m.title}</p>
                  <p className="text-sm text-slate-600">
                    Meeting ID: {m.meeting_id || "—"} • Host: {m.host || "—"} • {m.attendees} attendees
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatDateTime(m.start_at)}
                    {m.end_at ? ` – ${formatDateTime(m.end_at)}` : ""}
                  </p>
                </div>
                <Badge tone={m.status === "upcoming" ? "blue" : m.status === "finished" ? "green" : "red"}>
                  {cap(m.status)}
                </Badge>
              </div>
              {isCoordinator && m.status === "upcoming" && (
                <form action={updateZoomMeetingStatus} className="flex gap-2 mt-3">
                  <input type="hidden" name="id" value={m.id} />
                  <button type="submit" name="status" value="finished" className="bg-green-600 text-white text-sm font-bold rounded-xl px-3 py-2">Finished</button>
                  <button type="submit" name="status" value="cancelled" className="bg-white border border-red-300 text-red-700 text-sm font-semibold rounded-xl px-3 py-2">Cancel</button>
                </form>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
