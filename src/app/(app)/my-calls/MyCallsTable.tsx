"use client";

import { useState } from "react";
import Link from "next/link";
import { StagePill } from "@/components/leads/StagePill";
import { LogContactModal } from "@/components/leads/LogContactModal";
import { formatDate, formatDateTime } from "@/components/leads/format";
import type { LeadStage } from "@/lib/types";
import { programShortCode } from "@/lib/programs";

export interface MyCallRow {
  id: string;
  name: string;
  program: string;
  source: string;
  stage: LeadStage;
  ownerName: string;
  temperature: string;
  reEnquiryCount: number;
  nextFollowupAt: string | null;
  lastContactAt: string | null;
  attemptLabel: string;
  latestOutcome: string;
  latestOutcomeAgo: string;
  noteText: string;
  noteAuthor: string;
  noteAt: string | null;
  isUrgent: boolean;
  overdueDays: number;
}

const SOURCE_LABELS: Record<string, string> = {
  web: "Web",
  facebook: "Facebook",
  referral: "Referral",
  walk_in: "Walk-in",
  phone: "Phone",
};

/**
 * My Calls Today worklist table (client island): the Log Contact modal
 * and the last-note dialog need browser state. The modal is the existing
 * shared one — it logs a contact, it does NOT dial or send anything.
 */
export function MyCallsTable({
  rows,
  writable,
}: {
  rows: MyCallRow[];
  writable: boolean;
}) {
  const [logLead, setLogLead] = useState<MyCallRow | null>(null);
  const [noteLead, setNoteLead] = useState<MyCallRow | null>(null);

  return (
    <>
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto text-[13px]">
        <table className="w-full min-w-[1080px] text-left">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-4 py-3 font-semibold">Student</th>
              <th className="px-3 py-3 font-semibold">Priority</th>
              <th className="px-3 py-3 font-semibold">Last Contact</th>
              <th className="px-3 py-3 font-semibold">Last Note</th>
              <th className="px-3 py-3 font-semibold">Next Action</th>
              <th className="px-3 py-3 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-slate-100 hover:bg-slate-50 align-top">
                {/* Student */}
                <td className="px-4 py-3">
                  <Link
                    href={`/leads/${r.id}`}
                    className="font-semibold text-slate-900 hover:text-blue-600 hover:underline"
                  >
                    {r.name}
                  </Link>
                  <p className="text-slate-500 mt-0.5">{r.program ? programShortCode(r.program) : "—"}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                    <span>👤 Officer: {r.ownerName || "Unassigned"}</span>
                    <span>📣 {SOURCE_LABELS[r.source] ?? r.source}</span>
                    <StagePill stage={r.stage} />
                    {r.reEnquiryCount > 0 && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                        Re-Enquire ×{r.reEnquiryCount}
                      </span>
                    )}
                  </p>
                </td>
                {/* Priority */}
                <td className="px-3 py-3">
                  {r.isUrgent ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-700">
                      ● Urgent
                    </span>
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </td>
                {/* Last contact */}
                <td className="px-3 py-3">
                  <p className="font-semibold text-slate-800">{r.attemptLabel}</p>
                  <p className="text-slate-500 mt-0.5">
                    {r.latestOutcome ? `${r.latestOutcome} · ` : ""}
                    {r.latestOutcomeAgo}
                  </p>
                </td>
                {/* Last note */}
                <td className="px-3 py-3">
                  {r.noteText ? (
                    <button
                      type="button"
                      onClick={() => setNoteLead(r)}
                      aria-label={`View last note for ${r.name}`}
                      title="View last note"
                      className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center hover:bg-blue-700"
                    >
                      📝
                    </button>
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </td>
                {/* Next action */}
                <td className="px-3 py-3">
                  {r.nextFollowupAt ? (
                    <>
                      <p className="font-semibold text-slate-800">
                        ↩ Came back {formatDateTime(r.nextFollowupAt)} — call now
                      </p>
                      {r.overdueDays > 0 && (
                        <p className="mt-1">
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                            Follow-up · {r.overdueDays} day
                            {r.overdueDays === 1 ? "" : "s"} overdue
                          </span>
                        </p>
                      )}
                      <p className="text-xs text-slate-500 mt-1">
                        {formatDate(r.nextFollowupAt)}
                      </p>
                    </>
                  ) : (
                    <p className="font-semibold text-slate-800">
                      No follow-up set — call now
                    </p>
                  )}
                </td>
                {/* Actions */}
                <td className="px-3 py-3 text-right">
                  <button
                    type="button"
                    disabled={!writable}
                    onClick={() => setLogLead(r)}
                    title="Log a call — does not dial the number"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    ✎ Log Contact
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Log Contact modal (shared, reused as-is) */}
      {logLead && (
        <LogContactModal
          leadId={logLead.id}
          leadName={logLead.name}
          leadStage={logLead.stage}
          open={!!logLead}
          presetChannel="phone_call"
          onClose={() => setLogLead(null)}
        />
      )}

      {/* Last-note dialog */}
      {noteLead && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Last note for ${noteLead.name}`}
          onClick={() => setNoteLead(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white shadow-xl p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-bold text-base">Last note — {noteLead.name}</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {noteLead.noteAuthor || "—"}
                  {noteLead.noteAt ? ` · ${formatDateTime(noteLead.noteAt)}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNoteLead(null)}
                aria-label="Close"
                className="px-1 text-2xl leading-none text-slate-400 hover:text-slate-700"
              >
                ×
              </button>
            </div>
            <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700">
              {noteLead.noteText}
            </p>
            <div className="mt-4 text-right">
              <Link
                href={`/leads/${noteLead.id}`}
                className="text-sm font-semibold text-blue-600 hover:underline"
              >
                Open lead →
              </Link>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
