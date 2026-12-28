"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, Badge } from "@/components/ui";
import { SOURCES } from "@/lib/constants";
import {
  findTeamMember,
  teamMemberLabel,
  teamMemberOptionValue,
  type TeamMember,
} from "@/lib/team-member-options";
import {
  updateStudentContact,
  type UpdateStudentContactResult,
} from "@/app/(app)/leads/[id]/actions";

/* ------------------------------------------------------------------ */
/* Student & Contact card with a working Edit form.                    */
/*                                                                     */
/* The old CardHead Edit button was hardcoded `disabled` — there was   */
/* no edit form. This card owns its own header button (enabled for    */
/* writable users, read-only otherwise) and toggles an inline edit    */
/* form, matching the AdmissionJourneyCard pattern. Save persists      */
/* through updateStudentContact in app/(app)/leads/[id]/actions.ts.   */
/*                                                                     */
/* Live columns: name, mobile (+ mobile_digits), email, source,       */
/* owner_id / owner_name. Proposal-only columns (the save attempts    */
/* them and warns instead of failing when the migration has not run):  */
/* guardian name/phone -> leads.parent_name / parent_phone             */
/*   (20261225-databrandix-parity.sql §1), WhatsApp toggle ->          */
/*   leads.whatsapp_on_mobile (20261226-add-lead-parity.sql),          */
/* referrer -> leads.referrer_name (20261226-lead-detail-parity.sql    */
/*   §2, falling back to admissions.referred_by when an admissions    */
/*   row exists). Education Counselor has no column and shows as      */
/*   "--". Owner / Added By (2026-12-28): the pickers list ALL Active  */
/*   employees from the directory (teamMembers prop) — including       */
/*   employees with no CRM login yet, labelled "(no CRM login yet)".   */
/*   With a login the save sets owner_id (+ added_by_id); without one  */
/*   it sets owner_employee_id (+ added_by_employee_id) and leaves the */
/*   auth id NULL — but only after proposal migration                  */
/*   20261228-lead-owner-employee.sql runs. Until then a no-login pick */
/*   is refused by the save action with an honest message naming the   */
/*   migration, and a with-login pick works exactly as before (see     */
/*   src/lib/lead-owner.ts).                                           */
/* "Reason for source change" (DataBrandix modal) shows only when the */
/* source is changed. There is NO finance-history store in this CRM   */
/* (grep: no finance_history in supabase/ or src/), so the reason is  */
/* recorded as a lead_notes system row on the Activity timeline by    */
/* updateStudentContact — DataBrandix keeps it in the finance         */
/* history, and a dedicated store here is a decision for BOSS, not    */
/* something invented silently. The form carries the modal's exact    */
/* helper text plus a one-line note saying where it is actually kept. */
/* ------------------------------------------------------------------ */

const TOP_BORDER = "border-t-[3px] border-t-sky-500";
const inputCls =
  "w-full rounded-lg border border-slate-300 px-3 py-2 bg-white text-sm disabled:bg-slate-50 disabled:text-slate-500";
const labelCls = "block text-sm font-semibold mb-1";
const btnBlue =
  "inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg px-3.5 py-2 text-sm disabled:opacity-60";
const btnGhost =
  "inline-flex items-center gap-1.5 bg-white border border-slate-300 font-semibold rounded-lg px-3.5 py-2 text-sm";

export interface StudentContactLead {
  id: string;
  name: string;
  mobile: string;
  email: string;
  source: string;
  admissionStatus: string;
  admitted: boolean;
  stageLabel: string;
  stageTone: "green" | "red" | "amber" | "blue";
  reEnquiryCount: number;
  sourceLabel: string;
  /** "--" when no referrer is stored. */
  referrer: string;
  guardianName: string;
  guardianPhone: string;
  whatsappOnMobile: boolean;
  owner: { id: string; full_name: string; role: string } | null;
  ownerRoleLabel: string | null;
  /** Roster owner when owner_id is NULL (no-login assignment). */
  ownerEmployee: {
    employeeId: string;
    name: string;
    designation: string;
    employeeCode: string | null;
    hasProfile: boolean;
  } | null;
  ownerEmployeeId: string | null;
  /** Stored added_by_name, falling back to the first note's author. */
  addedByName: string;
  /** Picker value ("emp:<id>" / "auth:<id>") pre-selecting Added By. */
  addedByValue: string;
}

function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-2 py-2.5 border-b border-slate-100 last:border-0 text-sm">
      <dt className="w-40 shrink-0 text-slate-500">{label}</dt>
      <dd className="font-medium text-slate-900 break-words min-w-0">{children}</dd>
    </div>
  );
}

function PersonValue({ name, role }: { name: string; role: string | null }) {
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  return (
    <span className="flex items-center gap-2">
      <span className="w-7 h-7 rounded-full bg-slate-200 text-slate-600 text-xs font-bold flex items-center justify-center shrink-0">
        {initial}
      </span>
      <span>
        <span className="block leading-tight">{name}</span>
        {role && <span className="block text-xs text-slate-500 font-normal leading-tight">{role}</span>}
      </span>
    </span>
  );
}

function EditIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className="w-3.5 h-3.5"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10"
      />
    </svg>
  );
}

export function StudentContactEditCard({
  lead,
  teamMembers,
  writable,
  isAdmin,
}: {
  lead: StudentContactLead;
  /** All Active employees (fetchTeamMembers) — owner / Added By options. */
  teamMembers: TeamMember[];
  writable: boolean;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(lead.name);
  const [mobile, setMobile] = useState(lead.mobile);
  const [email, setEmail] = useState(lead.email);
  const [source, setSource] = useState(lead.source);
  const [sourceReason, setSourceReason] = useState("");
  const [referrer, setReferrer] = useState(lead.referrer === "--" ? "" : lead.referrer);
  // Owner picker value: roster id when the lead has one, else the login id.
  const initialOwnerValue = lead.ownerEmployeeId
    ? `emp:${lead.ownerEmployeeId}`
    : lead.owner?.id
      ? `auth:${lead.owner.id}`
      : "";
  const [ownerId, setOwnerId] = useState(initialOwnerValue);
  const [addedBy, setAddedBy] = useState(lead.addedByValue);
  const selectedOwner = findTeamMember(teamMembers, ownerId);
  const selectedAddedBy = findTeamMember(teamMembers, addedBy);
  const [guardianName, setGuardianName] = useState(lead.guardianName);
  const [guardianPhone, setGuardianPhone] = useState(lead.guardianPhone);
  const [whatsappOnMobile, setWhatsappOnMobile] = useState(lead.whatsappOnMobile);
  const [state, formAction, pending] = useActionState(updateStudentContact, {
    ok: false,
  } as UpdateStudentContactResult);

  // Leave edit mode + refresh once the save lands.
  useEffect(() => {
    if (state.ok) {
      setEditing(false);
      router.refresh();
    }
  }, [state, router]);

  function startEdit() {
    setName(lead.name);
    setMobile(lead.mobile);
    setEmail(lead.email);
    setSource(lead.source);
    setSourceReason("");
    setReferrer(lead.referrer === "--" ? "" : lead.referrer);
    setOwnerId(initialOwnerValue);
    setAddedBy(lead.addedByValue);
    setGuardianName(lead.guardianName);
    setGuardianPhone(lead.guardianPhone);
    setWhatsappOnMobile(lead.whatsappOnMobile);
    setEditing(true);
  }

  return (
    <Card className={TOP_BORDER}>
      <div className="flex items-center gap-2 mb-2">
        <span className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            className="w-4 h-4"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z"
            />
          </svg>
        </span>
        <h2 className="font-bold text-slate-900">Student &amp; Contact</h2>
        <button
          type="button"
          onClick={startEdit}
          disabled={!writable || editing}
          title={writable ? "Edit student and contact details" : "Viewers cannot edit this lead."}
          className="ml-auto inline-flex items-center gap-1 bg-white border border-slate-300 font-semibold rounded-lg px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-60"
        >
          <EditIcon />
          Edit
        </button>
      </div>

      {!editing ? (
        <>
          <dl>
            <FieldRow label="Name">{lead.name}</FieldRow>
            <FieldRow label="Admission Status">
              <Badge tone={lead.admitted ? "green" : "amber"}>{lead.admissionStatus}</Badge>
            </FieldRow>
            <FieldRow label="Stage">
              <span className="flex flex-wrap items-center gap-1.5">
                <Badge tone={lead.stageTone}>{lead.stageLabel}</Badge>
                {lead.reEnquiryCount > 0 && (
                  <Badge tone="amber">Re-Enquire ×{lead.reEnquiryCount}</Badge>
                )}
              </span>
            </FieldRow>
            <FieldRow label="Source">
              <Badge tone="blue">{lead.sourceLabel}</Badge>
            </FieldRow>
            <FieldRow label="Reference (Referrer)">{lead.referrer}</FieldRow>
            <FieldRow label="Lead Owner">
              {lead.ownerEmployee ? (
                <span>
                  <PersonValue
                    name={lead.ownerEmployee.name}
                    role={
                      `${lead.ownerEmployee.designation}` +
                      (lead.ownerEmployee.employeeCode ? ` (${lead.ownerEmployee.employeeCode})` : "")
                    }
                  />
                  {!lead.ownerEmployee.hasProfile && (
                    <span className="block text-xs text-amber-700 font-normal mt-0.5">
                      No CRM login yet — cannot see this lead until they register and are approved.
                    </span>
                  )}
                </span>
              ) : lead.owner ? (
                <PersonValue name={lead.owner.full_name} role={lead.ownerRoleLabel} />
              ) : (
                "Unassigned"
              )}
            </FieldRow>
            <FieldRow label="Added By">{lead.addedByName || "--"}</FieldRow>
            <FieldRow label="Education Counselor">--</FieldRow>
          </dl>
          <p className="text-xs text-slate-500 mt-2">
            Education Counselor is not stored in the CRM yet, so it shows as --.
          </p>
          <div className="mt-3 pt-3 border-t border-slate-100">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-md bg-sky-500 text-white flex items-center justify-center">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  className="w-3 h-3"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z"
                  />
                </svg>
              </span>
              Contact &amp; Guardian
            </p>
            <dl className="mt-1">
              <FieldRow label="Mobile">
                <span className="flex items-center gap-1.5">
                  {lead.mobile}
                  <span
                    className="w-5 h-5 rounded-full bg-green-500 text-white flex items-center justify-center"
                    title="WhatsApp number"
                  >
                    <svg viewBox="0 0 24 24" fill="currentColor" className="w-3 h-3" aria-hidden="true">
                      <path d="M12 2a10 10 0 00-8.6 15.1L2 22l5.1-1.3A10 10 0 1012 2zm0 18.2a8.2 8.2 0 01-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1112 20.2zm4.6-6.1c-.3-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1-.2.3-.6.8-.8 1-.1.2-.3.2-.5.1a6.7 6.7 0 01-3.3-2.9c-.3-.4 0-.5.1-.7l.4-.5c.1-.2.1-.3 0-.5l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1.1 2.7c.1.2 1.9 2.9 4.5 4 .6.3 1.1.4 1.5.6.6.2 1.2.2 1.6.1.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2-.1-.1-.3-.2-.5-.3z" />
                    </svg>
                  </span>
                </span>
              </FieldRow>
              <FieldRow label="Email">{lead.email || "--"}</FieldRow>
              <FieldRow label="Guardian Name">{lead.guardianName || "--"}</FieldRow>
              <FieldRow label="Guardian Phone">{lead.guardianPhone || "--"}</FieldRow>
            </dl>
          </div>
        </>
      ) : (
        <form action={formAction}>
          <input type="hidden" name="lead_id" value={lead.id} />

          <div className="space-y-3 mt-1">
            <div>
              <label className={labelCls} htmlFor="sc-name">Name</label>
              <input
                id="sc-name"
                name="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls} htmlFor="sc-mobile">Mobile</label>
              <input
                id="sc-mobile"
                name="mobile"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                required
                inputMode="tel"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls} htmlFor="sc-email">Email</label>
              <input
                id="sc-email"
                name="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <div className="flex items-baseline justify-between mb-1">
                <label className="block text-sm font-semibold" htmlFor="sc-source">
                  Source
                </label>
                {/* /leads/sources exists (role-denied stub for now); the
                    Add Lead form already links there the same way. */}
                <Link
                  href="/leads/sources"
                  className="text-[13px] font-semibold text-blue-600 hover:text-blue-800"
                >
                  Add
                </Link>
              </div>
              <select
                id="sc-source"
                name="source"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                className={inputCls}
              >
                {SOURCES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            {source !== lead.source && (
              <div>
                <label className={labelCls} htmlFor="sc-source-reason">
                  Reason for source change
                </label>
                <input
                  id="sc-source-reason"
                  name="source_reason"
                  value={sourceReason}
                  onChange={(e) => setSourceReason(e.target.value)}
                  placeholder="Reason for source change"
                  className={inputCls}
                />
                <p className="mt-1.5 text-xs text-slate-500">
                  Needed only if you change the source. It is kept in the finance history.
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  This CRM has no finance-history store yet, so the reason is recorded in the
                  Activity timeline instead.
                </p>
              </div>
            )}
            <div>
              <label className={labelCls} htmlFor="sc-referrer">Reference (Referrer)</label>
              <input
                id="sc-referrer"
                name="referrer"
                value={referrer}
                onChange={(e) => setReferrer(e.target.value)}
                placeholder="Name of the person who referred this lead"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls} htmlFor="sc-owner">Lead Owner</label>
              {isAdmin ? (
                <>
                  <select
                    id="sc-owner"
                    name="owner_id"
                    value={ownerId}
                    onChange={(e) => setOwnerId(e.target.value)}
                    className={inputCls}
                  >
                    <option value="">Unassigned</option>
                    {teamMembers.map((m) => (
                      <option key={teamMemberOptionValue(m) || m.name} value={teamMemberOptionValue(m)}>
                        {teamMemberLabel(m)}
                      </option>
                    ))}
                  </select>
                  {selectedOwner && !selectedOwner.hasProfile && (
                    <p className="mt-1.5 text-xs text-amber-700">
                      This employee has no CRM login yet — they cannot see this lead until they
                      register and are approved. The assignment is recorded in the roster.
                    </p>
                  )}
                </>
              ) : (
                <p className="text-sm text-slate-700 py-2">
                  {lead.ownerEmployee?.name ?? (lead.owner ? lead.owner.full_name : "Unassigned")}
                  <span className="block text-xs text-slate-500">
                    Only a Super Admin or Coordinator can change the Lead Owner.
                  </span>
                </p>
              )}
            </div>
            <div>
              <label className={labelCls} htmlFor="sc-added-by">Added By</label>
              {isAdmin ? (
                <>
                  {/* The select carries a name only when the admin actually
                      changed it, so an untouched value is never submitted
                      as a change (leads created before Added By was stored
                      have nothing on the row to compare against). */}
                  <select
                    id="sc-added-by"
                    name={addedBy !== lead.addedByValue ? "added_by" : undefined}
                    value={addedBy}
                    onChange={(e) => setAddedBy(e.target.value)}
                    className={inputCls}
                  >
                    <option value="">--</option>
                    {teamMembers.map((m) => (
                      <option key={teamMemberOptionValue(m) || m.name} value={teamMemberOptionValue(m)}>
                        {teamMemberLabel(m)}
                      </option>
                    ))}
                  </select>
                  {addedBy !== lead.addedByValue && (
                    <input type="hidden" name="added_by_old_name" value={lead.addedByName} />
                  )}
                  <p className="mt-1.5 text-xs text-slate-500">
                    Changing Added By keeps the original in the timeline history.
                  </p>
                  {selectedAddedBy && !selectedAddedBy.hasProfile && (
                    <p className="mt-1 text-xs text-amber-700">
                      This employee has no CRM login yet — they cannot see this lead until they
                      register and are approved. The assignment is recorded in the roster.
                    </p>
                  )}
                </>
              ) : (
                <p className="text-sm text-slate-700 py-2">
                  {lead.addedByName || "--"}
                  <span className="block text-xs text-slate-500">
                    Only a Super Admin can change Added By.
                  </span>
                </p>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                Contact &amp; Guardian
              </p>
              <div className="space-y-3">
                <div>
                  <label className={labelCls} htmlFor="sc-guardian-name">Guardian Name</label>
                  <input
                    id="sc-guardian-name"
                    name="guardian_name"
                    value={guardianName}
                    onChange={(e) => setGuardianName(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls} htmlFor="sc-guardian-phone">Guardian Phone</label>
                  <input
                    id="sc-guardian-phone"
                    name="guardian_phone"
                    value={guardianPhone}
                    onChange={(e) => setGuardianPhone(e.target.value)}
                    inputMode="tel"
                    className={inputCls}
                  />
                </div>
                <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    name="whatsapp_on_mobile"
                    checked={whatsappOnMobile}
                    onChange={(e) => setWhatsappOnMobile(e.target.checked)}
                    className="w-4 h-4 accent-blue-600"
                  />
                  WhatsApp on this number
                </label>
                <p className="text-xs text-slate-500">
                  Guardian details and the WhatsApp toggle need the pending parent_name /
                  parent_phone and whatsapp_on_mobile migrations — if they have not been
                  applied yet, those fields will show a warning instead of saving.
                </p>
              </div>
            </div>
          </div>

          {state.error && <p className="mt-3 text-sm font-semibold text-red-700">{state.error}</p>}
          {state.warning && (
            <p className="mt-3 text-sm font-semibold text-amber-700">{state.warning}</p>
          )}

          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(false)} className={btnGhost}>
              Cancel
            </button>
            <button type="submit" disabled={pending} className={btnBlue}>
              {pending ? "Saving..." : "Save"}
            </button>
          </div>
        </form>
      )}
    </Card>
  );
}
