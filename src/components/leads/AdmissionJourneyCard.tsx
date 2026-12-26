"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { LeadStage } from "@/lib/types";
import { LogContactModal } from "./LogContactModal";
import {
  updateAdmissionJourney,
  type LeadDetailActionResult,
} from "@/app/(app)/leads/[id]/actions";

/* ------------------------------------------------------------------ */
/* Admission Journey card (DataBrandix screenshot 2).                  */
/* Standalone card with a blue top border: Last Contact, a Log Contact */
/* button, Prospect, Next Follow-up, Assigned Campus. Edit toggles     */
/* edit mode with Cancel / Save; Save persists the assigned campus on  */
/* leads.campus and the prospect rating (see updateAdmissionJourney —   */
/* the prospect column needs the proposal migration                    */
/* 20261226-admission-journey-parity.sql before it sticks). The        */
/* 6-step stepper from the lead detail page is kept at the top.        */
/* ------------------------------------------------------------------ */

const JOURNEY_STEPS: { value: string; label: string }[] = [
  { value: "new_lead", label: "New Lead" },
  { value: "in_contact", label: "In Contact" },
  { value: "hot_call", label: "Hot Call" },
  { value: "visit_scheduled", label: "Visit Scheduled" },
  { value: "visited", label: "Visited" },
  { value: "admitted", label: "Admitted" },
];

const CAMPUSES = [
  { value: "panthapath", label: "Panthapath" },
  { value: "mohakhali", label: "Mohakhali" },
  { value: "uttara", label: "Uttara" },
];

const PROSPECTS = [
  { value: "positive", label: "Positive" },
  { value: "maybe", label: "Maybe" },
  { value: "negative", label: "Negative" },
  { value: "declined", label: "Declined" },
];

const inputCls = "w-full rounded-xl border border-slate-300 px-3 py-2.5 bg-white text-sm disabled:bg-slate-50 disabled:text-slate-500";
const labelCls = "block text-sm font-semibold mb-1";
const btnBlue = "inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg px-3.5 py-2 text-sm disabled:opacity-60";
const btnGhost = "inline-flex items-center gap-1.5 bg-white border border-slate-300 font-semibold rounded-lg px-3.5 py-2 text-sm";

type JourneyState = LeadDetailActionResult & { warning?: string };

export function AdmissionJourneyCard({
  leadId,
  leadName,
  leadStage,
  isLost,
  lastContactText,
  prospect,
  nextFollowupText,
  campus,
  lostReason,
  writable,
}: {
  leadId: string;
  leadName: string;
  leadStage: LeadStage;
  isLost: boolean;
  /** e.g. "Phone Call — No answer · 24 Dec · 8:42 PM". */
  lastContactText: string;
  /** Latest contact's prospect rating ("" when no contact rated one). */
  prospect: string;
  nextFollowupText: string;
  campus: string | null;
  lostReason: string | null;
  writable: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [prospectSel, setProspectSel] = useState(prospect);
  const [campusSel, setCampusSel] = useState(campus ?? "");
  const [modalOpen, setModalOpen] = useState(false);
  const [state, formAction, pending] = useActionState(updateAdmissionJourney, {
    ok: false,
  } as JourneyState);

  // Leave edit mode + refresh once the save lands.
  useEffect(() => {
    if (state.ok) {
      setEditing(false);
      router.refresh();
    }
  }, [state, router]);

  const currentStepIdx = isLost ? -1 : JOURNEY_STEPS.findIndex((s) => s.value === leadStage);

  function startEdit() {
    setProspectSel(prospect);
    setCampusSel(campus ?? "");
    setEditing(true);
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 border-t-[3px] border-t-sky-500 shadow-sm p-4">
      <div className="flex items-center gap-2 mb-2">
        <span className="w-7 h-7 rounded-lg bg-sky-500 text-white flex items-center justify-center shrink-0">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-4 h-4" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 3v1.5M3 21v-6m0 0l2.77-.61a1.5 1.5 0 011.06.36l1.42 1.42a1.5 1.5 0 002.12 0l2.12-2.12a1.5 1.5 0 012.12 0l1.42 1.42a1.5 1.5 0 001.06.36L21 15m0 6V3m0 18l-6-3" />
          </svg>
        </span>
        <h2 className="font-bold text-slate-900">Admission Journey</h2>
        <button
          type="button"
          onClick={startEdit}
          disabled={!writable || editing}
          title={writable ? "Edit prospect and assigned campus" : "Viewers cannot edit the admission journey."}
          className="ml-auto inline-flex items-center gap-1 bg-white border border-slate-300 font-semibold rounded-lg px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-60"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-3.5 h-3.5" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10" />
          </svg>
          Edit
        </button>
      </div>

      {/* Stepper */}
      <div className="flex items-start mt-3 mb-4">
        {JOURNEY_STEPS.map((s, i) => {
          const done = currentStepIdx >= 0 && i <= currentStepIdx;
          return (
            <div key={s.value} className="flex-1 flex flex-col items-center relative">
              {i > 0 && (
                <span
                  className={`absolute top-[7px] right-1/2 w-full h-0.5 ${currentStepIdx >= i ? "bg-blue-500" : "bg-slate-200"}`}
                  aria-hidden="true"
                />
              )}
              <span
                className={`relative z-10 w-4 h-4 rounded-full border-2 ${
                  done ? "bg-blue-500 border-blue-500" : "bg-white border-slate-300"
                }`}
              />
              <span className={`text-[11px] mt-1.5 text-center leading-tight ${done ? "text-slate-700 font-semibold" : "text-slate-400"}`}>
                {s.label}
              </span>
            </div>
          );
        })}
        {isLost && (
          <span className="ml-2 mt-0.5 inline-flex items-center gap-1 text-xs font-semibold rounded-full px-2 py-0.5 bg-slate-100 text-slate-700 whitespace-nowrap">
            Lost
          </span>
        )}
      </div>

      <form action={formAction}>
        <input type="hidden" name="lead_id" value={leadId} />

        <div>
          <label className={labelCls} htmlFor="journey-last-contact">Last Contact</label>
          <p id="journey-last-contact" className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-700">
            {lastContactText}
          </p>
        </div>

        <div className="mt-3">
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            disabled={!writable}
            className="inline-flex items-center gap-1.5 bg-white border border-slate-300 font-semibold rounded-lg px-3 py-2 text-sm text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            <span className="w-5 h-5 rounded-md bg-blue-600 text-white flex items-center justify-center">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-3 h-3" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z" />
              </svg>
            </span>
            Log Contact
          </button>
        </div>

        <div className="mt-4">
          <label className={labelCls} htmlFor="journey-prospect">Prospect</label>
          <select
            id="journey-prospect"
            name="prospects"
            value={prospectSel}
            onChange={(e) => setProspectSel(e.target.value)}
            disabled={!editing}
            className={inputCls}
          >
            <option value="">No rating yet</option>
            {PROSPECTS.map((p) => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
        </div>

        <div className="mt-4">
          <label className={labelCls} htmlFor="journey-followup">Next Follow-up</label>
          <p id="journey-followup" className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-700">
            {nextFollowupText}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            Follow-up is set automatically when a contact is logged or a visit is recorded.
          </p>
        </div>

        <div className="mt-4">
          <label className={labelCls} htmlFor="journey-campus">Assigned Campus</label>
          <select
            id="journey-campus"
            name="campus"
            value={campusSel}
            onChange={(e) => setCampusSel(e.target.value)}
            disabled={!editing}
            className={inputCls}
          >
            <option value="">--</option>
            {CAMPUSES.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
        </div>

        {lostReason && (
          <p className="text-sm mt-4">
            <span className="text-slate-500">Lost Reason: </span>
            <span className="font-semibold">{lostReason}</span>
          </p>
        )}

        {state.error && <p className="mt-3 text-sm font-semibold text-red-700">{state.error}</p>}
        {state.warning && <p className="mt-3 text-sm font-semibold text-amber-700">{state.warning}</p>}

        {editing && (
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(false)} className={btnGhost}>
              Cancel
            </button>
            <button type="submit" disabled={pending} className={btnBlue}>
              {pending ? "Saving..." : "Save"}
            </button>
          </div>
        )}
      </form>

      <LogContactModal
        leadId={leadId}
        leadName={leadName}
        leadStage={leadStage}
        open={modalOpen}
        presetChannel="phone_call"
        onClose={() => setModalOpen(false)}
      />
    </div>
  );
}
