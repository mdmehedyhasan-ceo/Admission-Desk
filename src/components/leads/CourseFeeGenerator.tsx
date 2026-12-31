"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PROGRAMS, programShortCode } from "@/lib/programs";
import { money } from "@/lib/counseling-fees";
import {
  computeQuote,
  matchRateRow,
  QUOTA_OPTIONS,
  type CreditTransferQuote,
  type FeeRateRow,
  type GeneratorInputs,
  type PaymentChartRow,
  type Quote,
} from "@/lib/course-fees";
import { saveCourseFeeQuote, type CourseFeeActionResult } from "@/app/(app)/leads/course-fee/actions";

/* ------------------------------------------------------------------ */
/* Course Fee Generator — rebuilt as the sheet's Master Dash dashboard */
/* (dive record: course-fee-deep-dive-2026-12-28 §2 +                 */
/* dive-tabs-4-5-8.md "Tab 5 — Master Dash"; screenshot                */
/* image-3efd988b.png, read frame by frame).                           */
/*                                                                     */
/* Layout (pixel-faithful to the screenshot): maroon title bar         */
/* "Course Fee Dashboard (<semester>)" — the semester follows the      */
/* SELECTED semester; three columns below it. Left: teal label cells   */
/* + light value cells holding the SELECTABLE inputs (Program Name,    */
/* Sum of Result, Background, Batch, Institute Status, Offer           */
/* Category, Qouta, Semester, Credit Transfer). Middle: brown "Cost    */
/* Index | BDT" header, grey label cells + light value cells (Total    */
/* Regular Cost, Total Semester Fee (Fixed), Admission Fee (Fixed),    */
/* "After Scholarship On Result (…%)" with an EMPTY value cell — as    */
/* in the sheet — Monthly Fee, Total Cost (with admission fee), Total   */
/* Semesters, Approx Credit). Right: grey header (the engine's         */
/* headline) + grey label cells + light value cells (Monthly Fee,      */
/* Semester wise fee, Total Tuition Fee, Per Credit Fee After          */
/* Scholarship On Result (…%), Payment During Admission, Total Cost    */
/* (with admission fee), Total Cost (without admission fee), Total     */
/* Tuition Fee (Credit Transfer)).                                     */
/*                                                                     */
/* RECOMPUTE — LIVE, client-side. The rate rows already arrive as      */
/* props (the server read fee_rate_rows once), and the engine           */
/* (src/lib/course-fees.ts: matchRateRow + computeQuote) is            */
/* dependency-free and deterministic, so every selection change        */
/* recomputes in the browser with no server round-trip and no extra    */
/* database load. This is the ONLY engine — no second fee engine was   */
/* built. Saving a quote still goes through the server action, which   */
/* RECOMPUTES server-side from fee_rate_rows; the client's amounts     */
/* are never trusted.                                                  */
/*                                                                     */
/* SMART DEFAULTS (fewer selections next time) — from the sheet's      */
/* common case (dive §2 live values): Semester Spring-2027, Institute  */
/* Status Others Institute, Offer Category Policy-1, Credit Transfer   */
/* No. Quota defaults to "." (none, as before). Program, Sum of        */
/* Result, Background and Batch have NO invented defaults — they stay  */
/* blank until picked (Batch keeps the pre-existing "Morning" from the  */
/* page's DEFAULT_PREFILL). Approx Credit starts at 40 — the sheet's   */
/* stored Master Dash H21 value as read 2026-12-28, not a computed     */
/* default; the middle-column Approx Credit value cell always shows    */
/* it, even when Credit Transfer is No (see below).                    */
/*                                                                     */
/* PERSISTENCE — last-used selections are saved in localStorage under  */
/* `admission-desk:course-fee-inputs:<authId>` (per user, per          */
/* browser — a shared machine's browser would share it). They are      */
/* loaded only when the generator is opened WITHOUT a lead; opened     */
/* from a lead, the lead prefill wins and nothing is read or written.  */
/*                                                                     */
/* APPROX CREDIT — two sheet behaviours reproduced, not "fixed":       */
/*  (a) the Approx Credit INPUT is shown only when Credit Transfer is  */
/*      Yes — it lives inside the middle column's Approx Credit value  */
/*      cell, which becomes an editable input in that case only.       */
/*  (b) the Approx Credit VALUE cell always shows the stored value     */
/*      (40) even when Credit Transfer is No — the sheet's Master      */
/*      Dash E21="No" with H21=40. Likewise "Total Tuition Fee         */
/*      (Credit Transfer)" always shows the computed transfer tuition  */
/*      even when Credit Transfer is No (the sheet's K21 links to      */
/*      tab 9 G35 regardless of E21). It is computed by calling the    */
/*      SAME engine a second time with creditTransfer forced on —      */
/*      only its tuitionFee is used; its warnings are not shown. The   */
/*      engine charges transfer tuition on the REMAINING credits only; */
/*      the sheet's tab 9 G35 subtracts the transferred credits a      */
/*      second time (screenshot 104310 vs the engine's figure) — BOSS  */
/*      has not confirmed which is intended (dive Q3); the mismatch    */
/*      is flagged in the footnote below, never hand-matched.          */
/*                                                                     */
/* MIDDLE MONTHLY FEE — (Total Cost with admission fee BEFORE the      */
/* fair waiver − Payment During Admission) ÷ the rate row's own month  */
/* count, from engine fields (afterWaiver, paidAtAdmission, months).   */
/* The sheet's Master Dash H15 divides by a hardcoded 48 instead, so   */
/* for a 44-month row this differs from the sheet's figure (dive       */
/* §11.4); for the screenshot's BBA row (48 months) it is exactly      */
/* 6524. The right-column Monthly Fee is the engine's quota monthly    */
/* fee (K7).                                                           */
/*                                                                     */
/* The two "Total Cost (with admission fee)" cells are DIFFERENT by    */
/* design: middle = quote.afterWaiver (before the ৳40,000 fair         */
/* waiver), right = quote.quotaTotal (after it). Both come from the    */
/* engine, never hardcoded.                                            */
/*                                                                     */
/* "Qouta" is spelled EXACTLY as in the screenshot/sheet — not         */
/* corrected; see the visible note under the dashboard.                */
/*                                                                     */
/* Dashboard value cells show plain numbers (507500, not ৳507,500),   */
/* as in the sheet. Sections below the dashboard (transfer view,       */
/* payment chart) keep the CRM's ৳ formatting.                        */
/*                                                                     */
/* Empty state (fee_rate_rows missing) and per-lead prefill are kept   */
/* as before. The Counseling Panel wiring is UNTOUCHED — it links      */
/* here with ?leadId=… and uses the same engine for its preview.       */
/* ------------------------------------------------------------------ */

/* Colours sampled from the Master Dash screenshot. */
const TEAL_BG = "#5e8894"; // outer panel background
const GOLD_BORDER = "#c9a961"; // gold frame
const MAROON = "#7b1e1e"; // title bar
const TEAL_LABEL = "#14707d"; // left-column label cells
const BROWN_HEADER = "#8a5a28"; // "Cost Index" header cell
const GREY_LABEL = "#7f7f7f"; // middle/right label cells
const LIGHT_LABEL = "#d9d9d9"; // dynamic-% label cells + right header
const VALUE_BG = "#ececec"; // value cells
const INSTITUTE_GREEN = "#008000"; // the sheet shows this value in green

const BACKGROUNDS = ["HSC", "Diploma", "General"] as const;
const BATCHES = ["Morning", "Friday", "Evening"] as const;
const INSTITUTES = ["Others Institute", "Our Institute"] as const;
const OFFERS = [
  "Policy-1",
  "Policy-2",
  "Re-Admission (Zero Credit Fee-5500)",
  "40% Admission Fees Waiver",
  "30k & 10k Waiver",
  "80% Admission Fee Waiver",
] as const;
const SEMESTERS = [
  "Fall-2025",
  "Spring-2026",
  "Summer-2026",
  "Fall-2026",
  "Spring-2027",
] as const;

/** Approx Credit's stored value — Master Dash H21 as read 2026-12-28
 *  (dive §2). The middle-column cell always shows it, even when
 *  Credit Transfer is No. */
const STORED_APPROX_CREDITS = "40";

const STORAGE_PREFIX = "admission-desk:course-fee-inputs:";

/** QUOTA_OPTIONS is QuotaOption[] ({ value, pct, kind, ... }) — the
 *  dropdown shows the value as its label. */
function normaliseQuotaOptions(
  raw: unknown
): { value: string; label: string }[] {
  const list = Array.isArray(raw) ? raw : [];
  return list.map((o) =>
    typeof o === "string"
      ? { value: o, label: o }
      : { value: String(o.value ?? o.label ?? ""), label: String(o.label ?? o.value ?? "") }
  );
}

function fmtNum(n: number | undefined | null): string {
  if (n === undefined || n === null || !Number.isFinite(n)) return "—";
  return money(n);
}

/** Plain sheet-style number for the dashboard cells: 507500, not
 *  ৳507,500 — as shown in the Master Dash screenshot. */
function fmtPlain(n: number | undefined | null): string {
  if (n === undefined || n === null || !Number.isFinite(n)) return "—";
  if (Number.isInteger(n)) return String(n);
  return String(Math.round(n * 100) / 100);
}

function SummaryRow({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className="flex justify-between gap-2 py-2">
      <dt className="text-slate-500">{label}</dt>
      <dd className={bold ? "font-bold text-slate-900" : "font-semibold text-slate-900"}>{value}</dd>
    </div>
  );
}

export interface CourseFeePrefill {
  program: string;
  resultSum: string;
  background: string;
  batch: string;
  institute: string;
  offer: string;
  quota: string;
  semester: string;
  creditTransfer: boolean;
  approxCredits: string;
}

interface PersistedSelections {
  program: string;
  resultSum: string;
  background: string;
  batch: string;
  institute: string;
  offer: string;
  quota: string;
  semester: string;
  creditTransfer: boolean;
  approxCredits: string;
}

function isOneOf<T extends readonly string[]>(value: unknown, list: T): value is T[number] {
  return typeof value === "string" && (list as readonly string[]).includes(value);
}

/** Read + validate the persisted selections for this user. Anything
 *  unrecognised is dropped, never applied blindly. */
function loadPersisted(userKey: string): PersistedSelections | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + userKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const program =
      typeof parsed.program === "string" &&
      PROGRAMS.some((p) => p.code === programShortCode(parsed.program as string))
        ? programShortCode(parsed.program as string)
        : "";
    const resultSum =
      typeof parsed.resultSum === "string" && parsed.resultSum.trim() !== "" && Number.isFinite(Number(parsed.resultSum))
        ? parsed.resultSum
        : "";
    const quotaValues = new Set([...QUOTA_OPTIONS.map((q) => q.value), "."]);
    return {
      program,
      resultSum,
      background: isOneOf(parsed.background, BACKGROUNDS) ? parsed.background : "",
      batch: isOneOf(parsed.batch, BATCHES) ? parsed.batch : "",
      institute: isOneOf(parsed.institute, INSTITUTES) ? parsed.institute : "",
      offer: isOneOf(parsed.offer, OFFERS) ? parsed.offer : "",
      quota:
        typeof parsed.quota === "string" && quotaValues.has(parsed.quota) ? parsed.quota : ".",
      semester: isOneOf(parsed.semester, SEMESTERS) ? parsed.semester : "",
      creditTransfer: parsed.creditTransfer === true,
      approxCredits:
        typeof parsed.approxCredits === "string" && Number.isFinite(Number(parsed.approxCredits))
          ? parsed.approxCredits
          : "",
    };
  } catch {
    return null;
  }
}

/* ---- Dashboard cell helpers (single 6-column grid; on small screens
   the grid collapses to label/value pairs, one section per row). ---- */

function LabelCell({
  children,
  bg,
  color = "#ffffff",
}: {
  children: React.ReactNode;
  bg: string;
  color?: string;
}) {
  return (
    <div
      className="flex items-center px-3 py-2 text-sm font-bold leading-snug"
      style={{ backgroundColor: bg, color }}
    >
      {children}
    </div>
  );
}

function ValueCell({
  children,
  align = "left",
}: {
  children: React.ReactNode;
  align?: "left" | "center" | "right";
}) {
  return (
    <div
      className="flex items-center px-3 py-2 text-base font-bold text-slate-900 leading-snug"
      style={{ backgroundColor: VALUE_BG, textAlign: align, justifyContent: align === "center" ? "center" : align === "right" ? "flex-end" : "flex-start" }}
    >
      {children}
    </div>
  );
}

const selectInCellCls =
  "w-full bg-transparent font-bold text-slate-900 text-base outline-none cursor-pointer";
const inputInCellCls =
  "w-full bg-transparent font-bold text-slate-900 text-base outline-none";

export function CourseFeeGenerator({
  rows,
  rowsMissing,
  leadId,
  leadName,
  prefill,
  writable,
  userKey,
}: {
  rows: FeeRateRow[];
  rowsMissing: boolean;
  leadId: string | null;
  leadName: string | null;
  prefill: CourseFeePrefill;
  writable: boolean;
  /** Supabase auth id — scopes the localStorage key per user. */
  userKey: string;
}) {
  const router = useRouter();
  const quotaOptions = useMemo(
    () => normaliseQuotaOptions(QUOTA_OPTIONS),
    []
  );
  /* The sheet's "none" quota is "." (dive §2 E17). Keep it first and
     dedupe in case QUOTA_OPTIONS already carries a none entry. */
  const quotaChoices = useMemo(() => {
    const seen = new Set<string>();
    const all = [{ value: ".", label: "None" }, ...quotaOptions];
    return all.filter((o) => (seen.has(o.value) ? false : (seen.add(o.value), true)));
  }, [quotaOptions]);

  const [program, setProgram] = useState(prefill.program);
  const [resultSum, setResultSum] = useState(prefill.resultSum);
  const [background, setBackground] = useState(prefill.background);
  const [batch, setBatch] = useState(prefill.batch);
  const [institute, setInstitute] = useState(prefill.institute);
  const [offer, setOffer] = useState(prefill.offer);
  const [quota, setQuota] = useState(prefill.quota);
  const [semester, setSemester] = useState(prefill.semester);
  const [creditTransfer, setCreditTransfer] = useState(prefill.creditTransfer);
  const [approxCredits, setApproxCredits] = useState(
    prefill.approxCredits || STORED_APPROX_CREDITS
  );

  /* ---- Persistence (standalone only; a lead prefill always wins) ---- */
  const hydratedRef = useRef(false);
  useEffect(() => {
    if (leadId) {
      hydratedRef.current = true;
      return;
    }
    const saved = loadPersisted(userKey || "anon");
    if (saved) {
      if (saved.program) setProgram(saved.program);
      if (saved.resultSum) setResultSum(saved.resultSum);
      if (saved.background) setBackground(saved.background);
      if (saved.batch) setBatch(saved.batch);
      if (saved.institute) setInstitute(saved.institute);
      if (saved.offer) setOffer(saved.offer);
      if (saved.quota) setQuota(saved.quota);
      if (saved.semester) setSemester(saved.semester);
      setCreditTransfer(saved.creditTransfer);
      if (saved.approxCredits) setApproxCredits(saved.approxCredits);
    }
    hydratedRef.current = true;
    // Load once, on mount, standalone only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (leadId || !hydratedRef.current) return;
    try {
      const payload: PersistedSelections = {
        program,
        resultSum,
        background,
        batch,
        institute,
        offer,
        quota,
        semester,
        creditTransfer,
        approxCredits,
      };
      window.localStorage.setItem(STORAGE_PREFIX + (userKey || "anon"), JSON.stringify(payload));
    } catch {
      /* Storage unavailable (private mode, quota) — the generator
         still works; selections just are not remembered. */
    }
  }, [program, resultSum, background, batch, institute, offer, quota, semester, creditTransfer, approxCredits, leadId, userKey]);

  const approxNum = useMemo(() => {
    const n = Number(approxCredits);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }, [approxCredits]);

  /* LIVE recompute (client-side, single engine — see header): every
     selection change re-runs matchRateRow + computeQuote at once. */
  const inputs: GeneratorInputs | null = useMemo(() => {
    const sum = Number(resultSum);
    if (!program || !Number.isFinite(sum) || !background || !batch || !institute || !offer || !semester) {
      return null;
    }
    return {
      program: programShortCode(program),
      resultSum: sum,
      background: background as GeneratorInputs["background"],
      batch: batch as GeneratorInputs["batch"],
      institute: institute as GeneratorInputs["institute"],
      offer,
      quota,
      semester,
      creditTransfer,
      approxCredits: creditTransfer ? Number(approxCredits) || 0 : 0,
    };
  }, [program, resultSum, background, batch, institute, offer, quota, semester, creditTransfer, approxCredits]);

  const matchedRow = useMemo(
    () => (inputs ? matchRateRow(rows, inputs) : null),
    [inputs, rows]
  );
  const quote = useMemo(
    () => (inputs && matchedRow ? computeQuote(matchedRow, inputs) : null),
    [inputs, matchedRow]
  );

  /* "Total Tuition Fee (Credit Transfer)" — ALWAYS shown, even when
     Credit Transfer is No (sheet Master Dash K21). Same engine, run a
     second time with creditTransfer forced on; only the tuition fee
     is taken from it. */
  const transferTuition = useMemo(() => {
    if (!inputs || !matchedRow || approxNum === null) return null;
    const probe = computeQuote(matchedRow, {
      ...inputs,
      creditTransfer: true,
      approxCredits: approxNum,
    });
    return probe.creditTransfer ? probe.creditTransfer.tuitionFee : null;
  }, [inputs, matchedRow, approxNum]);

  /* Middle-column Monthly Fee (Master Dash H15): (after-waiver total
     − paid at admission) ÷ the rate row's own month count. The sheet
     divides by a hardcoded 48; the engine's row month count is used
     here instead (dive §11.4 — see the footnote under the dashboard). */
  const middleMonthlyFee = useMemo(() => {
    if (!quote || quote.row.months <= 0) return null;
    return Math.ceil((quote.afterWaiver - quote.paidAtAdmission) / quote.row.months);
  }, [quote]);

  const inputsJson = useMemo(() => (inputs ? JSON.stringify(inputs) : ""), [inputs]);

  const [saveState, saveAction, savePending] = useActionState<CourseFeeActionResult, FormData>(
    saveCourseFeeQuote,
    { ok: false }
  );
  useEffect(() => {
    if (saveState.ok) router.refresh();
  }, [saveState.ok, router]);

  const chartRows: PaymentChartRow[] = quote ? quote.paymentChart : [];
  const transfer: CreditTransferQuote | null = quote ? quote.creditTransfer : null;
  const waiverPct = quote ? quote.waiverPct : null;
  const scholarshipLabel =
    waiverPct === null
      ? "After Scholarship On Result"
      : `After Scholarship On Result ( ${waiverPct}%)`;
  const rightHeader = quote ? quote.headline : "After Scholarship On Result & Admission Fair Waiver";
  const programInfo = program ? PROGRAMS.find((p) => p.code === programShortCode(program)) : undefined;

  return (
    <div className="space-y-4">
      {/* Lead line */}
      {leadId && leadName && (
        <p className="text-sm text-slate-600">
          For lead:{" "}
          <Link href={`/leads/${leadId}`} className="font-semibold text-blue-600 hover:underline">
            {leadName}
          </Link>{" "}
          — inputs are prefilled from the lead where the lead stores them; check them before
          quoting.
        </p>
      )}

      {rowsMissing && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-sm text-slate-700">
          <p className="font-semibold text-slate-900">Fee rate rows are not set up yet.</p>
          <p className="mt-1">
            The <code>fee_rate_rows</code> table does not exist in the live database yet. Apply
            the proposal-only migration{" "}
            <code>supabase/migrations/20261228-course-fee-rates.sql</code> and then the seed{" "}
            <code>supabase/migrations/20261228-course-fee-rates-seed.sql</code> (427 Spring-2027
            rows) first — this generator reads live rows only and never invents rates.
          </p>
        </div>
      )}

      {/* ---- Master Dash dashboard ---- */}
      <div
        className="rounded-sm p-1.5"
        style={{ backgroundColor: TEAL_BG, border: `2px solid ${GOLD_BORDER}` }}
      >
        {/* Maroon title bar — semester follows the selected semester. */}
        <div
          className="text-center text-white font-bold text-xl sm:text-2xl py-2 px-2"
          style={{ backgroundColor: MAROON }}
        >
          Course Fee Dashboard{semester ? ` (${semester})` : ""}
        </div>

        <div
          className="grid grid-cols-[110px_1fr] lg:grid-cols-[1.1fr_1.9fr_1.7fr_0.9fr_1.9fr_0.9fr] gap-[2px] mt-1.5"
        >
          {/* Row 1 — Program Name | Cost Index / BDT | right header */}
          <LabelCell bg={TEAL_LABEL}>Program Name</LabelCell>
          <ValueCell>
            <select
              aria-label="Program Name"
              className={selectInCellCls}
              value={program}
              onChange={(e) => setProgram(e.target.value)}
            >
              <option value="">Select program</option>
              {PROGRAMS.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.code}
                </option>
              ))}
            </select>
          </ValueCell>
          <LabelCell bg={BROWN_HEADER}>
            <span className="w-full text-center">Cost Index</span>
          </LabelCell>
          <ValueCell align="center">BDT</ValueCell>
          <div
            className="col-span-2 flex items-center justify-center text-center px-3 py-2 text-sm font-bold text-slate-900 leading-snug"
            style={{ backgroundColor: LIGHT_LABEL }}
          >
            {rightHeader}
          </div>

          {/* Row 2 — Sum of Result | Total Regular Cost | Monthly Fee */}
          <LabelCell bg={TEAL_LABEL}>Sum of Result</LabelCell>
          <ValueCell>
            <input
              aria-label="Sum of Result"
              className={inputInCellCls}
              inputMode="decimal"
              placeholder="e.g. 9.5"
              value={resultSum}
              onChange={(e) => setResultSum(e.target.value)}
            />
          </ValueCell>
          <LabelCell bg={GREY_LABEL}>Total Regular Cost</LabelCell>
          <ValueCell>{fmtPlain(quote ? quote.regularFees : null)}</ValueCell>
          <LabelCell bg={GREY_LABEL}>Monthly Fee</LabelCell>
          <ValueCell>{fmtPlain(quote ? quote.monthlyFee : null)}</ValueCell>

          {/* Row 3 — Background | Total Semester Fee (Fixed) | Semester wise fee */}
          <LabelCell bg={TEAL_LABEL}>Background</LabelCell>
          <ValueCell>
            <select
              aria-label="Background"
              className={selectInCellCls}
              value={background}
              onChange={(e) => setBackground(e.target.value)}
            >
              <option value="">Select</option>
              {BACKGROUNDS.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </ValueCell>
          <LabelCell bg={GREY_LABEL}>Total Semester Fee (Fixed)</LabelCell>
          <ValueCell>{fmtPlain(quote ? quote.semesterFee : null)}</ValueCell>
          <LabelCell bg={GREY_LABEL}>Semester wise fee</LabelCell>
          <ValueCell>{fmtPlain(quote ? quote.semesterWiseFee : null)}</ValueCell>

          {/* Row 4 — Batch | Admission Fee (Fixed) | Total Tuition Fee */}
          <LabelCell bg={TEAL_LABEL}>Batch</LabelCell>
          <ValueCell>
            <select
              aria-label="Batch"
              className={selectInCellCls}
              value={batch}
              onChange={(e) => setBatch(e.target.value)}
            >
              <option value="">Select</option>
              {BATCHES.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </ValueCell>
          <LabelCell bg={GREY_LABEL}>Admission Fee (Fixed)</LabelCell>
          <ValueCell>{fmtPlain(quote ? quote.admissionFee : null)}</ValueCell>
          <LabelCell bg={GREY_LABEL}>Total Tuition Fee</LabelCell>
          <ValueCell>{fmtPlain(quote ? quote.tuitionAfterFairWaiver : null)}</ValueCell>

          {/* Row 5 — Institute Status | After Scholarship… (value EMPTY, as in the sheet) | Per Credit Fee… */}
          <LabelCell bg={TEAL_LABEL}>Institute Status</LabelCell>
          <ValueCell>
            <select
              aria-label="Institute Status"
              className={selectInCellCls}
              style={{ color: INSTITUTE_GREEN }}
              value={institute}
              onChange={(e) => setInstitute(e.target.value)}
            >
              <option value="">Select</option>
              {INSTITUTES.map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          </ValueCell>
          <LabelCell bg={LIGHT_LABEL} color="#1f2937">{scholarshipLabel}</LabelCell>
          <ValueCell>
            {/* Empty in the sheet (Master Dash H13 has no value) — reproduced as empty. */}
            <span aria-label="No value in the sheet for this row">&nbsp;</span>
          </ValueCell>
          <LabelCell bg={GREY_LABEL}>Per Credit Fee {scholarshipLabel}</LabelCell>
          <ValueCell>{fmtPlain(quote ? quote.perCreditFee : null)}</ValueCell>

          {/* Row 6 — Offer Category | Monthly Fee | Payment During Admission */}
          <LabelCell bg={TEAL_LABEL}>Offer Category</LabelCell>
          <ValueCell>
            <select
              aria-label="Offer Category"
              className={selectInCellCls}
              value={offer}
              onChange={(e) => setOffer(e.target.value)}
            >
              <option value="">Select</option>
              {OFFERS.map((o) => (
                <option key={o} value={o}>{o}</option>
              ))}
            </select>
          </ValueCell>
          <LabelCell bg={GREY_LABEL}>Monthly Fee</LabelCell>
          <ValueCell>{fmtPlain(middleMonthlyFee)}</ValueCell>
          <LabelCell bg={GREY_LABEL}>
            <span>
              Payment During Admission
              <span className="block text-[10px] font-normal leading-tight">
                Payment must be made at the time of admission.
              </span>
            </span>
          </LabelCell>
          <ValueCell>{fmtPlain(quote ? quote.paidAtAdmission : null)}</ValueCell>

          {/* Row 7 — Qouta | Total Cost (with admission fee) | Total Cost (with admission fee) */}
          <LabelCell bg={TEAL_LABEL}>Qouta</LabelCell>
          <ValueCell>
            <select
              aria-label="Qouta"
              className={selectInCellCls}
              value={quota}
              onChange={(e) => setQuota(e.target.value)}
            >
              {quotaChoices.map((q) => (
                <option key={q.value} value={q.value}>{q.label}</option>
              ))}
            </select>
          </ValueCell>
          <LabelCell bg={GREY_LABEL}>Total Cost (with admission fee)</LabelCell>
          <ValueCell>{fmtPlain(quote ? quote.afterWaiver : null)}</ValueCell>
          <LabelCell bg={GREY_LABEL}>Total Cost (with admission fee)</LabelCell>
          <ValueCell>{fmtPlain(quote ? quote.quotaTotal : null)}</ValueCell>

          {/* Row 8 — Semester | Total Semesters | Total Cost (without admission fee) */}
          <LabelCell bg={TEAL_LABEL}>Semester</LabelCell>
          <ValueCell>
            <select
              aria-label="Semester"
              className={selectInCellCls}
              value={semester}
              onChange={(e) => setSemester(e.target.value)}
            >
              <option value="">Select</option>
              {SEMESTERS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </ValueCell>
          <LabelCell bg={GREY_LABEL}>Total Semesters</LabelCell>
          <ValueCell>{fmtPlain(quote ? quote.row.semesters : null)}</ValueCell>
          <LabelCell bg={GREY_LABEL}>Total Cost (without admission fee)</LabelCell>
          <ValueCell>{fmtPlain(quote ? quote.totalWithoutAdmission : null)}</ValueCell>

          {/* Row 9 — Credit Transfer | Approx Credit | Total Tuition Fee (Credit Transfer) */}
          <LabelCell bg={TEAL_LABEL}>Credit Transfer</LabelCell>
          <ValueCell>
            <select
              aria-label="Credit Transfer"
              className={selectInCellCls}
              value={creditTransfer ? "Yes" : "No"}
              onChange={(e) => setCreditTransfer(e.target.value === "Yes")}
            >
              <option value="No">No</option>
              <option value="Yes">Yes</option>
            </select>
          </ValueCell>
          <LabelCell bg={GREY_LABEL}>Approx Credit</LabelCell>
          <ValueCell>
            {creditTransfer ? (
              <input
                aria-label="Approx Credit"
                className={inputInCellCls}
                inputMode="decimal"
                placeholder="Approx Credit"
                value={approxCredits}
                onChange={(e) => setApproxCredits(e.target.value)}
              />
            ) : (
              /* Stored value shown even when Credit Transfer is No —
                 the sheet's Master Dash E21="No" with H21=40. */
              <span>{approxCredits.trim() === "" ? "—" : approxCredits}</span>
            )}
          </ValueCell>
          <LabelCell bg={GREY_LABEL}>Total Tuition Fee (Credit Transfer)</LabelCell>
          <ValueCell>{fmtPlain(transferTuition)}</ValueCell>
        </div>
      </div>

      {/* Dashboard footnotes */}
      <div className="text-xs text-slate-500 space-y-1">
        {programInfo && (
          <p>
            {programInfo.code} — {programInfo.name}
            {quote ? ` · Result band ${quote.bandText} · Tuition waiver ${quote.waiverPct}%` : ""}
          </p>
        )}
        <p>
          Spelling “Qouta” is exactly as in the sheet (Master Dash E17) — please confirm it is
          correct.
        </p>
        <p>
          Middle-column Monthly Fee uses the rate row&apos;s own month count; the sheet&apos;s
          Master Dash H15 divides by a hardcoded 48 instead (deep-dive §11.4).
        </p>
        <p>
          Total Tuition Fee (Credit Transfer) is always computed from the stored Approx Credit,
          even when Credit Transfer is No — as in the sheet (Master Dash K21). The engine charges
          transfer tuition on the remaining credits only; the sheet&apos;s tab 9 subtracts the
          transferred credits a second time — BOSS has not confirmed which is intended
          (deep-dive Q3).
        </p>
        {!leadId && (
          <p>
            Your selections are remembered on this browser for next time (per user).
          </p>
        )}
      </div>

      {/* ---- Incomplete inputs / No match ---- */}
      {!inputs && !rowsMissing && (
        <p className="text-sm text-slate-500">
          Pick a program, Sum of Result and Background — Semester, Institute Status, Offer
          Category and Credit Transfer already have defaults, and the rest of the dashboard
          fills in live.
        </p>
      )}
      {inputs && !matchedRow && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm px-4 py-4">
          <p className="text-lg font-bold text-slate-900">Not Match</p>
          <p className="text-sm text-slate-600 mt-1">
            No fee rate row matches {inputs.program} · Sum of Result {inputs.resultSum} ·{" "}
            {inputs.background} · {inputs.batch} · {inputs.institute} · {inputs.offer} ·{" "}
            {inputs.semester}. Check the inputs, or add the missing rate row in Fee Settings.
          </p>
        </div>
      )}

      {/* ---- Quote details (below the dashboard) ---- */}
      {quote && (
        <div className="space-y-4">
          {/* Warnings — engine warnings shown verbatim */}
          {Array.isArray(quote.warnings) && quote.warnings.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
              <h2 className="font-bold text-slate-900 text-sm">Warnings</h2>
              <ul className="list-disc pl-5 mt-1 space-y-1 text-sm text-slate-700">
                {quote.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Credit-transfer adjusted view */}
          {creditTransfer && transfer && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm px-4 py-4">
              <h2 className="font-bold text-slate-900">Credit Transfer — Adjusted Quote</h2>
              <p className="text-xs text-slate-500 mt-1">
                Transfer tuition is charged on the remaining credits only (the sheet&apos;s
                double-subtraction is not reproduced — see the warnings above if the engine
                flagged it).
              </p>
              <dl className="text-sm divide-y divide-slate-100 mt-1">
                <SummaryRow label="Transferred Credits" value={String(transfer.transferredCredits)} />
                <SummaryRow label="Adjusted Total Semesters" value={String(transfer.semesters)} />
                <SummaryRow label="Adjusted Course Duration (months)" value={String(transfer.months)} />
                <SummaryRow label="Adjusted Total Credits" value={String(transfer.credits)} />
                <SummaryRow label="Adjusted Total Semester Fee" value={fmtNum(transfer.semesterFee)} />
                <SummaryRow label="Credit Transfer / Exemption Fee" value={fmtNum(transfer.transferFee)} />
                <SummaryRow label="Adjusted Tuition Fee" value={fmtNum(transfer.tuitionFee)} />
                <SummaryRow label="Adjusted Monthly Fee" value={fmtNum(transfer.monthlyFee)} />
                <SummaryRow label="Adjusted Semester Wise Fee" value={fmtNum(transfer.semesterWiseFee)} />
                <SummaryRow label="Adjusted Yearly Fee" value={fmtNum(transfer.yearlyFee)} />
                <SummaryRow label="Adjusted Total Cost" value={fmtNum(transfer.totalCost)} bold />
              </dl>
            </div>
          )}

          {/* Payment chart — semester numbers only, no due dates */}
          {chartRows.length > 0 && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm px-4 py-4 overflow-x-auto">
              <h2 className="font-bold text-slate-900">Course Payment Chart</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                One row per semester. The sheet has no due dates, so none are shown.
              </p>
              <table className="w-full text-sm mt-3 min-w-[640px]">
                <thead>
                  <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
                    <th className="py-2 pr-2 font-semibold">Semester</th>
                    <th className="py-2 pr-2 font-semibold text-right">Credit</th>
                    <th className="py-2 pr-2 font-semibold text-right">Semester Fee</th>
                    <th className="py-2 pr-2 font-semibold text-right">Tuition</th>
                    <th className="py-2 pr-2 font-semibold text-right">Admission Fee</th>
                    <th className="py-2 pr-2 font-semibold text-right">Waiver</th>
                    <th className="py-2 pr-2 font-semibold text-right">Quota</th>
                    <th className="py-2 font-semibold text-right">Semester wise Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {chartRows.map((r, i) => (
                    <tr key={i} className="border-b border-slate-100">
                      <td className="py-2 pr-2 font-medium text-slate-900">{r.label}</td>
                      <td className="py-2 pr-2 text-right">{r.credits}</td>
                      <td className="py-2 pr-2 text-right">{fmtNum(r.semesterFee)}</td>
                      <td className="py-2 pr-2 text-right">{fmtNum(r.tuitionFee)}</td>
                      <td className="py-2 pr-2 text-right">{fmtNum(r.admissionFee)}</td>
                      <td className="py-2 pr-2 text-right">{fmtNum(r.waiver)}</td>
                      <td className="py-2 pr-2 text-right">{fmtNum(r.quota)}</td>
                      <td className="py-2 text-right font-semibold text-slate-900">{fmtNum(r.semesterWiseCost)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="font-semibold text-slate-900">
                    <td className="py-2 pr-2">Total</td>
                    <td className="py-2 pr-2 text-right">
                      {chartRows.reduce((s, r) => s + r.credits, 0)}
                    </td>
                    <td className="py-2 pr-2 text-right">{fmtNum(chartRows.reduce((s, r) => s + r.semesterFee, 0))}</td>
                    <td className="py-2 pr-2 text-right">{fmtNum(chartRows.reduce((s, r) => s + r.tuitionFee, 0))}</td>
                    <td className="py-2 pr-2 text-right">{fmtNum(chartRows.reduce((s, r) => s + r.admissionFee, 0))}</td>
                    <td className="py-2 pr-2 text-right">{fmtNum(chartRows.reduce((s, r) => s + r.waiver, 0))}</td>
                    <td className="py-2 pr-2 text-right">{fmtNum(chartRows.reduce((s, r) => s + r.quota, 0))}</td>
                    <td className="py-2 text-right">{fmtNum(quote.paymentChartTotal)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          {/* Save quote (lead only) */}
          {leadId && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm px-4 py-4">
              <h2 className="font-bold text-slate-900 text-sm">Save quote for this lead</h2>
              {writable && inputs ? (
                <form action={saveAction} className="mt-2">
                  <input type="hidden" name="lead_id" value={leadId} />
                  <input type="hidden" name="inputs_json" value={inputsJson} />
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg px-4 py-2 text-sm disabled:opacity-60"
                    disabled={savePending}
                  >
                    {savePending ? "Saving…" : "Save quote"}
                  </button>
                  <p className="text-xs text-slate-500 mt-1">
                    Saves the amounts above against this lead. The server recomputes them from
                    the fee rate rows — the amounts shown here are never trusted for saving.
                  </p>
                </form>
              ) : (
                <p className="text-sm text-slate-500 mt-1">
                  {writable
                    ? "Complete the inputs above to generate a quote first."
                    : "Your role is read-only — you can generate quotes but not save them."}
                </p>
              )}
              {saveState.error && (
                <p className="text-sm text-red-600 mt-2">{saveState.error}</p>
              )}
              {saveState.ok && (
                <p className="text-sm text-green-700 mt-2">
                  Quote saved.{" "}
                  <Link href={`/leads/${leadId}`} className="underline">
                    View the lead
                  </Link>{" "}
                  to see it in the Counseling Panel&apos;s quote list.
                </p>
              )}
            </div>
          )}
          {!leadId && (
            <p className="text-xs text-slate-500">
              Standalone use — this quote is not saved to any lead. Open the generator from a
              lead to save the quote against that lead.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
