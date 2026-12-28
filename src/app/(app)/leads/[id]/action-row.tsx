"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { LeadStage } from "@/lib/types";
import {
  findTeamMember,
  teamMemberLabel,
  teamMemberOptionValue,
  type TeamMember,
} from "@/lib/team-member-options";
import {
  LogContactModal,
  type Channel,
  type OfficerOption,
} from "@/components/leads/LogContactModal";
import {
  changeStageDetail,
  markAsLost,
  reassignOfficer,
  scheduleVisit,
  setFollowUp,
  type LeadDetailActionResult,
} from "./actions";

/* ------------------------------------------------------------------ */
/* Action row (DataBrandix order): Call / WhatsApp / Send / SMS /      */
/* Documents / Edit Info / Log Contact / Upload / overflow menu.       */
/*                                                                     */
/* Call, WhatsApp, SMS and Send open the existing Log Contact modal    */
/* with the channel preset — they log a contact, they do NOT dial or   */
/* send anything (no telephony / messaging exists in this CRM).        */
/* Documents, Upload and Edit Info have no backend yet, so they show  */
/* an honest inline note instead of pretending to work. The overflow   */
/* menu keeps the stage / lost / follow-up / visit / reassign forms    */
/* that the old header band provided.                                  */
/* ------------------------------------------------------------------ */

const STAGE_OPTIONS: { value: LeadStage; label: string }[] = [
  { value: "new_lead", label: "New Lead" },
  { value: "in_contact", label: "Stay In Contact" },
  { value: "hot_call", label: "Hot Call" },
  { value: "visit_scheduled", label: "Schedule Visit" },
  { value: "visited", label: "Visited" },
  { value: "admitted", label: "Admission Confirmed" },
  { value: "rejected_lost", label: "Lost" },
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
const btnBlue = "inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg px-3.5 py-2 text-sm";
const btnGhost = "inline-flex items-center gap-1.5 bg-white border border-slate-300 font-semibold rounded-lg px-3.5 py-2 text-sm";

function Icon({ d, className = "w-4 h-4" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
  );
}

const PHONE_D =
  "M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z";
const CHAT_D =
  "M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H12m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 01-2.555-.337A5.972 5.972 0 015.41 20.97a5.969 5.969 0 01-.474-.065 4.48 4.48 0 00.978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25z";
const SEND_D = "M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5";
const DOC_D =
  "M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z";
const PENCIL_D =
  "M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10";
const UPLOAD_D =
  "M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5";

function ActionResult({ state }: { state: LeadDetailActionResult }) {
  if (state.ok) return <p className="text-sm font-semibold text-green-700">Saved.</p>;
  if (state.error) return <p className="text-sm font-semibold text-red-700">{state.error}</p>;
  return null;
}

type MenuView = "menu" | "stage" | "lost" | "followup" | "visit" | "reassign";
type InfoKind = "documents" | "upload" | "edit" | null;

const INFO_TEXT: Record<Exclude<InfoKind, null>, string> = {
  documents: "No documents stored for this lead yet. Document storage is not set up in the CRM.",
  upload: "File upload is not set up in the CRM yet, so no file can be attached to this lead.",
  edit: "Editing lead details is not available yet — there is no edit form for this lead.",
};

export function LeadDetailActionRow({
  leadId,
  leadName,
  leadStage,
  writable,
  isAdmin,
  canAdmit = true,
  viewerRole,
  officers,
  teamMembers,
}: {
  leadId: string;
  leadName: string;
  leadStage: LeadStage;
  writable: boolean;
  isAdmin: boolean;
  /** Accepted for the page's call-site but no longer used here:
   *  handover is only via Log Contact → Schedule Visit (deep dive §3.4),
   *  so no standalone handover button or Positive gate lives on this row. */
  isPositive: boolean;
  /** Counselors cannot admit (deep dive §3.5) — the Log Contact modal
      hides its Admit option when this is false. Defaults to true so
      older call sites keep working. */
  canAdmit?: boolean;
  /** Role of the current user, passed through to the Log Contact modal
   *  for its role-dependent channels / outcomes (deep dive §3.3). */
  viewerRole?: string;
  /** Login accounts for the Log Contact modal's handover picker. */
  officers: OfficerOption[];
  /** All Active employees (fetchTeamMembers) — Reassign Officer options. */
  teamMembers: TeamMember[];
}) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);
  const [modalChannel, setModalChannel] = useState<Channel>("call");
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuView, setMenuView] = useState<MenuView>("menu");
  const [info, setInfo] = useState<InfoKind>(null);
  const [reassignTo, setReassignTo] = useState("");
  const selectedReassign = findTeamMember(teamMembers, reassignTo);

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
      setMenuOpen(false);
      setMenuView("menu");
      router.refresh();
    }
  }, [followUpState, router]);
  useEffect(() => {
    if (lostState.ok) {
      setMenuOpen(false);
      setMenuView("menu");
      router.refresh();
    }
  }, [lostState, router]);
  useEffect(() => {
    if (stageState.ok) {
      setMenuOpen(false);
      setMenuView("menu");
      router.refresh();
    }
  }, [stageState, router]);
  useEffect(() => {
    if (reassignState.ok) {
      setMenuOpen(false);
      setMenuView("menu");
      setReassignTo("");
      router.refresh();
    }
  }, [reassignState, router]);
  useEffect(() => {
    if (visitState.ok) {
      setMenuOpen(false);
      setMenuView("menu");
      router.refresh();
    }
  }, [visitState, router]);

  function openModal(channel: Channel) {
    if (!writable) return;
    setModalChannel(channel);
    setModalOpen(true);
    setInfo(null);
  }

  function showInfo(kind: Exclude<InfoKind, null>) {
    setInfo((prev) => (prev === kind ? null : kind));
    setMenuOpen(false);
  }

  const rowBtn =
    "inline-flex items-center gap-1.5 bg-white border border-slate-300 font-semibold rounded-lg px-3 py-2 text-sm text-slate-800 hover:bg-slate-50 disabled:opacity-50";

  return (
    <>
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm px-3 py-2.5 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => openModal("call")} disabled={!writable} title="Log a call — does not dial the number" className={rowBtn}>
          <span className="w-5 h-5 rounded-md bg-blue-600 text-white flex items-center justify-center"><Icon d={PHONE_D} className="w-3 h-3" /></span>
          Call
        </button>
        <button type="button" onClick={() => openModal("whatsapp_message")} disabled={!writable} title="Log a WhatsApp message — the CRM does not send messages itself" className={rowBtn}>
          <span className="w-5 h-5 rounded-md bg-green-600 text-white flex items-center justify-center"><Icon d={CHAT_D} className="w-3 h-3" /></span>
          WhatsApp
        </button>
        <button type="button" onClick={() => openModal("whatsapp_message")} disabled={!writable} title="Log a WhatsApp message — the CRM does not send messages itself" className="inline-flex items-center gap-1.5 bg-green-600 hover:bg-green-700 text-white font-semibold rounded-lg px-3 py-2 text-sm disabled:opacity-50">
          <Icon d={SEND_D} className="w-4 h-4" />
          Send
        </button>
        <button type="button" onClick={() => openModal("sms")} disabled={!writable} title="Log an SMS — the CRM does not send messages itself" className={rowBtn}>
          <span className="w-5 h-5 rounded-md bg-sky-500 text-white flex items-center justify-center"><Icon d={CHAT_D} className="w-3 h-3" /></span>
          SMS
        </button>
        <button type="button" onClick={() => showInfo("documents")} className={rowBtn}>
          <span className="w-5 h-5 rounded-md bg-amber-500 text-white flex items-center justify-center"><Icon d={DOC_D} className="w-3 h-3" /></span>
          Documents
        </button>
        <span className="w-px h-6 bg-slate-200 mx-1" aria-hidden="true" />
        <button type="button" onClick={() => showInfo("edit")} className={rowBtn}>
          <span className="w-5 h-5 rounded-md bg-slate-500 text-white flex items-center justify-center"><Icon d={PENCIL_D} className="w-3 h-3" /></span>
          Edit Info
        </button>
        <button type="button" onClick={() => openModal("call")} disabled={!writable} title="Log a call, WhatsApp, SMS or email" className={btnBlue}>
          <Icon d={PHONE_D} className="w-4 h-4" />
          Log Contact
        </button>
        <button type="button" onClick={() => showInfo("upload")} className={rowBtn}>
          <span className="w-5 h-5 rounded-md bg-violet-500 text-white flex items-center justify-center"><Icon d={UPLOAD_D} className="w-3 h-3" /></span>
          Upload
        </button>

        {writable && (
          <div className="relative ml-auto">
            <button
              type="button"
              onClick={() => {
                setMenuOpen((v) => !v);
                setMenuView("menu");
                setInfo(null);
              }}
              className="inline-flex items-center justify-center w-9 h-9 bg-white border border-slate-300 font-bold rounded-lg text-slate-700 hover:bg-slate-50"
              aria-haspopup="true"
              aria-expanded={menuOpen}
              aria-label="More actions"
            >
              ⋮
            </button>
            {menuOpen && (
              <div className="absolute right-0 mt-2 w-72 bg-white rounded-xl shadow-xl border border-slate-200 py-1 z-40 text-slate-800">
                {menuView === "menu" && (
                  <>
                    <button type="button" onClick={() => setMenuView("stage")} className="block w-full text-left px-4 py-2 text-sm hover:bg-slate-100">
                      Change Stage ›
                    </button>
                    <button type="button" onClick={() => setMenuView("lost")} className="block w-full text-left px-4 py-2 text-sm hover:bg-slate-100">
                      Mark as Lost
                    </button>
                    <button type="button" onClick={() => setMenuView("followup")} className="block w-full text-left px-4 py-2 text-sm hover:bg-slate-100">
                      Set to Follow-Up
                    </button>
                    <button type="button" onClick={() => setMenuView("visit")} className="block w-full text-left px-4 py-2 text-sm hover:bg-slate-100">
                      Schedule Visit
                    </button>
                    {isAdmin && (
                      <button type="button" onClick={() => setMenuView("reassign")} className="block w-full text-left px-4 py-2 text-sm hover:bg-slate-100">
                        Reassign Officer
                      </button>
                    )}
                  </>
                )}
                {menuView === "stage" && (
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
                      <button type="button" onClick={() => setMenuView("menu")} className={btnGhost}>Back</button>
                      <button type="submit" disabled={stagePending} className={btnBlue + " disabled:opacity-60"}>
                        {stagePending ? "Saving..." : "Change"}
                      </button>
                    </div>
                  </form>
                )}
                {menuView === "lost" && (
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
                      <button type="button" onClick={() => setMenuView("menu")} className={btnGhost}>Back</button>
                      <button type="submit" disabled={lostPending} className="inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg px-3.5 py-2 text-sm disabled:opacity-60">
                        {lostPending ? "Saving..." : "Mark as Lost"}
                      </button>
                    </div>
                  </form>
                )}
                {menuView === "followup" && (
                  <form action={followUpAction} className="p-3 space-y-2">
                    <input type="hidden" name="lead_id" value={leadId} />
                    <p className="text-sm font-semibold">Set to Follow-Up</p>
                    <div>
                      <label className={labelCls} htmlFor="fu-date">Date</label>
                      <input id="fu-date" type="date" name="followup_date" defaultValue={todayISO()} required className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls} htmlFor="fu-time">Time</label>
                      <input id="fu-time" type="time" name="followup_time" defaultValue="11:00" required className={inputCls} />
                    </div>
                    <ActionResult state={followUpState} />
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setMenuView("menu")} className={btnGhost}>Back</button>
                      <button type="submit" disabled={followUpPending} className={btnBlue + " disabled:opacity-60"}>
                        {followUpPending ? "Saving..." : "Set Follow-Up"}
                      </button>
                    </div>
                  </form>
                )}
                {menuView === "visit" && (
                  <form action={visitAction} className="p-3 space-y-2">
                    <input type="hidden" name="lead_id" value={leadId} />
                    <p className="text-sm font-semibold">Schedule Visit</p>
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
                    <div>
                      <label className={labelCls} htmlFor="visit-notes">Notes</label>
                      <input id="visit-notes" type="text" name="notes" placeholder="Visit notes (optional)" className={inputCls} />
                    </div>
                    <ActionResult state={visitState} />
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setMenuView("menu")} className={btnGhost}>Back</button>
                      <button type="submit" disabled={visitPending} className={btnBlue + " disabled:opacity-60"}>
                        {visitPending ? "Saving..." : "Schedule Visit"}
                      </button>
                    </div>
                  </form>
                )}
                {menuView === "reassign" && isAdmin && (
                  <form action={reassignAction} className="p-3 space-y-2">
                    <input type="hidden" name="lead_id" value={leadId} />
                    <p className="text-sm font-semibold">Reassign Officer</p>
                    <select
                      name="to_officer_id"
                      className={inputCls}
                      required
                      value={reassignTo}
                      onChange={(e) => setReassignTo(e.target.value)}
                    >
                      <option value="" disabled>Select an officer</option>
                      {teamMembers.map((m) => (
                        <option key={teamMemberOptionValue(m) || m.name} value={teamMemberOptionValue(m)}>
                          {teamMemberLabel(m)}
                        </option>
                      ))}
                    </select>
                    {selectedReassign && !selectedReassign.hasProfile && (
                      <p className="text-xs text-amber-700">
                        This employee has no CRM login yet — they cannot see this lead until they
                        register and are approved. The assignment is recorded in the roster.
                      </p>
                    )}
                    <ActionResult state={reassignState} />
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setMenuView("menu")} className={btnGhost}>Back</button>
                      <button type="submit" disabled={reassignPending} className={btnBlue + " disabled:opacity-60"}>
                        {reassignPending ? "Saving..." : "Reassign"}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {info && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-start justify-between gap-3">
          <p className="text-sm text-amber-800">{INFO_TEXT[info]}</p>
          <button type="button" onClick={() => setInfo(null)} className="text-amber-800 font-bold leading-none" aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      <LogContactModal
        leadId={leadId}
        leadName={leadName}
        open={modalOpen}
        presetChannel={modalChannel}
        officers={officers}
        canAdmit={canAdmit}
        viewerRole={viewerRole}
        onClose={() => setModalOpen(false)}
      />
    </>
  );
}
