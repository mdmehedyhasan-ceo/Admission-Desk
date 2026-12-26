"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import {
  fixNumber,
  cantFix,
  type BadContactsActionResult,
} from "@/app/(app)/bad-contacts/actions";

const INITIAL_STATE: BadContactsActionResult = { ok: false };

/**
 * Row actions for one Bad Contacts row: View (lead detail), Fix Number
 * (inline dialog with the current number prefilled), Can't Fix (hands the
 * lead back to the owner). Viewers and users who are neither the owner
 * nor a Super Admin / Coordinator see View only.
 */
export function BadContactsRowActions({
  leadId,
  leadName,
  currentMobile,
  canAct,
}: {
  leadId: string;
  leadName: string;
  currentMobile: string;
  canAct: boolean;
}) {
  const [fixOpen, setFixOpen] = useState(false);
  const [fixState, fixAction, fixPending] = useActionState(fixNumber, INITIAL_STATE);
  const [cantFixState, cantFixAction, cantFixPending] = useActionState(cantFix, INITIAL_STATE);

  useEffect(() => {
    if (fixState.ok) setFixOpen(false);
  }, [fixState.ok]);

  const viewBtn =
    "inline-flex items-center gap-1 rounded-lg border border-blue-600 bg-white px-2.5 py-1.5 text-xs font-semibold text-blue-600 hover:bg-blue-50 whitespace-nowrap";
  const fixBtn =
    "inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap";
  const cantFixBtn =
    "inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap";

  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      <Link href={`/leads/${leadId}`} className={viewBtn}>
        👁 View
      </Link>

      {canAct ? (
        <>
          <button type="button" onClick={() => setFixOpen(true)} className={fixBtn}>
            🔧 Fix Number
          </button>
          <form
            action={cantFixAction}
            onSubmit={(e) => {
              if (
                !window.confirm(
                  `Hand "${leadName}" back to the owner as unfixable? This records a note and sets the lost reason to "Bad contact" only if none is set. The lead stays in this worklist until a newer call with a different outcome is logged.`
                )
              ) {
                e.preventDefault();
              }
            }}
          >
            <input type="hidden" name="lead_id" value={leadId} />
            <button type="submit" disabled={cantFixPending} className={cantFixBtn}>
              👤 Can&apos;t Fix
            </button>
          </form>
        </>
      ) : (
        <span className="text-xs text-slate-400 whitespace-nowrap">Read-only</span>
      )}

      {cantFixState.error && (
        <p className="w-full text-right text-xs font-semibold text-red-600">
          {cantFixState.error}
        </p>
      )}

      {fixOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Fix number for ${leadName}`}
          onClick={() => setFixOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-slate-900">Fix Number — {leadName}</h3>
            <p className="mt-1 text-sm text-slate-500">
              Current number: <span className="font-semibold text-slate-700">{currentMobile || "—"}</span>
            </p>
            <form action={fixAction} className="mt-4 space-y-3">
              <input type="hidden" name="lead_id" value={leadId} />
              <label className="block">
                <span className="block text-sm font-semibold mb-1 text-slate-700">
                  New mobile number
                </span>
                <input
                  type="tel"
                  name="new_mobile"
                  defaultValue={currentMobile}
                  required
                  autoFocus
                  placeholder="01XXXXXXXXX"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                />
              </label>
              <p className="text-xs text-slate-500">
                11 digits starting with 01, different from the current number.
                Saving updates the number and records a note — the lead stays
                in this worklist until a new call is logged with a different
                outcome.
              </p>
              {fixState.error && (
                <p className="text-sm font-semibold text-red-600">{fixState.error}</p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFixOpen(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={fixPending}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {fixPending ? "Saving…" : "Save Number"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
