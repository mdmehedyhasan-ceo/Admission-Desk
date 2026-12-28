"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, Badge } from "@/components/ui";
import { CAMPUSES, PROGRAMS } from "@/lib/constants";
import { programShortCode } from "@/lib/programs";
import {
  updateAcademicDetails,
  type UpdateAcademicDetailsResult,
} from "@/app/(app)/leads/[id]/actions";

/* ------------------------------------------------------------------ */
/* Academic & Results card with a working Edit form (DataBrandix      */
/* "Update Lead Contact" modal, Academic Details section).             */
/*                                                                     */
/* Follows the StudentContactEditCard / AdmissionJourneyCard pattern:  */
/* own Edit button (enabled for writable users), inline edit form,    */
/* Cancel, Save via useActionState -> updateAcademicDetails.           */
/*                                                                     */
/* LIVE columns (save immediately): program_level, program, campus.   */
/* program stores the same "UG - ME" format as the Add Lead form.     */
/*                                                                     */
/* Proposal-only columns (the save attempts them and warns instead    */
/* of failing when the migration has not run):                         */
/*   qualification_type -> 20261226-add-lead-parity.sql                */
/*   previous_institution -> 20261226-add-lead-parity.sql AND          */
/*     20261226-lead-detail-parity.sql §1 (both add it)                */
/*   ssc_gpa / hsc_gpa / diploma_cgpa / diploma_technology            */
/*     -> 20261226-lead-detail-parity.sql §1                           */
/* COLLISION (flagged, not fixed silently): lead-detail-parity §1     */
/* also adds a `qualification` column for the same concept as         */
/* `qualification_type`. Only qualification_type is written — it is   */
/* the name the Add Lead form uses and the name getAcademicStatus     */
/* probes to gate Log Contact. If the migrations are approved, the    */
/* `qualification` line in lead-detail-parity §1 should be dropped.   */
/*                                                                     */
/* Diploma Technology has no option list anywhere in the codebase     */
/* (the Add Lead form does not offer it), so it is a free-text field  */
/* with the screenshot's value ("Mechanical Technology") as the        */
/* placeholder example. HSC GPA is included even though the modal     */
/* screenshot shows only SSC GPA + Diploma CGPA, because the old card */
/* displayed an HSC GPA row — otherwise that row could never be       */
/* filled. GPA ranges: SSC / HSC 0–5, Diploma CGPA 0–4.               */
/* ------------------------------------------------------------------ */

const TOP_BORDER = "border-t-[3px] border-t-sky-500";
const inputCls =
  "w-full rounded-lg border border-slate-300 px-3 py-2 bg-white text-sm disabled:bg-slate-50 disabled:text-slate-500";
const labelCls = "block text-sm font-semibold mb-1";
const btnBlue =
  "inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg px-3.5 py-2 text-sm disabled:opacity-60";
const btnGhost =
  "inline-flex items-center gap-1.5 bg-white border border-slate-300 font-semibold rounded-lg px-3.5 py-2 text-sm";

/** Mirrors the Add Lead form's QUALIFICATION_TYPES
 *  (src/app/(app)/leads/new/form-options.ts) — kept local so this card
 *  does not depend on the Add Lead form's colocated options file. */
const QUALIFICATION_TYPES = [
  "SSC / Equivalent",
  "HSC / Equivalent",
  "Diploma",
  "Bachelor's",
  "Master's",
];

const LEVEL_OPTIONS = [
  { value: "Undergrad", label: "Undergraduate" },
  { value: "Postgrad", label: "Postgraduate" },
];

const LEVEL_EN: Record<string, string> = {
  Undergrad: "Undergraduate",
  Postgrad: "Postgraduate",
  Undergraduate: "Undergraduate",
  Postgraduate: "Postgraduate",
};

export interface AcademicDetailsLead {
  id: string;
  programLevel: string;
  program: string;
  campus: string | null;
  qualificationType: string;
  previousInstitution: string;
  sscGpa: number | null;
  hscGpa: number | null;
  diplomaCgpa: number | null;
  diplomaTechnology: string;
}

function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-2 py-2.5 border-b border-slate-100 last:border-0 text-sm">
      <dt className="w-40 shrink-0 text-slate-500">{label}</dt>
      <dd className="font-medium text-slate-900 break-words min-w-0">{children}</dd>
    </div>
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

function formatGpa(value: number | null): string {
  if (value === null || value === undefined) return "--";
  return String(value);
}

export function AcademicDetailsEditCard({
  lead,
  writable,
  academicStorageReady,
}: {
  lead: AcademicDetailsLead;
  writable: boolean;
  /** True when the proposal-only academic columns exist in the live
   *  database (page.tsx checks `"qualification_type" in lead &&
   *  "ssc_gpa" in lead` on its select("*") row). When false the card
   *  shows the pending-migration footnote. */
  academicStorageReady: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [qualificationType, setQualificationType] = useState(lead.qualificationType);
  const [programLevel, setProgramLevel] = useState(lead.programLevel);
  const [program, setProgram] = useState(lead.program);
  const [campus, setCampus] = useState(lead.campus ?? "");
  const [previousInstitution, setPreviousInstitution] = useState(lead.previousInstitution);
  const [sscGpa, setSscGpa] = useState(lead.sscGpa === null ? "" : String(lead.sscGpa));
  const [hscGpa, setHscGpa] = useState(lead.hscGpa === null ? "" : String(lead.hscGpa));
  const [diplomaCgpa, setDiplomaCgpa] = useState(
    lead.diplomaCgpa === null ? "" : String(lead.diplomaCgpa)
  );
  const [diplomaTechnology, setDiplomaTechnology] = useState(lead.diplomaTechnology);
  const [state, formAction, pending] = useActionState(updateAcademicDetails, {
    ok: false,
  } as UpdateAcademicDetailsResult);

  // Leave edit mode + refresh once the save lands.
  useEffect(() => {
    if (state.ok) {
      setEditing(false);
      router.refresh();
    }
  }, [state, router]);

  function startEdit() {
    setQualificationType(lead.qualificationType);
    setProgramLevel(lead.programLevel);
    setProgram(lead.program);
    setCampus(lead.campus ?? "");
    setPreviousInstitution(lead.previousInstitution);
    setSscGpa(lead.sscGpa === null ? "" : String(lead.sscGpa));
    setHscGpa(lead.hscGpa === null ? "" : String(lead.hscGpa));
    setDiplomaCgpa(lead.diplomaCgpa === null ? "" : String(lead.diplomaCgpa));
    setDiplomaTechnology(lead.diplomaTechnology);
    setEditing(true);
  }

  // A stored value the dropdowns do not offer (legacy data) must stay
  // selectable, so an unrelated edit never wipes it.
  const programOptions =
    lead.program && !PROGRAMS.includes(lead.program) ? [lead.program, ...PROGRAMS] : PROGRAMS;
  const levelOptions =
    lead.programLevel && !LEVEL_OPTIONS.some((l) => l.value === lead.programLevel)
      ? [...LEVEL_OPTIONS, { value: lead.programLevel, label: lead.programLevel }]
      : LEVEL_OPTIONS;
  const qualificationOptions =
    lead.qualificationType && !QUALIFICATION_TYPES.includes(lead.qualificationType)
      ? [lead.qualificationType, ...QUALIFICATION_TYPES]
      : QUALIFICATION_TYPES;

  return (
    <Card className={TOP_BORDER}>
      <div className="flex items-center gap-2 mb-2">
        <span className="w-7 h-7 rounded-lg bg-violet-600 text-white flex items-center justify-center shrink-0">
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
              d="M4.26 10.147a60.436 60.436 0 00-.491 6.347A48.627 48.627 0 0112 20.904a48.627 48.627 0 018.232-4.41 60.46 60.46 0 00-.491-6.347m-15.482 0a50.57 50.57 0 00-2.658-.813A59.905 59.905 0 0112 3.493a59.902 59.902 0 0110.399 5.84c-.896.248-1.783.52-2.658.814m-15.482 0A50.697 50.697 0 0112 13.489a50.702 50.702 0 017.74-3.342M6.75 15a.75.75 0 100-1.5.75.75 0 000 1.5zm0 0v-3.675A55.378 55.378 0 0112 8.443m-7.007 11.55A5.981 5.981 0 006.75 15.75v-1.5"
            />
          </svg>
        </span>
        <h2 className="font-bold text-slate-900">Academic &amp; Results</h2>
        <button
          type="button"
          onClick={startEdit}
          disabled={!writable || editing}
          title={writable ? "Edit academic details" : "Viewers cannot edit this lead."}
          className="ml-auto inline-flex items-center gap-1 bg-white border border-slate-300 font-semibold rounded-lg px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-60"
        >
          <EditIcon />
          Edit
        </button>
      </div>

      {!editing ? (
        <>
          <dl>
            <FieldRow label="Program Level">
              {lead.programLevel ? (
                <Badge tone="purple">{LEVEL_EN[lead.programLevel] ?? lead.programLevel}</Badge>
              ) : (
                "--"
              )}
            </FieldRow>
            <FieldRow label="Interested Program">
              {lead.program ? <Badge tone="blue">{programShortCode(lead.program)}</Badge> : "--"}
            </FieldRow>
            <FieldRow label="Qualification">{lead.qualificationType || "--"}</FieldRow>
            <FieldRow label="Preferred Campus">
              {lead.campus
                ? (CAMPUSES.find((c) => c.value === lead.campus)?.label ?? lead.campus)
                : "--"}
            </FieldRow>
            <FieldRow label="Previous Institution">{lead.previousInstitution || "--"}</FieldRow>
            <FieldRow label="SSC GPA">{formatGpa(lead.sscGpa)}</FieldRow>
            <FieldRow label="HSC GPA">{formatGpa(lead.hscGpa)}</FieldRow>
            <FieldRow label="Diploma CGPA">{formatGpa(lead.diplomaCgpa)}</FieldRow>
            <FieldRow label="Diploma Technology">{lead.diplomaTechnology || "--"}</FieldRow>
          </dl>
          {!academicStorageReady && (
            <p className="text-xs text-slate-500 mt-2">
              Qualification, GPA and institution details are not stored in the CRM yet, so they
              show as --. They need the pending migrations
              20261226-add-lead-parity.sql and 20261226-lead-detail-parity.sql §1 before they can
              be saved.
            </p>
          )}
        </>
      ) : (
        <form action={formAction}>
          <input type="hidden" name="lead_id" value={lead.id} />

          <div className="space-y-3 mt-1">
            <div>
              <label className={labelCls} htmlFor="ac-qualification-type">
                Qualification Type
              </label>
              <select
                id="ac-qualification-type"
                name="qualification_type"
                value={qualificationType}
                onChange={(e) => setQualificationType(e.target.value)}
                className={inputCls}
              >
                <option value="">--</option>
                {qualificationOptions.map((q) => (
                  <option key={q} value={q}>
                    {q}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="ac-program-level">
                Program Level
              </label>
              <select
                id="ac-program-level"
                name="program_level"
                value={programLevel}
                onChange={(e) => setProgramLevel(e.target.value)}
                required
                className={inputCls}
              >
                {levelOptions.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="ac-program">
                Interested Program
              </label>
              <select
                id="ac-program"
                name="program"
                value={program}
                onChange={(e) => setProgram(e.target.value)}
                className={inputCls}
              >
                <option value="">--</option>
                {programOptions.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="ac-campus">
                Preferred Campus
              </label>
              <select
                id="ac-campus"
                name="campus"
                value={campus}
                onChange={(e) => setCampus(e.target.value)}
                className={inputCls}
              >
                <option value="">--</option>
                {CAMPUSES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="ac-previous-institution">
                Previous Institution
              </label>
              <input
                id="ac-previous-institution"
                name="previous_institution"
                value={previousInstitution}
                onChange={(e) => setPreviousInstitution(e.target.value)}
                placeholder="e.g. Dhaka College"
                autoComplete="off"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls} htmlFor="ac-ssc-gpa">
                SSC GPA <span className="font-normal text-slate-500">(/5)</span>
              </label>
              <input
                id="ac-ssc-gpa"
                name="ssc_gpa"
                type="number"
                step="0.01"
                min="0"
                max="5"
                value={sscGpa}
                onChange={(e) => setSscGpa(e.target.value)}
                placeholder="e.g. 4.84"
                inputMode="decimal"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls} htmlFor="ac-hsc-gpa">
                HSC GPA <span className="font-normal text-slate-500">(/5)</span>
              </label>
              <input
                id="ac-hsc-gpa"
                name="hsc_gpa"
                type="number"
                step="0.01"
                min="0"
                max="5"
                value={hscGpa}
                onChange={(e) => setHscGpa(e.target.value)}
                placeholder="e.g. 4.50"
                inputMode="decimal"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls} htmlFor="ac-diploma-cgpa">
                Diploma CGPA <span className="font-normal text-slate-500">(/4)</span>
              </label>
              <input
                id="ac-diploma-cgpa"
                name="diploma_cgpa"
                type="number"
                step="0.01"
                min="0"
                max="4"
                value={diplomaCgpa}
                onChange={(e) => setDiplomaCgpa(e.target.value)}
                placeholder="e.g. 2.94"
                inputMode="decimal"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls} htmlFor="ac-diploma-technology">
                Diploma Technology
              </label>
              <input
                id="ac-diploma-technology"
                name="diploma_technology"
                value={diplomaTechnology}
                onChange={(e) => setDiplomaTechnology(e.target.value)}
                placeholder="e.g. Mechanical Technology"
                autoComplete="off"
                className={inputCls}
              />
            </div>
            {!academicStorageReady && (
              <p className="text-xs text-slate-500">
                Qualification Type, Previous Institution, SSC / HSC GPA, Diploma CGPA and Diploma
                Technology need the pending migrations (20261226-add-lead-parity.sql and
                20261226-lead-detail-parity.sql §1) — until they run, those fields will show a
                warning instead of saving. Program Level, Interested Program and Preferred Campus
                save immediately.
              </p>
            )}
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
