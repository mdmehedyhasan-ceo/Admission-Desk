import type { LeadNote } from "@/lib/types";
import { contactChannelOf, fmtDT, noteSummary, prospectsOf } from "./helpers";

/* ------------------------------------------------------------------ */
/* Activity Timeline — DataBrandix-style entries, newest first.        */
/* Entries show channel + outcome + summary, Prospects, date/time      */
/* (DD-MM-YYYY, 12-hour) and the officer name. Per-entry next          */
/* follow-ups are NOT stored in the CRM, so no follow-up line is      */
/* shown for contact entries (only follow-up notes carry one).         */
/* ------------------------------------------------------------------ */

const OUTCOME_LABELS: Record<string, string> = {
  "Answered/Connected": "Connected (talked)",
  "No Answer": "No answer",
  Busy: "Busy",
  "Wrong Number": "Wrong number",
  "Call Back Later": "Call back later",
  "Not Interested": "Not interested",
};

function channelCallLabel(kind: string, body: string): string {
  if (kind === "call") {
    // Legacy rows: kind='call' with a [WhatsApp] prefix were WhatsApp calls.
    if (body.startsWith("[WhatsApp]")) return "WhatsApp Call";
    return "Phone Call";
  }
  const channel = contactChannelOf(body);
  if (channel) return channel;
  return "Call";
}

function entryTitle(n: LeadNote): string {
  if (n.kind === "system") return n.body;
  if (n.kind === "followup") return "Follow-up";
  if (n.kind === "visit") return "Visit";
  if (n.kind === "note" && !contactChannelOf(n.body)) return "Note";
  const label = channelCallLabel(n.kind, n.body);
  const outcome = n.outcome ? OUTCOME_LABELS[n.outcome] ?? n.outcome : "";
  return outcome ? `${label} — ${outcome}` : label;
}

/** Green when the call connected, amber for plain notes, slate otherwise. */
function entryTone(n: LeadNote): string {
  if (n.outcome === "Answered/Connected" || n.outcome === "Connected (talked)")
    return "bg-green-500";
  if (n.kind === "note" && !contactChannelOf(n.body)) return "bg-amber-500";
  return "bg-slate-500";
}

export function ActivityTimeline({
  notes,
  leadCreatedAt,
}: {
  notes: LeadNote[];
  leadCreatedAt: string;
}) {
  const count = notes.length + 1; // +1 for the "Lead created" entry
  return (
    <div className="bg-white rounded-xl border border-slate-200 border-t-[3px] border-t-sky-500 shadow-sm p-4">
      <div className="flex items-center gap-2 mb-4">
        <span className="w-7 h-7 rounded-lg bg-violet-500 text-white flex items-center justify-center shrink-0">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-4 h-4" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 12h4l2.5 6 4-12 2.5 6H21" />
          </svg>
        </span>
        <h2 className="font-bold text-slate-900">Activity Timeline</h2>
        <span className="inline-block text-xs font-semibold rounded-full px-2 py-0.5 bg-violet-100 text-violet-800">
          {count}
        </span>
      </div>

      {notes.length === 0 ? (
        <p className="text-center text-slate-500 text-sm py-8">No activity yet for this lead.</p>
      ) : (
        <ol className="relative ml-3 border-l-2 border-slate-200 space-y-5">
          {notes.map((n) => {
            const summary = noteSummary(n.body);
            const prospects = prospectsOf(n.body);
            const isSystem = n.kind === "system";
            return (
              <li key={n.id} className="pl-6 relative">
                <span
                  className={`absolute -left-[13px] top-0.5 w-6 h-6 rounded-lg ${entryTone(n)} text-white flex items-center justify-center`}
                  aria-hidden="true"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-3.5 h-3.5">
                    {n.kind === "note" && !contactChannelOf(n.body) ? (
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6M9 8h6M5 3h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2z" />
                    ) : (
                      <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z" />
                    )}
                  </svg>
                </span>
                <p className="text-sm font-semibold text-slate-900 leading-snug">{entryTitle(n)}</p>
                {!isSystem && summary && (
                  <p className="text-sm text-slate-500 mt-0.5">Call Summary: {summary}</p>
                )}
                {!isSystem && prospects && (
                  <p className="text-sm text-slate-500">Prospects: {prospects}</p>
                )}
                {n.kind === "followup" && (
                  <p className="text-sm text-slate-500 mt-0.5">{n.body}</p>
                )}
                {n.kind === "visit" && (
                  <p className="text-sm text-slate-500 mt-0.5">{n.body}</p>
                )}
                <p className="text-sm text-slate-500 mt-0.5">
                  {fmtDT(n.created_at)} · {n.author_name || "System"}
                </p>
              </li>
            );
          })}
          <li className="pl-6 relative">
            <span className="absolute -left-[13px] top-0.5 w-6 h-6 rounded-lg bg-slate-400 text-white flex items-center justify-center" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-3.5 h-3.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </span>
            <p className="text-sm font-semibold text-slate-900 leading-snug">Lead created</p>
            <p className="text-sm text-slate-500 mt-0.5">{fmtDT(leadCreatedAt)}</p>
          </li>
        </ol>
      )}
    </div>
  );
}
