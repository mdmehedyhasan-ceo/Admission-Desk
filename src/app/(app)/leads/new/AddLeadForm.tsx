"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createLeadEnglish, type AddLeadResult } from "./actions";
import { DISTRICTS, QUALIFICATION_TYPES, SPECIAL_NOTE_CHIPS } from "./form-options";
import { CAMPUSES, PROGRAMS, SOURCES } from "@/lib/constants";
import { isValidMobile } from "@/lib/format";
import {
  findTeamMember,
  teamMemberLabel,
  teamMemberOptionValue,
  type TeamMember,
} from "@/lib/team-member-options";

/* ------------------------------------------------------------------ */
/* Props                                                               */
/* ------------------------------------------------------------------ */

export interface ReferrerOption {
  id: string;
  name: string;
  type: string;
}

export interface CurrentUserOption {
  id: string;
  fullName: string;
}

interface AddLeadFormProps {
  currentUser: CurrentUserOption;
  /** All Active employees (fetchTeamMembers) — Lead Owner / Added By options. */
  teamMembers: TeamMember[];
  referrers: ReferrerOption[];
}

/* ------------------------------------------------------------------ */
/* Small building blocks                                               */
/* ------------------------------------------------------------------ */

/** Filled 24x24 Material-style glyph. */
function Glyph({ d, className = "h-3.5 w-3.5" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d={d} />
    </svg>
  );
}

const ICONS = {
  user: "M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z",
  users:
    "M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h9v-2.5c0-.85.33-1.62.85-2.2C9.45 14.1 8.7 13 8 13zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z",
  phone:
    "M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z",
  mail: "M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z",
  megaphone:
    "M18 11v2h4v-2h-4zm-2 6.61c.96.71 2.21 1.65 3.2 2.39.4-.53.8-1.07 1.2-1.6-.99-.74-2.24-1.68-3.2-2.4-.4.54-.8 1.08-1.2 1.61zM20.4 5.6c-.4-.53-.8-1.07-1.2-1.6-.99.74-2.24 1.68-3.2 2.4.4.53.8 1.07 1.2 1.6.96-.72 2.21-1.65 3.2-2.4zM4 9c-1.1 0-2 .9-2 2v2c0 1.1.9 2 2 2h1v4h2v-4h1l5 3V6L8 9H4z",
  layers: "M11.99 18.54l-7.37-5.73L3 14.07l9 7 9-7-1.63-1.27-7.38 5.74zM12 16l7.36-5.73L21 9l-9-7-9 7 1.63 1.27L12 16z",
  school:
    "M5 13.18v4L12 21l7-3.82v-4L12 17l-7-3.82zM12 3L1 9l11 6 9-4.91V17h2V9L12 3z",
  business:
    "M12 7V3H2v18h20V7H12zM6 19H4v-2h2v2zm0-4H4v-2h2v2zm0-4H4V9h2v2zm0-4H4V5h2v2zm4 12H8v-2h2v2zm0-4H8v-2h2v2zm0-4H8V9h2v2zm0-4H8V5h2v2zm10 12h-8v-2h2v-2h-2v-2h2v-2h-2V9h8v10zm-2-8h-2v2h2v-2zm0 4h-2v2h2v-2z",
  calendar:
    "M17 12h-5v5h5v-5zM16 1v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2h-1V1h-2zm3 18H5V8h14v11z",
  place:
    "M12 2C8.13 2 5 5.13 5 8.5c0 5.25 7 13 7 13s7-7.75 7-13C19 5.13 15.87 2 12 2zm0 9.5c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3z",
  home: "M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z",
  note: "M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z",
  info: "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z",
  personAdd:
    "M15 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm-9-2V7H4v3H1v2h3v3h2v-3h3v-2H6zm9 4c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z",
  check: "M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z",
  checkDouble:
    "M18 7l-1.41-1.41-6.34 6.34 1.41 1.41L18 7zm4.24.76l-1.41-1.41L6 21.17l1.41 1.41L21.24 7.76zM.41 13.41L6 19l1.41-1.41L1.83 12 .41 13.41z",
  close: "M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z",
  chevronDown: "M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z",
} as const;

/** Blue square glyph shown at the left edge of an input/select. */
function FieldIcon({ d }: { d: string }) {
  return (
    <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-md bg-blue-600 text-white">
      <Glyph d={d} />
    </span>
  );
}

const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 pl-10 text-[13px] focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600";
const inputClsError =
  "w-full rounded-lg border border-red-400 bg-white px-3 py-2.5 pl-10 text-[13px] focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-500";
/** Selects hide the native arrow (appearance-none), so a caret is overlaid. */
const selectCls = `${inputCls} appearance-none pr-9`;
function SelectCaret() {
  return (
    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">
      <Glyph d={ICONS.chevronDown} />
    </span>
  );
}
const labelCls = "block text-sm font-semibold mb-1 text-slate-700";
const errorCls = "mt-1 text-xs font-medium text-red-600";

type FieldErrors = Partial<
  Record<"name" | "mobile" | "source" | "owner", string>
>;

function validateFields(formData: FormData): FieldErrors {
  const errors: FieldErrors = {};
  if (!String(formData.get("name") ?? "").trim()) {
    errors.name = "Name is required.";
  }
  const mobile = String(formData.get("mobile") ?? "").trim();
  if (!mobile) {
    errors.mobile = "Mobile is required.";
  } else if (!isValidMobile(mobile)) {
    errors.mobile = "Enter a valid mobile number (01XXXXXXXXX).";
  }
  if (!String(formData.get("source") ?? "").trim()) {
    errors.source = "Lead Source is required.";
  }
  if (!String(formData.get("owner_id") ?? "").trim()) {
    errors.owner = "Lead Owner is required.";
  }
  return errors;
}

/* ------------------------------------------------------------------ */
/* Form                                                                */
/* ------------------------------------------------------------------ */

export default function AddLeadForm({
  currentUser,
  teamMembers,
  referrers,
}: AddLeadFormProps) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const intentRef = useRef<"save" | "add_more">("save");
  const [state, dispatch, pending] = useActionState<AddLeadResult, FormData>(
    createLeadEnglish,
    { ok: false }
  );

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [showAdditional, setShowAdditional] = useState(false);
  const [whatsappOn, setWhatsappOn] = useState(true);
  const [specialNote, setSpecialNote] = useState("");
  // Default owner / Added By = the current user (their roster value when
  // they have an employees row, otherwise their login id). The pickers
  // list all Active employees; a no-login pick is refused by the save
  // action until migration 20261228-lead-owner-employee.sql runs.
  const currentUserValue =
    teamMembers.find((m) => m.authId === currentUser.id) !== undefined
      ? teamMemberOptionValue(teamMembers.find((m) => m.authId === currentUser.id) as TeamMember)
      : `auth:${currentUser.id}`;
  const [ownerId, setOwnerId] = useState(currentUserValue);
  const [addedById, setAddedById] = useState(currentUserValue);
  const selectedOwner = findTeamMember(teamMembers, ownerId);
  const selectedAddedBy = findTeamMember(teamMembers, addedById);

  useEffect(() => {
    if (state.ok && state.leadId) {
      if (state.intent === "add_more") {
        formRef.current?.reset();
        setWhatsappOn(true);
        setSpecialNote("");
        setOwnerId(currentUserValue);
        setAddedById(currentUserValue);
        setFieldErrors({});
        setSavedBanner("Lead saved. Add another below.");
      } else {
        router.push(`/leads/${state.leadId}`);
      }
      return;
    }
    if (!state.ok && state.error) {
      // A duplicate mobile is a field error; everything else is a banner.
      if (state.error.toLowerCase().includes("mobile number already exists")) {
        setFieldErrors((prev) => ({ ...prev, mobile: state.error as string }));
      }
      setSavedBanner(null);
    }
  }, [state, router, currentUser.id]);

  function handleSubmit(formData: FormData): void {
    const errors = validateFields(formData);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;
    formData.set("intent", intentRef.current);
    setSavedBanner(null);
    dispatch(formData);
  }

  function addChip(chip: string): void {
    setSpecialNote((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return chip;
      if (trimmed.includes(chip)) return prev;
      return `${trimmed}\n${chip}`;
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Add Lead Contact Info"
    >
      <form
        ref={formRef}
        action={handleSubmit}
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h1 className="text-lg font-bold text-slate-900">Add Lead Contact Info</h1>
          <Link
            href="/leads"
            aria-label="Close"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700"
          >
            <Glyph d={ICONS.close} className="h-4 w-4" />
          </Link>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5">
          {state.error && !state.ok && (
            <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
              {state.error}
            </p>
          )}
          {savedBanner && (
            <p className="mb-4 rounded-xl border border-green-200 bg-green-50 px-3 py-2.5 text-sm text-green-700">
              {savedBanner}
            </p>
          )}

          {/* ---- Student details ---- */}
          <div className="flex items-center gap-2">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-blue-600 text-white">
              <Glyph d={ICONS.user} />
            </span>
            <h2 className="text-sm font-bold text-slate-900">Student details</h2>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className={labelCls} htmlFor="name">
                Name <span className="text-red-600">*</span>
              </label>
              <div className="relative">
                <FieldIcon d={ICONS.user} />
                <input
                  id="name"
                  name="name"
                  placeholder="e.g. John Doe"
                  autoComplete="off"
                  className={fieldErrors.name ? inputClsError : inputCls}
                />
              </div>
              {fieldErrors.name && <p className={errorCls}>{fieldErrors.name}</p>}
            </div>

            <div>
              <label className={labelCls} htmlFor="mobile">
                Mobile <span className="text-red-600">*</span>
              </label>
              <div className="relative">
                <FieldIcon d={ICONS.phone} />
                <input
                  id="mobile"
                  name="mobile"
                  inputMode="tel"
                  placeholder="e.g. 1234567890"
                  autoComplete="off"
                  className={fieldErrors.mobile ? inputClsError : inputCls}
                />
              </div>
              {fieldErrors.mobile && <p className={errorCls}>{fieldErrors.mobile}</p>}
              <label className="mt-2 inline-flex cursor-pointer select-none items-center gap-2 text-[13px] text-slate-600">
                <input
                  type="checkbox"
                  name="whatsapp_on_mobile"
                  value="on"
                  checked={whatsappOn}
                  onChange={(e) => setWhatsappOn(e.target.checked)}
                  className="sr-only"
                />
                <span
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                    whatsappOn ? "bg-blue-600" : "bg-slate-300"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                      whatsappOn ? "translate-x-[18px]" : "translate-x-0.5"
                    }`}
                  />
                </span>
                WhatsApp on this number
              </label>
            </div>

            <div>
              <label className={labelCls} htmlFor="email">Email</label>
              <div className="relative">
                <FieldIcon d={ICONS.mail} />
                <input
                  id="email"
                  name="email"
                  type="email"
                  placeholder="e.g. johndoe@example.com"
                  autoComplete="off"
                  className={inputCls}
                />
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className={labelCls} htmlFor="source">
                Lead Source <span className="text-red-600">*</span>
              </label>
              <div className="relative">
                <FieldIcon d={ICONS.megaphone} />
                <select
                  id="source"
                  name="source"
                  defaultValue=""
                  className={`${fieldErrors.source ? inputClsError : inputCls} pr-14 appearance-none`}
                >
                  <option value="">--</option>
                  {SOURCES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <SelectCaret />
                <Link
                  href="/leads/sources"
                  className="absolute right-8 top-1/2 -translate-y-1/2 text-[13px] font-semibold text-blue-600 hover:text-blue-800"
                >
                  Add
                </Link>
              </div>
              {fieldErrors.source && <p className={errorCls}>{fieldErrors.source}</p>}
            </div>

            <div>
              <label className={labelCls} htmlFor="owner_id">
                Lead Owner <span className="text-red-600">*</span>
              </label>
              <div className="relative">
                <FieldIcon d={ICONS.user} />
                <select
                  id="owner_id"
                  name="owner_id"
                  value={ownerId}
                  onChange={(e) => setOwnerId(e.target.value)}
                  className={`${fieldErrors.owner ? inputClsError : inputCls} pr-20 appearance-none`}
                >
                  {teamMembers.map((m) => (
                    <option key={teamMemberOptionValue(m) || m.name} value={teamMemberOptionValue(m)}>
                      {teamMemberLabel(m)}
                    </option>
                  ))}
                </select>
                <SelectCaret />
                {selectedOwner?.authId === currentUser.id && (
                  <span className="pointer-events-none absolute right-8 top-1/2 -translate-y-1/2 rounded bg-slate-600 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                    It&apos;s you
                  </span>
                )}
              </div>
              {fieldErrors.owner && <p className={errorCls}>{fieldErrors.owner}</p>}
              {selectedOwner && !selectedOwner.hasProfile && (
                <p className="mt-1 text-xs text-amber-700">
                  This employee has no CRM login yet — they cannot see this lead until they
                  register and are approved. The assignment is recorded in the roster.
                </p>
              )}
            </div>

            <div>
              <label className={labelCls} htmlFor="added_by">Added By</label>
              <div className="relative">
                <FieldIcon d={ICONS.users} />
                <select
                  id="added_by"
                  name="added_by"
                  value={addedById}
                  onChange={(e) => setAddedById(e.target.value)}
                  className={`${inputCls} pr-20 appearance-none`}
                >
                  {teamMembers.map((m) => (
                    <option key={teamMemberOptionValue(m) || m.name} value={teamMemberOptionValue(m)}>
                      {teamMemberLabel(m)}
                    </option>
                  ))}
                </select>
                <SelectCaret />
                {selectedAddedBy?.authId === currentUser.id && (
                  <span className="pointer-events-none absolute right-8 top-1/2 -translate-y-1/2 rounded bg-slate-600 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                    It&apos;s you
                  </span>
                )}
              </div>
              {selectedAddedBy && !selectedAddedBy.hasProfile && (
                <p className="mt-1 text-xs text-amber-700">
                  This employee has no CRM login yet — they cannot see this lead until they
                  register and are approved. The assignment is recorded in the roster.
                </p>
              )}
            </div>
          </div>

          {/* ---- Academic Details ---- */}
          <div className="mt-6 flex items-center gap-2 border-t border-slate-200 pt-5">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-violet-600 text-white">
              <Glyph d={ICONS.school} />
            </span>
            <h2 className="text-sm font-bold text-slate-900">Academic Details</h2>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className={labelCls} htmlFor="qualification_type">
                Qualification Type
              </label>
              <div className="relative">
                <FieldIcon d={ICONS.note} />
                <select
                  id="qualification_type"
                  name="qualification_type"
                  defaultValue=""
                  className={selectCls}
                >
                  <option value="">--</option>
                  {QUALIFICATION_TYPES.map((q) => (
                    <option key={q} value={q}>
                      {q}
                    </option>
                  ))}
                </select>
                <SelectCaret />
              </div>
            </div>

            <div>
              <label className={labelCls} htmlFor="program_level">Program Level</label>
              <div className="relative">
                <FieldIcon d={ICONS.layers} />
                <select
                  id="program_level"
                  name="program_level"
                  defaultValue=""
                  className={selectCls}
                >
                  <option value="">--</option>
                  <option value="Undergrad">Undergraduate</option>
                  <option value="Postgrad">Postgraduate</option>
                </select>
                <SelectCaret />
              </div>
            </div>

            <div>
              <label className={labelCls} htmlFor="program">Interested Program</label>
              <div className="relative">
                <FieldIcon d={ICONS.school} />
                <select
                  id="program"
                  name="program"
                  defaultValue=""
                  className={selectCls}
                >
                  <option value="">--</option>
                  {PROGRAMS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
                <SelectCaret />
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className={labelCls} htmlFor="campus">Preferred Campus</label>
              <div className="relative">
                <FieldIcon d={ICONS.business} />
                <select
                  id="campus"
                  name="campus"
                  defaultValue=""
                  className={selectCls}
                >
                  <option value="">--</option>
                  {CAMPUSES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <SelectCaret />
              </div>
            </div>

            <div>
              <label className={labelCls} htmlFor="previous_institution">
                Previous Institution
              </label>
              <div className="relative">
                <FieldIcon d={ICONS.school} />
                <input
                  id="previous_institution"
                  name="previous_institution"
                  placeholder="e.g. Dhaka College"
                  autoComplete="off"
                  className={inputCls}
                />
              </div>
            </div>
          </div>

          {/* ---- Additional Details (collapsible) ---- */}
          <div className="mt-6 border-t border-slate-200 pt-5">
            <button
              type="button"
              onClick={() => setShowAdditional((v) => !v)}
              aria-expanded={showAdditional}
              className="flex items-center gap-2"
            >
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-blue-600 text-white">
                <Glyph d={ICONS.info} />
              </span>
              <span className="text-sm font-bold text-slate-900">Additional Details</span>
              <Glyph
                d={ICONS.chevronDown}
                className={`h-4 w-4 text-slate-500 transition-transform ${showAdditional ? "rotate-180" : ""}`}
              />
            </button>

            {showAdditional && (
              <div className="mt-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div>
                    <label className={labelCls} htmlFor="guardian_name">
                      Father / Guardian Name
                    </label>
                    <div className="relative">
                      <FieldIcon d={ICONS.users} />
                      <input
                        id="guardian_name"
                        name="guardian_name"
                        placeholder="e.g. Md. Karim Uddin"
                        autoComplete="off"
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div>
                    <label className={labelCls} htmlFor="guardian_phone">
                      Father / Guardian Phone
                    </label>
                    <div className="relative">
                      <FieldIcon d={ICONS.phone} />
                      <input
                        id="guardian_phone"
                        name="guardian_phone"
                        inputMode="tel"
                        placeholder="01XXXXXXXXX"
                        autoComplete="off"
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div>
                    <label className={labelCls} htmlFor="dob">Date of birth</label>
                    <div className="relative">
                      <FieldIcon d={ICONS.calendar} />
                      <input
                        id="dob"
                        name="dob"
                        type="date"
                        className={inputCls}
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div>
                    <label className={labelCls} htmlFor="district">City / District</label>
                    <div className="relative">
                      <FieldIcon d={ICONS.place} />
                      <select
                        id="district"
                        name="district"
                        defaultValue=""
                        className={selectCls}
                      >
                        <option value="">Select district</option>
                        {DISTRICTS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                      <SelectCaret />
                    </div>
                  </div>

                  <div>
                    <label className={labelCls} htmlFor="referrer_id">
                      Reference (Referrer)
                    </label>
                    <div className="relative">
                      <FieldIcon d={ICONS.personAdd} />
                      <select
                        id="referrer_id"
                        name="referrer_id"
                        defaultValue=""
                        className={`${inputCls} pr-14 appearance-none`}
                      >
                        <option value="">--</option>
                        {referrers.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                      <SelectCaret />
                      <Link
                        href="/referrers"
                        className="absolute right-8 top-1/2 -translate-y-1/2 text-[13px] font-semibold text-blue-600 hover:text-blue-800"
                      >
                        Add
                      </Link>
                    </div>
                  </div>
                </div>

                <div className="mt-4">
                  <label className={labelCls} htmlFor="address">Address</label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-2 top-2.5 inline-flex h-6 w-6 items-center justify-center rounded-md bg-blue-600 text-white">
                      <Glyph d={ICONS.home} />
                    </span>
                    <textarea
                      id="address"
                      name="address"
                      rows={2}
                      placeholder="House/Road, Area, Thana"
                      className={`${inputCls} resize-y`}
                    />
                  </div>
                </div>

                <div className="mt-4">
                  <label className={labelCls} htmlFor="special_note">Special Note</label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-2 top-2.5 inline-flex h-6 w-6 items-center justify-center rounded-md bg-blue-600 text-white">
                      <Glyph d={ICONS.note} />
                    </span>
                    <textarea
                      id="special_note"
                      name="special_note"
                      rows={2}
                      value={specialNote}
                      onChange={(e) => setSpecialNote(e.target.value)}
                      placeholder="Instruction for whoever calls this student (e.g. WhatsApp only)"
                      className={`${inputCls} resize-y`}
                    />
                  </div>
                  <p className="mt-2 text-[13px] text-slate-600">
                    Quick add:{" "}
                    {SPECIAL_NOTE_CHIPS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => addChip(chip)}
                        className="mr-1.5 mt-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:border-blue-500 hover:text-blue-700"
                      >
                        {chip}
                      </button>
                    ))}
                  </p>
                  <p className="mt-1.5 text-[13px] text-slate-500">
                    Shown at the top of the lead as soon as it is opened.
                  </p>
                  <p className="mt-2 text-xs text-amber-700">
                    Guardian details, date of birth, district, address and referrer are
                    shown for now and will be saved once the matching database fields
                    are added (see the pending migration).
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 px-5 py-4">
          <button
            type="submit"
            disabled={pending}
            onClick={() => {
              intentRef.current = "save";
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
          >
            <Glyph d={ICONS.check} />
            {pending ? "Saving…" : "Save"}
          </button>
          <button
            type="submit"
            disabled={pending}
            onClick={() => {
              intentRef.current = "add_more";
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <Glyph d={ICONS.checkDouble} />
            Save &amp; Add More
          </button>
          <Link
            href="/leads"
            className="px-2 py-2.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
