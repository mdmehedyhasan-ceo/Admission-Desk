"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { PROGRAMS } from "@/lib/constants";
import { programShortCode } from "@/lib/programs";
import { UNIVERSITY_USP, departmentUspFor } from "@/lib/usp";
import {
  BOARD_WAIVER,
  FAIR_WAIVERS,
  FEE_CATEGORIES,
  GROUP_WAIVERS,
  OTHER_WAIVERS,
  QUALIFICATIONS,
  SHIFTS,
  computeFees,
  findRate,
  money,
  panelInputsToEngineInputs,
  programLevel,
  type FairWaiverKey,
  type FeeCategory,
  type FeePolicyOption,
  type FeeRateRow,
  type GroupWaiverKey,
  type OtherWaiverKey,
} from "@/lib/counseling-fees";
import {
  computeQuote,
  matchRateRow,
  QUOTA_OPTIONS,
  type FeeRateRow as CourseFeeRateRow,
} from "@/lib/course-fees";
import { saveQuote, type CounselingActionResult } from "@/app/(app)/leads/[id]/counseling-actions";

/* ------------------------------------------------------------------ */
/* Counseling Panel — rebuilt to match the DataBrandix screenshots.    */
/*                                                                     */
/* Live preview — nothing is saved by Apply. Apply computes ONLY from  */
/* the fee_policies / fee_rates rows passed in as props (proposal-only */
/* tables, NOT live yet); a missing table shows an honest empty state  */
/* and never invented amounts. A quote is saved only by the explicit   */
/* "Save quote" button, into public.lead_quotes (proposal-only         */
/* migration 20261227-lead-quotes.sql, NOT run — until it runs the     */
/* save reports that it needs the migration).                          */
/*                                                                     */
/* Engine preview (2026-12-28): when the panel's inputs map cleanly   */
/* onto the Course Fee Generator engine (Diploma background with both  */
/* results entered, at most one percentage waiver, a policy selected), */
/* Apply also runs matchRateRow + computeQuote against fee_rate_rows   */
/* and the Fees block shows the full quote (total cost, monthly,       */
/* semester-wise). When the mapping does not fit, the Fees block stays */
/* on the old computeFees path and says exactly why.                   */
/*                                                                     */
/* Prefill: only the lead's stored program / program level are known   */
/* (leads.program, leads.program_level). Qualification, SSC GPA and    */
/* Diploma CGPA are NOT stored in the CRM yet — the Academic & Results */
/* card on this page shows them as "--" — so those inputs start empty. */
/* ------------------------------------------------------------------ */

export interface SavedQuote {
  id: string;
  program: string;
  shift: string;
  fee_category: string;
  qualification: string;
  policy_name: string;
  admission_fee: number;
  waiver: number;
  registration_fee: number;
  per_credit_fee: number;
  per_credit_after_waiver: number;
  paid_during_admission: number;
  fair_waiver_label: string;
  fair_waiver_amount: number;
  other_waiver_label: string | null;
  group_waiver_label: string | null;
  board_waiver_applied: boolean;
  created_at: string;
  created_by_name: string;
}

const inputCls =
  "w-full rounded-lg border border-slate-300 px-3 py-2 bg-white text-sm disabled:bg-slate-50 disabled:text-slate-500";
const labelCls = "block text-xs font-semibold text-slate-500 mb-1";
const btnBlue =
  "inline-flex items-center justify-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg px-4 py-2 text-sm disabled:opacity-60";
const btnGhost =
  "inline-flex items-center gap-1.5 bg-white border border-slate-300 font-semibold rounded-lg px-3.5 py-2 text-sm disabled:opacity-60";

function WaiverChip({
  name,
  value,
  current,
  onChange,
  label,
  disabled,
}: {
  name: string;
  value: string;
  current: string;
  onChange: (v: string) => void;
  label: string;
  disabled: boolean;
}) {
  const checked = current === value;
  return (
    <label
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer ${
        checked
          ? "border-blue-600 bg-blue-50 text-blue-800"
          : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"
      } ${disabled ? "opacity-60 cursor-not-allowed" : ""}`}
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={() => onChange(value)}
        className="accent-blue-600"
      />
      {label}
    </label>
  );
}

export function CounselingPanel({
  leadId,
  program,
  programLevel: level,
  feePolicies,
  feeRates,
  feeTablesMissing,
  quotes,
  quotesTableMissing,
  feeRateRows,
  feeRateRowsMissing,
  writable,
}: {
  leadId: string;
  program: string;
  programLevel: string;
  feePolicies: FeePolicyOption[];
  feeRates: FeeRateRow[];
  /** True when fee_policies / fee_rates do not exist live yet. */
  feeTablesMissing: boolean;
  quotes: SavedQuote[];
  /** True when lead_quotes does not exist live yet. */
  quotesTableMissing: boolean;
  /** Course-fee rate rows (public.fee_rate_rows) for the engine preview. */
  feeRateRows: CourseFeeRateRow[];
  /** True when fee_rate_rows does not exist live yet. */
  feeRateRowsMissing: boolean;
  writable: boolean;
}) {
  const router = useRouter();
  const [selectedProgram, setSelectedProgram] = useState(
    program && PROGRAMS.includes(program) ? program : ""
  );
  const [shift, setShift] = useState<string>("Morning");
  const [feeCategory, setFeeCategory] = useState<FeeCategory>("regular");
  const [qualification, setQualification] = useState<string>("");
  const [ssc, setSsc] = useState("");
  const [diploma, setDiploma] = useState("");
  const [showPaymentOptions, setShowPaymentOptions] = useState(false);
  const [policyId, setPolicyId] = useState(
    feePolicies.length > 0 ? feePolicies[0].id : ""
  );
  const [fairWaiver, setFairWaiver] = useState<FairWaiverKey>("none");
  const [otherWaiver, setOtherWaiver] = useState<OtherWaiverKey>("none");
  const [groupWaiver, setGroupWaiver] = useState<GroupWaiverKey>("none");
  const [boardWaiver, setBoardWaiver] = useState(false);
  const [applied, setApplied] = useState(false);

  const shortCode = selectedProgram ? programShortCode(selectedProgram) : "";
  const levelForRate = programLevel(selectedProgram, level);
  const deptUsp = shortCode ? departmentUspFor(shortCode) : null;

  const selectedPolicy = feePolicies.find((p) => p.id === policyId) ?? null;
  const rate = useMemo(
    () =>
      applied && selectedPolicy && selectedProgram
        ? findRate(feeRates, selectedPolicy.id, selectedProgram, levelForRate)
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [applied, selectedPolicy, selectedProgram, feeRates]
  );
  const computed = useMemo(
    () =>
      computeFees({
        rate,
        feeCategory,
        fairWaiver,
        otherWaiver,
        groupWaiver,
        boardWaiver,
      }),
    [rate, feeCategory, fairWaiver, otherWaiver, groupWaiver, boardWaiver]
  );

  /* ---- Course Fee Generator engine preview (2026-12-28) ----
     When the panel's inputs map cleanly onto the engine (Diploma
     background with both results entered, at most one percentage
     waiver, a policy selected), Apply also runs matchRateRow +
     computeQuote against fee_rate_rows and the Fees block below shows
     the full quote (total cost, monthly, semester-wise). When the
     mapping does not fit, engineUnavailableReason says why and the
     Fees block stays on the old computeFees path. Saving still uses
     the old saveQuote path — lead_quotes has no total-cost columns. */
  const quotaOptions = useMemo(
    () =>
      (Array.isArray(QUOTA_OPTIONS) ? QUOTA_OPTIONS : []).map((o) =>
        typeof o === "string"
          ? { value: o, label: o }
          : {
              value: String((o as { value?: unknown }).value ?? (o as { label?: unknown }).label ?? ""),
              label: String((o as { label?: unknown }).label ?? (o as { value?: unknown }).value ?? ""),
            }
      ),
    []
  );
  const numOrNull = (v: string) => {
    const n = Number(v);
    return v.trim() === "" || !Number.isFinite(n) ? null : n;
  };
  const engineMapping = useMemo(
    () =>
      applied
        ? panelInputsToEngineInputs({
            program: selectedProgram,
            qualification,
            sscGpa: numOrNull(ssc),
            diplomaCgpa: numOrNull(diploma),
            shift,
            feeCategory,
            fairWaiver,
            otherWaiver,
            groupWaiver,
            boardWaiver,
            policySemester: selectedPolicy
              ? `${selectedPolicy.semester}-${selectedPolicy.year}`
              : null,
            quotaOptions,
          })
        : { inputs: null, unavailableReason: null as string | null, notes: [] as string[] },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [applied, selectedProgram, qualification, ssc, diploma, shift, feeCategory, fairWaiver, otherWaiver, groupWaiver, boardWaiver, selectedPolicy, quotaOptions]
  );
  const engineQuote = useMemo(() => {
    if (!engineMapping.inputs || feeRateRowsMissing) return null;
    const row = matchRateRow(feeRateRows, engineMapping.inputs);
    return row ? computeQuote(row, engineMapping.inputs) : null;
  }, [engineMapping, feeRateRows, feeRateRowsMissing]);
  const engineNoMatch =
    applied && engineMapping.inputs && !feeRateRowsMissing && !engineQuote;

  const fairLabel =
    FAIR_WAIVERS.find((w) => w.key === fairWaiver)?.label ?? "No fair waiver";
  const otherLabel =
    OTHER_WAIVERS.find((w) => w.key === otherWaiver)?.label ?? null;
  const groupLabel =
    GROUP_WAIVERS.find((w) => w.key === groupWaiver)?.label ?? null;

  const previewJson = useMemo(
    () =>
      JSON.stringify({
        program: selectedProgram,
        shift,
        fee_category: feeCategory,
        qualification,
        ssc_gpa: ssc.trim() === "" ? null : Number(ssc),
        diploma_cgpa: diploma.trim() === "" ? null : Number(diploma),
        policy_id: selectedPolicy?.id ?? null,
        policy_name: selectedPolicy?.name ?? "",
        admission_fee: computed.admissionFee,
        waiver: computed.rateWaiver,
        registration_fee: computed.registrationFee,
        per_credit_fee: computed.perCreditFee,
        per_credit_after_waiver: computed.perCreditAfterWaiver,
        paid_during_admission: computed.paidDuringAdmission,
        fair_waiver_key: fairWaiver,
        fair_waiver_label: fairLabel,
        fair_waiver_amount: computed.fairWaiverAmount,
        other_waiver_key: otherWaiver,
        other_waiver_label: otherLabel,
        group_waiver_key: groupWaiver,
        group_waiver_label: groupLabel,
        board_waiver_applied: boardWaiver,
        show_payment_options: showPaymentOptions,
      }),
    [
      selectedProgram,
      shift,
      feeCategory,
      qualification,
      ssc,
      diploma,
      selectedPolicy,
      computed,
      fairWaiver,
      fairLabel,
      otherWaiver,
      otherLabel,
      groupWaiver,
      groupLabel,
      boardWaiver,
      showPaymentOptions,
    ]
  );

  const [saveState, saveAction, savePending] = useActionState<
    CounselingActionResult,
    FormData
  >(saveQuote, { ok: false });
  useEffect(() => {
    if (saveState.ok) router.refresh();
  }, [saveState.ok, router]);

  const canApply =
    Boolean(selectedProgram) && !feeTablesMissing && Boolean(selectedPolicy);
  const canSave = applied && computed.rateFound && writable;

  return (
    <details
      open
      className="bg-white rounded-xl border border-slate-200 border-t-[3px] border-t-sky-500 shadow-sm px-4 py-3"
    >
      <summary className="flex items-center gap-2 cursor-pointer list-none">
        <span className="w-7 h-7 rounded-lg bg-violet-500 text-white flex items-center justify-center shrink-0">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-4 h-4" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H12m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 01-2.555-.337A5.972 5.972 0 015.41 20.97a5.969 5.969 0 01-.474-.065 4.48 4.48 0 00.978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25z" />
          </svg>
        </span>
        <span className="font-bold text-slate-900">Counseling Panel</span>
        <span className="ml-auto inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 bg-slate-100 rounded-full px-2.5 py-1">
          <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
          Live preview — nothing saved
        </span>
        <span className="text-slate-400 text-sm" aria-hidden="true">▾</span>
      </summary>

      <div className="mt-4 space-y-4">
        {/* ---- Controls row ---- */}
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3 items-end">
          <div className="col-span-2 md:col-span-1 lg:col-span-1">
            <label className={labelCls} htmlFor="cp-program">Interested Program</label>
            <select
              id="cp-program"
              className={inputCls}
              value={selectedProgram}
              onChange={(e) => {
                setSelectedProgram(e.target.value);
                setApplied(false);
              }}
            >
              <option value="">Select program</option>
              {PROGRAMS.map((p) => (
                <option key={p} value={p}>{p.replace(/^UG - /, "").replace(/^PG - /, "")}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="cp-shift">Shift</label>
            <select
              id="cp-shift"
              className={inputCls}
              value={shift}
              onChange={(e) => {
                setShift(e.target.value);
                setApplied(false);
              }}
            >
              {SHIFTS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="cp-feecat">Fee Category</label>
            <select
              id="cp-feecat"
              className={inputCls}
              value={feeCategory}
              onChange={(e) => {
                setFeeCategory(e.target.value as FeeCategory);
                setApplied(false);
              }}
            >
              {FEE_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="cp-qual">Qualification</label>
            <select
              id="cp-qual"
              className={inputCls}
              value={qualification}
              onChange={(e) => setQualification(e.target.value)}
            >
              <option value="">Select</option>
              {QUALIFICATIONS.map((q) => (
                <option key={q} value={q}>{q}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="cp-ssc">SSC /5</label>
            <input
              id="cp-ssc"
              className={inputCls}
              inputMode="decimal"
              placeholder="e.g. 4.84"
              value={ssc}
              onChange={(e) => setSsc(e.target.value)}
            />
          </div>
          <div>
            <label className={labelCls} htmlFor="cp-dip">Dip. /4</label>
            <input
              id="cp-dip"
              className={inputCls}
              inputMode="decimal"
              placeholder="e.g. 2.94"
              value={diploma}
              onChange={(e) => setDiploma(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={showPaymentOptions}
                onChange={(e) => setShowPaymentOptions(e.target.checked)}
                className="accent-blue-600"
              />
              Show payment options
            </label>
            <button
              type="button"
              className={btnBlue}
              disabled={!canApply}
              title={
                feeTablesMissing
                  ? "Fee Settings are not set up yet — apply the fee-policies migration first."
                  : !selectedProgram
                    ? "Choose a program first."
                    : !selectedPolicy
                      ? "Choose a policy first."
                      : "Calculate the fees from Fee Settings."
              }
              onClick={() => setApplied(true)}
            >
              Apply
            </button>
          </div>
        </div>

        {/* ---- Policy ---- */}
        <div className="max-w-xs">
          <label className={labelCls} htmlFor="cp-policy">Policy</label>
          {feeTablesMissing ? (
            <>
              <select id="cp-policy" className={inputCls} disabled value="">
                <option value="">Fee policies are not set up yet</option>
              </select>
              <p className="text-xs text-slate-500 mt-1">
                Fee policies live in the fee_policies table (proposal-only
                migration 20261225-databrandix-parity.sql / 20261226-fullaccess-kpi-fees.sql,
                not run yet). Apply the migration and add policies in Fee Settings to enable this.
              </p>
            </>
          ) : feePolicies.length === 0 ? (
            <>
              <select id="cp-policy" className={inputCls} disabled value="">
                <option value="">No fee policies yet</option>
              </select>
              <p className="text-xs text-slate-500 mt-1">
                No fee policies exist yet — add one in Fee Settings.
              </p>
            </>
          ) : (
            <select
              id="cp-policy"
              className={inputCls}
              value={policyId}
              onChange={(e) => {
                setPolicyId(e.target.value);
                setApplied(false);
              }}
            >
              {feePolicies.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.semester}-{p.year})
                </option>
              ))}
            </select>
          )}
        </div>

        {/* ---- Optional Waivers ---- */}
        <div>
          <h3 className="text-sm font-bold text-slate-900 mb-2">Optional Waivers</h3>
          <div className="space-y-3">
            <div>
              <p className="text-xs font-bold text-slate-900">
                ADMISSION FAIR WAIVER{" "}
                <span className="font-medium text-slate-500">Pick one</span>
              </p>
              <div className="flex flex-wrap gap-2 mt-1.5">
                <WaiverChip name="fair" value="none" current={fairWaiver} onChange={(v) => setFairWaiver(v as FairWaiverKey)} label="None" disabled={false} />
                {FAIR_WAIVERS.map((w) => (
                  <WaiverChip
                    key={w.key}
                    name="fair"
                    value={w.key}
                    current={fairWaiver}
                    onChange={(v) => setFairWaiver(v as FairWaiverKey)}
                    label={`${w.label} (${money(w.amount)})`}
                    disabled={false}
                  />
                ))}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Fair waiver amounts are from the stored Spring 2027 fee rules (Main Policy UG ৳40,000; 7,500 Policy UG ৳30,000).
              </p>
            </div>
            <div>
              <p className="text-xs font-bold text-slate-900">
                OTHER WAIVERS{" "}
                <span className="font-medium text-slate-500">Pick one</span>
              </p>
              <div className="flex flex-wrap gap-2 mt-1.5">
                <WaiverChip name="other" value="none" current={otherWaiver} onChange={(v) => setOtherWaiver(v as OtherWaiverKey)} label="None" disabled={false} />
                {OTHER_WAIVERS.map((w) => (
                  <WaiverChip
                    key={w.key}
                    name="other"
                    value={w.key}
                    current={otherWaiver}
                    onChange={(v) => setOtherWaiver(v as OtherWaiverKey)}
                    label={`${w.label} (${w.amount}%)`}
                    disabled={false}
                  />
                ))}
              </div>
            </div>
            <div>
              <p className="text-xs font-bold text-slate-900">
                GROUP WAIVER{" "}
                <span className="font-medium text-slate-500">Pick one — can go with any other waiver</span>
              </p>
              <div className="flex flex-wrap gap-2 mt-1.5">
                <WaiverChip name="group" value="none" current={groupWaiver} onChange={(v) => setGroupWaiver(v as GroupWaiverKey)} label="None" disabled={false} />
                {GROUP_WAIVERS.map((w) => (
                  <WaiverChip
                    key={w.key}
                    name="group"
                    value={w.key}
                    current={groupWaiver}
                    onChange={(v) => setGroupWaiver(v as GroupWaiverKey)}
                    label={`${w.label} (${w.amount}%)`}
                    disabled={false}
                  />
                ))}
              </div>
            </div>
            <div>
              <p className="text-xs font-bold text-slate-900">
                BOARD OF TRUSTEES WAIVER{" "}
                <span className="font-medium text-amber-600">Exceptional cases only</span>
              </p>
              <label className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer mt-1.5">
                <input
                  type="checkbox"
                  checked={boardWaiver}
                  onChange={(e) => setBoardWaiver(e.target.checked)}
                  className="accent-blue-600"
                />
                {BOARD_WAIVER.label} ({BOARD_WAIVER.amount}%)
              </label>
              <p className="text-xs text-slate-500 mt-1">
                Board of Trustees waiver is shown exactly as in DataBrandix; it is not verified in the fee rules or website notes — confirm with BOSS before quoting it as policy.
              </p>
            </div>
          </div>
        </div>

        {/* ---- Fees + Why here? ---- */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          <div className="rounded-xl border border-slate-200 px-4 py-3 space-y-3">
            <h3 className="font-bold text-slate-900">
              Fees — {shortCode || "—"}
            </h3>
            {!applied && (
              <p className="text-sm text-slate-500">
                Press Apply to calculate the fees here.
              </p>
            )}
            <p className="text-xs text-slate-500 flex items-start gap-1.5">
              <span aria-hidden="true">ⓘ</span>
              Amounts load from Fee Settings and are computed deterministically (never AI-generated).
            </p>
            {applied && feeTablesMissing && (
              <p className="text-sm text-slate-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                Fee Settings are not set up yet — apply the fee-policies migration to enable fee computation.
              </p>
            )}
            {applied && !feeTablesMissing && selectedPolicy && !computed.rateFound && (
              <p className="text-sm text-slate-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                No rate for {shortCode} under {selectedPolicy.name} yet — add it in Fee Settings.
              </p>
            )}
            {/* ---- Engine quote (Course Fee Generator) ---- */}
            {applied && engineQuote && (
              <>
                <p className="text-xs font-semibold text-slate-700 bg-sky-50 border border-sky-200 rounded-lg px-3 py-2">
                  Full course-fee quote — from the fee rate rows (Course Fee Generator engine).
                  {engineMapping.inputs &&
                    ` Matched ${engineMapping.inputs.program} · Sum of Result ${engineMapping.inputs.resultSum} · ${engineMapping.inputs.background} · ${engineMapping.inputs.batch} · ${engineMapping.inputs.semester}.`}
                </p>
                <dl className="text-sm divide-y divide-slate-100">
                  <div className="flex justify-between gap-2 py-2">
                    <dt className="text-slate-500">Admission fee</dt>
                    <dd className="font-semibold text-slate-900">{money(engineQuote.admissionFee)}</dd>
                  </div>
                  <div className="flex justify-between gap-2 py-2">
                    <dt className="text-slate-500">Per-credit fee (after scholarship)</dt>
                    <dd className="font-semibold text-slate-900">{money(engineQuote.perCreditFee)}</dd>
                  </div>
                  <div className="flex justify-between gap-2 py-2">
                    <dt className="text-slate-500">Regular Credit Fee</dt>
                    <dd className="font-semibold text-slate-900">{money(engineQuote.regularCreditFee)}</dd>
                  </div>
                  <div className="flex justify-between gap-2 py-2">
                    <dt className="text-slate-500">Tuition Fee (after result waiver)</dt>
                    <dd className="font-semibold text-slate-900">{money(engineQuote.tuitionAfterWaiver)}</dd>
                  </div>
                  <div className="flex justify-between gap-2 py-2">
                    <dt className="text-slate-500">Tuition Fee (after fair waiver)</dt>
                    <dd className="font-semibold text-slate-900">{money(engineQuote.tuitionAfterFairWaiver)}</dd>
                  </div>
                  {engineQuote.fairWaiver > 0 && (
                    <div className="flex justify-between gap-2 py-2">
                      <dt className="text-slate-500">Admission Fair Waiver</dt>
                      <dd className="font-semibold text-slate-900">− {money(engineQuote.fairWaiver)}</dd>
                    </div>
                  )}
                  <div className="flex justify-between gap-2 py-2">
                    <dt className="text-slate-500">Monthly Fee</dt>
                    <dd className="font-semibold text-slate-900">{money(engineQuote.monthlyFee)}</dd>
                  </div>
                  <div className="flex justify-between gap-2 py-2">
                    <dt className="text-slate-500">Semester wise Fee</dt>
                    <dd className="font-semibold text-slate-900">{money(engineQuote.semesterWiseFee)}</dd>
                  </div>
                  <div className="flex justify-between gap-2 py-2">
                    <dt className="text-slate-500">Paid during admission</dt>
                    <dd className="font-semibold text-slate-900">{money(engineQuote.paidAtAdmission)}</dd>
                  </div>
                  <div className="flex justify-between gap-2 py-2">
                    <dt className="text-slate-500">Total Cost</dt>
                    <dd className="font-bold text-slate-900">{money(engineQuote.totalCost)}</dd>
                  </div>
                  <div className="flex justify-between gap-2 py-2">
                    <dt className="text-slate-500">Total Cost (without admission)</dt>
                    <dd className="font-semibold text-slate-900">{money(engineQuote.totalWithoutAdmission)}</dd>
                  </div>
                </dl>
                {Array.isArray(engineQuote.warnings) && engineQuote.warnings.length > 0 && (
                  <ul className="list-disc pl-5 space-y-1 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                    {engineQuote.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                )}
                {engineMapping.notes.map((n) => (
                  <p key={n} className="text-xs text-slate-500">{n}</p>
                ))}
                <p className="text-xs text-slate-500">
                  Full breakdown, payment chart and credit-transfer view:{" "}
                  <a href={`/leads/course-fee?leadId=${leadId}`} className="text-blue-600 hover:underline font-semibold">
                    open the Course Fee Generator for this lead
                  </a>
                  .
                </p>
              </>
            )}
            {engineNoMatch && (
              <p className="text-sm text-slate-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                Not Match — no fee rate row matches these inputs in fee_rate_rows. The preview
                below uses the old calculation instead.
              </p>
            )}
            {/* ---- Old path (computeFees) — used when the engine preview
                cannot run (see the note below for the exact reason). ---- */}
            {applied && !engineQuote && computed.rateFound && (
              <dl className="text-sm divide-y divide-slate-100">
                <div className="flex justify-between gap-2 py-2">
                  <dt className="text-slate-500">Admission fee</dt>
                  <dd className="font-semibold text-slate-900">{money(computed.admissionFee)}</dd>
                </div>
                <div className="flex justify-between gap-2 py-2">
                  <dt className="text-slate-500">Waiver (on rate)</dt>
                  <dd className="font-semibold text-slate-900">{money(computed.rateWaiver)}</dd>
                </div>
                <div className="flex justify-between gap-2 py-2">
                  <dt className="text-slate-500">Registration fee</dt>
                  <dd className="font-semibold text-slate-900">{money(computed.registrationFee)}</dd>
                </div>
                <div className="flex justify-between gap-2 py-2">
                  <dt className="text-slate-500">Per-credit fee</dt>
                  <dd className="font-semibold text-slate-900">{money(computed.perCreditFee)}</dd>
                </div>
                {computed.optionalWaiverPct > 0 && (
                  <div className="flex justify-between gap-2 py-2">
                    <dt className="text-slate-500">
                      Per-credit fee after optional waivers ({computed.optionalWaiverPct}%)
                    </dt>
                    <dd className="font-semibold text-slate-900">{money(computed.perCreditAfterWaiver)}</dd>
                  </div>
                )}
                {computed.fairWaiverAmount > 0 && (
                  <div className="flex justify-between gap-2 py-2">
                    <dt className="text-slate-500">
                      Admission Fair Waiver — {fairLabel}
                    </dt>
                    <dd className="font-semibold text-slate-900">− {money(computed.fairWaiverAmount)}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-2 py-2">
                  <dt className="text-slate-500">Paid during admission</dt>
                  <dd className="font-bold text-slate-900">{money(computed.paidDuringAdmission)}</dd>
                </div>
              </dl>
            )}
            {applied && !engineQuote && computed.rateFound && (
              <p className="text-xs text-slate-500">
                Total programme cost is not shown: fee_rates has no total-credits column, so a total cannot be computed from Fee Settings alone. The SSC / Diploma values above are recorded on the quote only — result-band merit waivers are not computed, because fee_rates has no result-band column.
              </p>
            )}
            {applied && !engineQuote && !feeRateRowsMissing && engineMapping.unavailableReason && (
              <p className="text-xs text-slate-500">
                Full course-fee quote unavailable: {engineMapping.unavailableReason}
              </p>
            )}
            {applied && !engineQuote && feeRateRowsMissing && (
              <p className="text-xs text-slate-500">
                Full course-fee quote unavailable: the fee_rate_rows table does not exist yet
                (proposal-only migrations 20261228-course-fee-rates.sql /
                20261228-course-fee-rates-seed.sql, not run). The preview above uses the old
                calculation instead.
              </p>
            )}
            {showPaymentOptions && applied && computed.rateFound && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <p className="text-sm font-semibold text-slate-900">Payment options</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Payment options are not set up yet — there is no instalment / payment-plan table in this package.
                </p>
              </div>
            )}

            {/* Quotes */}
            <div className="border-t border-slate-200 pt-3">
              <h4 className="font-bold text-slate-900 text-sm">
                Quotes — All quotes for this lead
              </h4>
              {quotesTableMissing && (
                <p className="text-xs text-slate-500 mt-1">
                  Saved quotes need the lead_quotes table (proposal-only migration 20261227-lead-quotes.sql, not run yet).
                </p>
              )}
              {quotes.length === 0 ? (
                <p className="text-sm text-slate-500 mt-1">No quotes for this lead yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100 mt-1">
                  {quotes.map((q) => (
                    <li key={q.id} className="py-2 text-sm">
                      <div className="flex justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          {programShortCode(q.program)} · {q.shift} · {q.policy_name}
                        </span>
                        <span className="text-xs text-slate-500 shrink-0">
                          {new Date(q.created_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                        </span>
                      </div>
                      <p className="text-slate-600 mt-0.5">
                        Admission {money(q.admission_fee)} · Per-credit {money(q.per_credit_fee)}
                        {q.per_credit_after_waiver !== q.per_credit_fee &&
                          ` → ${money(q.per_credit_after_waiver)} after waivers`}{" "}
                        · Paid at admission {money(q.paid_during_admission)}
                      </p>
                      <p className="text-xs text-slate-500">
                        {q.fair_waiver_amount > 0 && `${q.fair_waiver_label} (${money(q.fair_waiver_amount)}) · `}
                        {q.other_waiver_label ?? "No other waiver"}
                        {q.group_waiver_label && ` · ${q.group_waiver_label}`}
                        {q.board_waiver_applied && " · Board of Trustees Waiver"}
                        {q.created_by_name && ` · by ${q.created_by_name}`}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
              {canSave && (
                <form action={saveAction} className="mt-3">
                  <input type="hidden" name="lead_id" value={leadId} />
                  <input type="hidden" name="preview_json" value={previewJson} />
                  <button type="submit" className={btnBlue} disabled={savePending}>
                    {savePending ? "Saving…" : "Save quote"}
                  </button>
                  <p className="text-xs text-slate-500 mt-1">
                    Apply only previews. Save quote stores this calculation for the lead.
                  </p>
                </form>
              )}
              {saveState.error && (
                <p className="text-sm text-red-600 mt-2">{saveState.error}</p>
              )}
              {saveState.ok && (
                <p className="text-sm text-green-700 mt-2">Quote saved.</p>
              )}
            </div>
          </div>

          {/* Why {Program} here? */}
          <div className="rounded-xl border border-slate-200 px-4 py-3">
            <h3 className="font-bold text-slate-900">
              Why {shortCode || "—"} here?
            </h3>
            <p className="mt-3">
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 text-violet-800 text-xs font-bold px-2.5 py-1">
                University USP
              </span>
            </p>
            <ul className="list-disc pl-5 mt-2 space-y-1.5 text-sm text-slate-700">
              {UNIVERSITY_USP.map((b) => (
                <li key={b.text}>{b.text}</li>
              ))}
            </ul>
            <p className="mt-4">
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 text-violet-800 text-xs font-bold px-2.5 py-1">
                Department USP
              </span>
            </p>
            {deptUsp ? (
              <ul className="list-disc pl-5 mt-2 space-y-1.5 text-sm text-slate-700">
                {deptUsp.map((b) => (
                  <li key={b.text}>{b.text}</li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500 mt-2">
                Department USP is not available for this program yet.
              </p>
            )}
          </div>
        </div>
      </div>
    </details>
  );
}
