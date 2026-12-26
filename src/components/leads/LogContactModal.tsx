"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { LeadStage } from "@/lib/types";
import {
  logContact,
  changeStageDetail,
  markAsLost,
  setFollowUp,
  reassignOfficer,
  scheduleVisit,
  type LeadDetailActionResult,
} from "@/app/(app)/leads/[id]/actions";
import { LOG_CONTACT_STAGES } from "@/app/(app)/leads/[id]/stage-labels";

/* ------------------------------------------------------------------ */
/* Shared bits                                                         */
/* ------------------------------------------------------------------ */

const OUTCOMES = [
  "Answered/Connected",
  "No Answer",
  "Busy",
  "Wrong Number",
  "Call Back Later",
  "Not Interested",
];

const PROSPECTS: { value: string; label: string; cls: string; activeCls: string }[] = [
  { value: "positive", label: "Positive", cls: "border-green-500 text-green-700", activeCls: "bg-green-600 text-white border-green-600" },
  { value: "maybe", label: "Maybe", cls: "border-amber-500 text-amber-700", activeCls: "bg-amber-500 text-white border-amber-500" },
  { value: "negative", label: "Negative", cls: "border-red-500 text-red-700", activeCls: "bg-red-600 text-white border-red-600" },
  { value: "declined", label: "Declined", cls: "border-slate-400 text-slate-600", activeCls: "bg-slate-600 text-white border-slate-600" },
];

const LOST_REASONS = [
  "Course Changed",
  "Not interested",
  "Financial Issue",
  "Wrong Number",
  "No Response",
  "Already Admitted Elsewhere",
  "Family Issue",
  "No Follow-up Required",
  "Low GPA",
  "Already Admitted",
  "Location Issue",
  "Bad Contact",
  "Other",
];

const STAGE_OPTIONS: { value: LeadStage; label: string }[] = [
  { value: "new_lead", label: "New Lead" },
  { value: "in_contact", label: "Stay In Contact" },
  { value: "hot_call", label: "Hot Call" },
  { value: "visit_scheduled", label: "Schedule Visit" },
  { value: "visited", label: "Visited" },
  { value: "admitted", label: "Admission Confirmed" },
  { value: "rejected_lost", label: "Lost" },
];

const CAMPUSES = [
  { value: "panthapath", label: "Panthapath" },
  { value: "mohakhali", label: "Mohakhali" },
  { value: "uttara", label: "Uttara" },
];

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const inputCls = "w-full rounded-xl border border-slate-300 px-3 py-2.5 bg-white text-sm";
const labelCls = "block text-sm font-semibold mb-1";
const btnNavy = "inline-flex items-center gap-1.5 bg-slate-800 hover:bg-slate-900 text-white font-semibold rounded-lg px-3.5 py-2 text-sm";
const btnBlue = "inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg px-3.5 py-2 text-sm";
const btnGreen = "inline-flex items-center gap-1.5 bg-green-600 hover:bg-green-700 text-white font-semibold rounded-lg px-3.5 py-2 text-sm";
const btnGhost = "inline-flex items-center gap-1.5 bg-white border border-slate-300 font-semibold rounded-lg px-3.5 py-2 text-sm";

function ActionResult({ state }: { state: LeadDetailActionResult }) {
  if (state.ok) return <p className="text-sm font-semibold text-green-700">Saved.</p>;
  if (state.error) return <p className="text-sm font-semibold text-red-700">{state.error}</p>;
  return null;
}

/* ------------------------------------------------------------------ */
/* Log Contact modal (spec section 4)                                  */
/* ------------------------------------------------------------------ */

export type Channel = "call" | "whatsapp" | "sms" | "email";

export function LogContactModal({
  leadId,
  leadName,
  open,
  presetChannel,
  onClose,
}: {
  leadId: string;
  leadName: string;
  open: boolean;
  presetChannel: Channel;
  onClose: () => void;
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(logContact, {
    ok: false,
  } as LeadDetailActionResult);
  const [channel, setChannel] = useState<Channel>(presetChannel);
  const [prospects, setProspects] = useState<string>("");
  const closedRef = useRef(false);

  // Sync the preset channel every time the modal opens.
  useEffect(() => {
    if (open) {
      setChannel(presetChannel);
      closedRef.current = false;
    }
  }, [open, presetChannel]);

  useEffect(() => {
    if (state.ok && open && !closedRef.current) {
      closedRef.current = true;
      onClose();
      router.refresh();
    }
  }, [state, open, onClose, router]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Log Contact">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-5">
        <h2 className="text-lg font-bold">Log Contact</h2>
        <p className="text-sm text-slate-500 mt-0.5">
          Log a call, WhatsApp, SMS or email for {leadName}.
        </p>

        <form action={formAction} className="space-y-4 mt-4">
          <input type="hidden" name="lead_id" value={leadId} />
          <input type="hidden" name="prospects" value={prospects} />

          <div>
            <label className={labelCls} htmlFor="log-channel">Channel *</label>
            <select
              id="log-channel"
              name="channel"
              value={channel}
              onChange={(e) => setChannel(e.target.value as Channel)}
              className={inputCls}
              required
            >
              <option value="call">Call</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="sms">SMS</option>
              <option value="email">Email</option>
            </select>
          </div>

          <div>
            <label className={labelCls} htmlFor="log-outcome">Outcome *</label>
            <select id="log-outcome" name="outcome" className={inputCls} required defaultValue="">
              <option value="" disabled>Select an outcome</option>
              {OUTCOMES.map((o) => (
                <option key={o} value={o}>{o}</option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls} htmlFor="log-summary">Call Summary</label>
            <textarea
              id="log-summary"
              name="summary"
              rows={3}
              placeholder="Write a short summary of the conversation..."
              className={inputCls}
            />
          </div>

          <div>
            <span className={labelCls}>Prospects *</span>
            <div className="flex flex-wrap gap-2 mt-1">
              {PROSPECTS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => setProspects(p.value)}
                  className={`rounded-lg border-2 px-4 py-2 text-sm font-semibold ${
                    prospects === p.value ? p.activeCls : p.cls + " bg-white"
                  }`}
                  aria-pressed={prospects === p.value}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className={labelCls} htmlFor="log-stage">Move to stage *</label>
            <select
              id="log-stage"
              name="stage"
              className={inputCls + " disabled:bg-slate-100 disabled:text-slate-400"}
              required
              disabled={!prospects}
              defaultValue=""
            >
              <option value="" disabled>Select a stage</option>
              {LOG_CONTACT_STAGES.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
            {!prospects && (
              <p className="text-xs text-slate-500 mt-1">
                Please select a prospect first to unlock this field.
              </p>
            )}
          </div>

          <div>
            <span className={labelCls}>Next Follow-up *</span>
            <div className="flex gap-2">
              <input type="date" name="followup_date" defaultValue={todayISO()} required className={inputCls} />
              <input type="time" name="followup_time" defaultValue="11:00" required className={inputCls} />
            </div>
          </div>

          <ActionResult state={state} />

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className={btnGhost}>
              Close
            </button>
            <button type="submit" disabled={pending} className={btnBlue + " disabled:opacity-60"}>
              {pending ? "Saving..." : "Log Contact"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Header band + action buttons (client interactivity for the page)    */
/* ------------------------------------------------------------------ */

export interface OfficerOption {
  id: string;
  full_name: string;
}

export function LeadDetailActions({
  leadId,
  leadName,
  leadStage,
  leadMobile,
  writable,
  isAdmin,
  officers,
}: {
  leadId: string;
  leadName: string;
  leadStage: LeadStage;
  leadMobile: string;
  writable: boolean;
  isAdmin: boolean;
  officers: OfficerOption[];
}) {
  const router = useRouter();
  const [starred, setStarred] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalChannel, setModalChannel] = useState<Channel>("call");
  const [actionOpen, setActionOpen] = useState(false);
  const [actionView, setActionView] = useState<"menu" | "stage" | "lost" | "reassign">("menu");
  const [followUpOpen, setFollowUpOpen] = useState(false);
  const [visitOpen, setVisitOpen] = useState(false);

  const [followUpState, followUpAction, followUpPending] = useActionState(setFollowUp, {
    ok: false,
  } as LeadDetailActionResult);
  const [lostState, lostAction, lostPending] = useActionState(markAsLost, {
    ok: false,
  } as LeadDetailActionResult);
  const [stageState, stageAction, stagePending] = useActionState(changeStageDetail, {
    ok: false,
  } as LeadDetailActionResult);
  const [reassignState, reassignAction, reassignPending] = useActionState(reassignOfficer, {
    ok: false,
  } as LeadDetailActionResult);
  const [visitState, visitAction, visitPending] = useActionState(scheduleVisit, {
    ok: false,
  } as LeadDetailActionResult);

  useEffect(() => {
    if (followUpState.ok) {
      setFollowUpOpen(false);
      router.refresh();
    }
  }, [followUpState, router]);
  useEffect(() => {
    if (lostState.ok) {
      setActionOpen(false);
      setActionView("menu");
      router.refresh();
    }
  }, [lostState, router]);
  useEffect(() => {
    if (stageState.ok) {
      setActionOpen(false);
      setActionView("menu");
      router.refresh();
    }
  }, [stageState, router]);
  useEffect(() => {
    if (reassignState.ok) {
      setActionOpen(false);
      setActionView("menu");
      router.refresh();
    }
  }, [reassignState, router]);
  useEffect(() => {
    if (visitState.ok) {
      setVisitOpen(false);
      router.refresh();
    }
  }, [visitState, router]);

  const initial = leadName.trim().charAt(0).toUpperCase() || "?";

  function openModal(channel: Channel) {
    setModalChannel(channel);
    setModalOpen(true);
  }

  return (
    <>
      {/* Blue header band */}
      <div className="bg-blue-600 rounded-2xl px-5 py-5 flex flex-wrap items-center gap-4">
        <div className="w-16 h-16 rounded-full bg-white text-blue-700 text-3xl font-bold flex items-center justify-center shrink-0">
          {initial}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-white truncate">{leadName}</h1>
            <button
              type="button"
              onClick={() => setStarred((v) => !v)}
              aria-label={starred ? "Remove priority star" : "Mark as priority"}
              title="Priority (visual only — not saved)"
              className={`text-2xl leading-none ${starred ? "text-yellow-300" : "text-yellow-300/40 hover:text-yellow-300/70"}`}
            >
              ★
            </button>
          </div>
          <p className="text-sm text-blue-100 mt-0.5">{leadMobile}</p>
        </div>

        {writable && (
          <div className="flex flex-wrap gap-2 relative">
            <button type="button" onClick={() => { setFollowUpOpen((v) => !v); setVisitOpen(false); setActionOpen(false); }} className={btnNavy}>
              Set to Follow-Up
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => { setActionOpen((v) => !v); setActionView("menu"); setFollowUpOpen(false); setVisitOpen(false); }}
                className={btnBlue}
                aria-haspopup="true"
                aria-expanded={actionOpen}
              >
                Action ▾
              </button>
              {actionOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-white rounded-xl shadow-xl border border-slate-200 py-1 z-40 text-slate-800">
                  {actionView === "menu" && (
                    <>
                      <button type="button" onClick={() => setActionView("stage")} className="block w-full text-left px-4 py-2 text-sm hover:bg-slate-100">
                        Change Stage ›
                      </button>
                      <button type="button" onClick={() => setActionView("lost")} className="block w-full text-left px-4 py-2 text-sm hover:bg-slate-100">
                        Mark as Lost
                      </button>
                      {isAdmin && (
                        <button type="button" onClick={() => setActionView("reassign")} className="block w-full text-left px-4 py-2 text-sm hover:bg-slate-100">
                          Reassign Officer
                        </button>
                      )}
                    </>
                  )}
                  {actionView === "stage" && (
                    <form action={stageAction} className="p-3 space-y-2">
                      <input type="hidden" name="lead_id" value={leadId} />
                      <p className="text-sm font-semibold">Change Stage</p>
                      <select name="stage" defaultValue={leadStage} className={inputCls}>
                        {STAGE_OPTIONS.map((s) => (
                          <option key={s.value} value={s.value}>{s.label}</option>
                        ))}
                      </select>
                      <ActionResult state={stageState} />
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setActionView("menu")} className={btnGhost}>Back</button>
                        <button type="submit" disabled={stagePending} className={btnBlue + " disabled:opacity-60"}>
                          {stagePending ? "Saving..." : "Change"}
                        </button>
                      </div>
                    </form>
                  )}
                  {actionView === "lost" && (
                    <form action={lostAction} className="p-3 space-y-2">
                      <input type="hidden" name="lead_id" value={leadId} />
                      <p className="text-sm font-semibold">Mark as Lost</p>
                      <select name="lost_reason" className={inputCls} required defaultValue="">
                        <option value="" disabled>Select a lost reason</option>
                        {LOST_REASONS.map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                      <ActionResult state={lostState} />
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setActionView("menu")} className={btnGhost}>Back</button>
                        <button type="submit" disabled={lostPending} className="inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg px-3.5 py-2 text-sm disabled:opacity-60">
                          {lostPending ? "Saving..." : "Mark as Lost"}
                        </button>
                      </div>
                    </form>
                  )}
                  {actionView === "reassign" && isAdmin && (
                    <form action={reassignAction} className="p-3 space-y-2">
                      <input type="hidden" name="lead_id" value={leadId} />
                      <p className="text-sm font-semibold">Reassign Officer</p>
                      <select name="to_officer_id" className={inputCls} required defaultValue="">
                        <option value="" disabled>Select an officer</option>
                        {officers.map((o) => (
                          <option key={o.id} value={o.id}>{o.full_name}</option>
                        ))}
                      </select>
                      <ActionResult state={reassignState} />
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setActionView("menu")} className={btnGhost}>Back</button>
                        <button type="submit" disabled={reassignPending} className={btnBlue + " disabled:opacity-60"}>
                          {reassignPending ? "Saving..." : "Reassign"}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>

            <button type="button" onClick={() => openModal("call")} className={btnNavy}>
              Log Contact
            </button>
            <button type="button" onClick={() => { setVisitOpen((v) => !v); setFollowUpOpen(false); setActionOpen(false); }} className={btnNavy}>
              Visit
            </button>
            {/* "Call" opens the Log Contact modal with Channel preset to Call.
                It does NOT dial anything — no telephony exists in this CRM. */}
            <button type="button" onClick={() => openModal("call")} className={btnBlue} title="Log a call — does not dial the number">
              Call
            </button>
            <button type="button" onClick={() => openModal("whatsapp")} className={btnGreen}>
              WhatsApp
            </button>
          </div>
        )}
      </div>

      {/* Set to Follow-Up inline form */}
      {writable && followUpOpen && (
        <div className="bg-white rounded-2xl shadow-card p-4">
          <h2 className="font-bold mb-3">Set to Follow-Up</h2>
          <form action={followUpAction} className="flex flex-wrap gap-2 items-end">
            <input type="hidden" name="lead_id" value={leadId} />
            <div>
              <label className={labelCls} htmlFor="fu-date">Date</label>
              <input id="fu-date" type="date" name="followup_date" defaultValue={todayISO()} required className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="fu-time">Time</label>
              <input id="fu-time" type="time" name="followup_time" defaultValue="11:00" required className={inputCls} />
            </div>
            <button type="submit" disabled={followUpPending} className={btnBlue + " disabled:opacity-60"}>
              {followUpPending ? "Saving..." : "Set Follow-Up"}
            </button>
          </form>
          <div className="mt-2"><ActionResult state={followUpState} /></div>
        </div>
      )}

      {/* Schedule Visit inline form */}
      {writable && visitOpen && (
        <div className="bg-white rounded-2xl shadow-card p-4">
          <h2 className="font-bold mb-3">Schedule Visit</h2>
          <form action={visitAction} className="flex flex-wrap gap-2 items-end">
            <input type="hidden" name="lead_id" value={leadId} />
            <div>
              <label className={labelCls} htmlFor="visit-campus">Campus</label>
              <select id="visit-campus" name="campus" className={inputCls} required defaultValue="panthapath">
                {CAMPUSES.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="visit-date">Date</label>
              <input id="visit-date" type="date" name="visit_date" defaultValue={todayISO()} required className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="visit-time">Time</label>
              <input id="visit-time" type="time" name="visit_time" defaultValue="11:00" required className={inputCls} />
            </div>
            <div className="flex-1 min-w-48">
              <label className={labelCls} htmlFor="visit-notes">Notes</label>
              <input id="visit-notes" type="text" name="notes" placeholder="Visit notes (optional)" className={inputCls} />
            </div>
            <button type="submit" disabled={visitPending} className={btnBlue + " disabled:opacity-60"}>
              {visitPending ? "Saving..." : "Schedule Visit"}
            </button>
          </form>
          <div className="mt-2"><ActionResult state={visitState} /></div>
          <p className="text-xs text-slate-500 mt-2">
            You can also manage all visits on the <a href="/visits" className="text-blue-600 font-semibold">Visit Management</a> page.
          </p>
        </div>
      )}

      <LogContactModal
        leadId={leadId}
        leadName={leadName}
        open={modalOpen}
        presetChannel={modalChannel}
        onClose={() => setModalOpen(false)}
      />
    </>
  );
}
