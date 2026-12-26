import { createServerSupabase } from "@/lib/supabase/server";
import { Card, StatCard } from "@/components/ui";
import { isContactLogRow, parseContactBody } from "@/components/leads/log-contact-format";
import { parseDeskRange, type DeskProps } from "./deskShared";
import { INCENTIVE_PER_ADMISSION } from "./DeskProgress";

/* ------------------------------------------------------------------ */
/* §10 — Your work this month.                                         */
/*                                                                     */
/* All counts run from the 1st of the current month until now, using   */
/* the same rules as the My Performance / home desk counts:            */
/* - Contacts logged: contact-log rows in lead_notes (kind = call, or  */
/*   kind = note with a "[Channel] Prospects: ..." header) created     */
/*   this month, authored by you (whole team for Super Admin /         */
/*   Coordinator).                                                     */
/* - Real conversations: contact logs whose outcome is                 */
/*   "Connected (talked)" — the exact outcome value the Log Contact    */
/*   form stores.                                                      */
/* - Students contacted: distinct leads with a contact log this month. */
/* - Follow-ups on time: NOT computable — the CRM stores only each     */
/*   lead's current next_followup_at, with no follow-up history, so a  */
/*   past follow-up cannot be rated on time or missed. The card says   */
/*   so instead of showing a fake number.                              */
/* - Visits completed: visits with status visited / admitted whose     */
/*   scheduled_for falls this month.                                   */
/* - Admissions: admissions rows with admitted_on this month (own:     */
/*   matched on followup_by name, as elsewhere).                       */
/* - Total talk time: sum of the "Duration: N min" lines on this       */
/*   month's contact logs (the home page's rule — calls logged         */
/*   without a duration are not counted). "N calls with a talk time"   */
/*   = call logs with a duration greater than zero.                    */
/* - Average call length: total talk time / calls with a talk time.    */
/* ------------------------------------------------------------------ */

function talkMinutesOf(body: string): number {
  const parsed = parseContactBody(body);
  const m = (parsed.duration ?? "").match(/(\d+)/);
  return m ? parseInt(m[1], 10) : 0;
}

function formatTalk(totalMinutes: number): string {
  if (totalMinutes <= 0) return "0m";
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}

function formatAvg(totalMinutes: number, calls: number): string {
  if (calls <= 0 || totalMinutes <= 0) return "0m 00s";
  const avgSeconds = Math.round((totalMinutes * 60) / calls);
  const m = Math.floor(avgSeconds / 60);
  const s = avgSeconds % 60;
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

export default async function DeskMonth({ session, teamScope, sp, member }: DeskProps) {
  const range = parseDeskRange(sp);
  const officerName = member?.name ?? session.profile?.full_name ?? "";
  const memberScoped = !!member;
  const nowIso = new Date().toISOString();
  const supabase = await createServerSupabase();

  // Contact logs this month.
  const { data: notesRaw } = await supabase
    .from("lead_notes")
    .select("id, lead_id, kind, body, outcome, author_id, created_at")
    .gte("created_at", range.startTs)
    .lte("created_at", range.endTs)
    .order("created_at", { ascending: false })
    .limit(20000);
  const monthLogs = ((notesRaw ?? []) as {
    id: string;
    lead_id: string;
    kind: string;
    body: string;
    outcome: string;
    author_id: string | null;
    created_at: string;
  }[]).filter(
    (n) => isContactLogRow(n.kind, n.body) && (teamScope || n.author_id === session.authId)
  );
  const contactsLogged = monthLogs.length;
  const realConversations = monthLogs.filter((n) => n.outcome === "Connected (talked)").length;
  const studentsContacted = new Set(monthLogs.map((n) => n.lead_id)).size;
  const talkMinutes = monthLogs.reduce((sum, n) => sum + talkMinutesOf(n.body), 0);
  const callsWithTalk = monthLogs.filter(
    (n) => n.kind === "call" && talkMinutesOf(n.body) > 0
  ).length;

  // Follow-ups that came due this month (context for the on-time card —
  // the on-time share itself is not computable, see the header note).
  let dueQ = supabase
    .from("leads")
    .select("id", { count: "exact", head: true })
    .not("next_followup_at", "is", null)
    .gte("next_followup_at", range.startTs)
    .lte("next_followup_at", nowIso)
    .not("stage", "in", '("admitted","rejected_lost")');
  if (memberScoped) dueQ = dueQ.eq("owner_id", member.id);
  else if (!teamScope) dueQ = dueQ.eq("owner_id", session.authId);
  const { count: dueThisMonth } = await dueQ;

  // Visits completed this month.
  let visitsQ = supabase
    .from("visits")
    .select("id", { count: "exact", head: true })
    .in("status", ["visited", "admitted"])
    .gte("scheduled_for", range.startTs)
    .lte("scheduled_for", range.endTs);
  if (memberScoped) visitsQ = visitsQ.eq("assigned_officer_id", member.id);
  else if (!teamScope) visitsQ = visitsQ.eq("assigned_officer_id", session.authId);
  const { count: visitsCompleted } = await visitsQ;

  // Admissions this month.
  const { data: admissionsRaw } = await supabase
    .from("admissions")
    .select("*")
    .gte("admitted_on", range.startISO)
    .lte("admitted_on", range.endISO)
    .limit(1000);
  let admissions = (admissionsRaw ?? []) as { id: string; followup_by: string }[];
  if (memberScoped || !teamScope) admissions = admissions.filter((a) => a.followup_by === officerName);
  const admissionsCount = admissions.length;

  return (
    <Card>
      <p className="text-xs font-bold tracking-widest text-blue-600">YOUR WORK</p>
      <h2 className="text-lg font-bold leading-tight mt-0.5">Your work this month</h2>
      <p className="text-sm text-slate-500 mt-0.5 mb-3">
        What you did this month, from the 1st until now ({range.label}). The
        same counts as My Performance.
      </p>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          label="Contacts logged"
          value={String(contactsLogged)}
          sub="Contact logs this month"
          tone="purple"
        />
        <StatCard
          label="Real conversations"
          value={String(realConversations)}
          sub='Contact logs with outcome "Connected (talked)"'
          tone="green"
        />
        <StatCard
          label="Students contacted"
          value={String(studentsContacted)}
          sub="Distinct leads with a contact log"
          tone="blue"
        />
        <StatCard
          label="Follow-ups on time"
          value="—"
          sub={`Not measurable — no follow-up history is stored. ${dueThisMonth ?? 0} follow-ups came due this month.`}
          tone="amber"
        />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-3">
        <StatCard
          label="Visits completed"
          value={String(visitsCompleted ?? 0)}
          sub="Visited or admitted this month"
          tone="purple"
        />
        <StatCard
          label="Admissions"
          value={String(admissionsCount)}
          sub={`Estimated ৳${(admissionsCount * INCENTIVE_PER_ADMISSION).toLocaleString("en-US")} at ৳${INCENTIVE_PER_ADMISSION} each`}
          tone="green"
        />
        <StatCard
          label="Total talk time"
          value={formatTalk(talkMinutes)}
          sub={`${callsWithTalk} calls with a talk time`}
          tone="blue"
        />
        <StatCard
          label="Average call length"
          value={formatAvg(talkMinutes, callsWithTalk)}
          sub="Total talk time / calls with a talk time"
          tone="amber"
        />
      </div>

      <p className="text-xs text-slate-500 mt-3">
        Talk time sums only the durations logged on contact records
        (“Duration: N min”); calls logged without a duration are not counted.
        Follow-up timeliness needs a follow-up history — the CRM stores only
        each lead&apos;s current next follow-up date.
      </p>
    </Card>
  );
}
