/* ------------------------------------------------------------------ */
/* Course Fee Generator — the single deterministic fee engine.         */
/*                                                                     */
/* SOURCE: the course-fee deep dive of 2026-12-28                      */
/* (course-fee-deep-dive-2026-12-28.md), built ONLY from that record.  */
/* The spreadsheet is "Support-Course Fee Information_SU"; the live    */
/* generation path is Master Dash (inputs) -> Results (calculator) ->  */
/* Final Data'25 (rate table). This module implements dive §3–§7       */
/* exactly: the 8-condition rate-row match, the §4 row formulas, the   */
/* §5 outputs, the §6 credit-transfer adjustment and the §7 payment    */
/* chart.                                                              */
/*                                                                     */
/* RELATIONSHIP TO computeFees() (src/lib/counseling-fees.ts):         */
/*   - computeFees() KEEPS its job: the Counseling Panel's Apply       */
/*     preview from a fee_rates row + the panel's picked waivers       */
/*     (fair / other / group / board, added together — a flagged       */
/*     assumption there). It knows nothing about result bands,         */
/*     backgrounds, batches, offers or semesters, and it computes no   */
/*     total cost (fee_rates has no credits column).                   */
/*   - THIS engine REPLACES computeFees() for course-fee generation:   */
/*     the Course Fee Generator (standalone page + per-lead entry)     */
/*     and the Counseling Panel's Apply preview once the UI worker     */
/*     rewires it. It matches one fee_rate_rows row on all 8           */
/*     dimensions, recomputes every figure from that row, applies      */
/*     exactly ONE quota per quote (the sheet never combines two        */
/*     percentage waivers on one quote — Master Dash E17 is a single   */
/*     value), and produces a total cost, monthly / semester-wise      */
/*     fees and a payment chart.                                       */
/*   - This engine is usable standalone from a rate row: it has NO     */
/*     dependency on counseling-fees.ts. It only imports               */
/*     programShortCode() from ./programs.                             */
/*   - Nothing here is hardcoded from the fee sheet as a constant:     */
/*     every amount comes from the matched rate row (fee_rate_rows,    */
/*     seeded from the verified Spring-2027 CSV) or from the quota     */
/*     table below, which is the sheet's Results D48:F60 table as      */
/*     data. The only literal amounts are the sheet's own flat fees:   */
/*     the ৳20,000 credit-transfer fee (tab 9, typed literal) and the  */
/*     known flat fair-waiver set used only to validate the row's      */
/*     implied fair waiver — never to compute a quote.                 */
/*                                                                     */
/* SHEET BUGS DELIBERATELY NOT REPRODUCED (dive §11 / §13):           */
/*   1. Tab 11 quota #N/A — the chart's quota lookup used Results      */
/*      F8:H12, which has no Board of Trustees row. The chart here     */
/*      resolves the quota through the D48-style table (QUOTA_OPTIONS  */
/*      below), so the Board of Trustees case computes.                */
/*   2. Tab 9 G35 double-subtraction — the sheet charges transfer      */
/*      tuition on (remaining credits − transferred credits again).    */
/*      This engine charges tuition on the REMAINING credits only.     */
/*      BOSS has NOT confirmed which is intended; every transfer       */
/*      quote carries that as a warning.                               */
/*   3. S-column parenthesis bug — 78 Final Data rows compute          */
/*      (Q+F−(Z−H)/D). Recomputed semester-wise fees here use the      */
/*      corrected parenthesisation (Q+F−(Z−H))/D. (The seeded          */
/*      Spring-2027 block in fact stores the plain (Q+F)/D for all     */
/*      427 rows — verified — so the cross-check accepts the plain     */
/*      formula and the sister variant, and warns on anything else.)   */
/*   4. The chart's per-semester quota in the sheet divides by the     */
/*      semester count TWICE (÷ semesters ÷ COUNTA of the semester     */
/*      labels), which under-applies the quota by ~90%. The chart      */
/*      here divides once, so the chart reconciles to the quota        */
/*      total. The sheet also spreads the fair waiver over all         */
/*      semesters starting from semester 2, which under-applies it     */
/*      by one semester's share (its own total only reaches ৳40,000    */
/*      via an unguarded phantom 12th row); the chart here spreads     */
/*      it over semesters 2..n, so the chart reconciles exactly.       */
/*      Both deviations are flagged in the quote's warnings.           */
/*                                                                     */
/* OPEN CONFLICTS / DECISIONS (see also Quote.warnings):               */
/*   - Board of Trustees waiver: 10% here (sheet Results D48:F60 +    */
/*     Master Dash demo) vs 5% in the Counseling Panel (DataBrandix    */
/*     screenshot only). BOSS to decide (dive Q1).                     */
/*   - LLM-2 vs LLMP-2: the Programs tab says LLM-2, the fee tabs     */
/*     say LLMP-2. Both spellings match the same programme here.       */
/*   - "15% Payment Waiver" stores 53% and "80% Admission Fee         */
/*     Waiver" stores 0% in the sheet — encoded as stored, flagged.    */
/*   - The 8-condition match needs exactly one row; the seed has no    */
/*     duplicate match keys (verified over all 427 rows).              */
/* ------------------------------------------------------------------ */

import { programShortCode } from "./programs";

/* ------------------------------------------------------------------ */
/* Inputs — Master Dash (dive §2).                                     */
/* ------------------------------------------------------------------ */

export interface GeneratorInputs {
  /** Program short code, e.g. "CSE" (or a stored value like "UG - CSE"). */
  program: string;
  /** Sum of Result — matched against the row's [bandLow, bandHigh]. */
  resultSum: number;
  background: "HSC" | "Diploma" | "General";
  batch: "Morning" | "Friday" | "Evening";
  /** Institute status — the rate row's `sister` column. */
  institute: "Others Institute" | "Our Institute";
  /** Offer category, e.g. "Policy-1". */
  offer: string;
  /** Quota label as on Master Dash E17, e.g. "10% Board of Trustees
   *  Waiver (Special)" or "." for none. */
  quota: string;
  /** Semester block, e.g. "Spring-2027". */
  semester: string;
  /** Credit Transfer (Master Dash E21). No formula in the sheet
   *  checks it — the transfer template computes from approxCredits
   *  alone — but the CRM honours it: the transfer adjustment is
   *  applied only when this is true. */
  creditTransfer: boolean;
  /** Approx Credit (Master Dash H21) — transferred-credit count,
   *  typed by hand. There is no qualification -> credits mapping
   *  anywhere in the sheet. */
  approxCredits: number;
}

/* ------------------------------------------------------------------ */
/* Rate row — one row of Final Data'25 / fee_rate_rows (dive §4).      */
/* Field names follow the CSV mapping (see the seed file header): the   */
/* CSV drops the quota columns W/X/Y and the AG column, renames the    */
/* second "Tuition Fee" to "Tuition Fee (2)", and collapses the        */
/* "Total Semester" text column to the number. Quota amounts (W/X/Y)   */
/* are COMPUTED by this engine, never seeded.                          */
/*                                                                     */
/* Column letters below are Final Data'25 columns; the letters in      */
/* parentheses are the Results-row-5 columns that pull them.           */
/* ------------------------------------------------------------------ */

export interface FeeRateRow {
  /** A Program. */
  program: string;
  /** B Total Credit. */
  credits: number;
  /** D Total Semester (number). The C text form ("5 x 2=10") is not stored. */
  semesters: number;
  /** E Total Month. */
  months: number;
  /** F Total Semester Fee (a). */
  semesterFee: number;
  /** G Total Tuition Fee (b) — pre-waiver tuition, usually B × AE. */
  tuitionFee: number;
  /** H Admission Fee (c). */
  admissionFee: number;
  /** I Regular Fees (a+b+c) = H+G+F. Stored; recomputed as a cross-check. */
  regularFees: number;
  /** J Result band text, e.g. "8.00-9.00" (display only — matching
   *  uses bandLow/bandHigh). */
  bandText: string;
  /** K Band low — VALUE(LEFT(J,3)). */
  bandLow: number;
  /** L Band high — VALUE(RIGHT(J,4)) (RIGHT(J,5) for "2.50-14.00"). */
  bandHigh: number;
  /** M Tuition Waiver % (typed per row; no formula links it to anything). */
  waiverPct: number;
  /** N Per Credit Fee (after scholarship — typed, NOT derived from M or AE). */
  perCreditFee: number;
  /** O After Waiver (a+b+c) = F+P+H. Stored; recomputed as a cross-check. */
  afterWaiver: number;
  /** P Tuition Fee (after result waiver) = N × B. Stored; recomputed. */
  tuitionAfterWaiver: number;
  /** Q Tuition Fee (2) (after fair waiver) = P − flat fair waiver.
   *  Stored; recomputed. */
  tuitionAfterFairWaiver: number;
  /** R Monthly Fee (stored, pre-quota) = (Q+F)/E. Recomputed as a cross-check. */
  monthlyFee: number;
  /** S Semester wise fee (stored, pre-quota) = (Q+F)/D. Recomputed
   *  as a cross-check (corrected parenthesisation — see header). */
  semesterWiseFee: number;
  /** T Total Cost = H+F+Q. Stored; recomputed as a cross-check. */
  totalCost: number;
  /** U Background. */
  background: string;
  /** V Batch. */
  batch: string;
  /** Z Paid During Admission (= H, or H+1000 for Our Institute). */
  paidAtAdmission: number;
  /** AA Offer Category. */
  offer: string;
  /** AB Sister Concern. */
  sister: string;
  /** AC Semester Type. */
  semesterType: string;
  /** AD Campus (full address). */
  campus: string;
  /** AE Regular Credit Fee (per-credit fee before scholarship). */
  regularCreditFee: number;
  /** AF Semester, e.g. "Spring-2027". */
  semester: string;
}

/** Table name for the rate rows (distinct from `fee_rates`, whose two
 *  competing definitions are unresolved — see the migration file). */
export const FEE_RATE_ROWS_TABLE = "fee_rate_rows";

/** Database (snake_case) column names of fee_rate_rows, in seed order. */
export const FEE_RATE_ROW_COLUMNS = [
  "program",
  "credits",
  "semesters",
  "months",
  "semester_fee",
  "tuition_fee",
  "admission_fee",
  "regular_fees",
  "band_text",
  "band_low",
  "band_high",
  "waiver_pct",
  "per_credit_fee",
  "after_waiver",
  "tuition_after_waiver",
  "tuition_after_fair_waiver",
  "monthly_fee",
  "semester_wise_fee",
  "total_cost",
  "background",
  "batch",
  "paid_at_admission",
  "offer",
  "sister",
  "semester_type",
  "campus",
  "regular_credit_fee",
  "semester",
] as const;

function num(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

function str(v: unknown): string {
  return v === null || v === undefined ? "" : String(v);
}

/** Map one fee_rate_rows database row (snake_case) to a FeeRateRow.
 *  The UI worker reads the table and converts with this — no Supabase
 *  client is imported here, so the engine stays dependency-free. */
export function dbRowToFeeRateRow(row: Record<string, unknown>): FeeRateRow {
  return {
    program: str(row.program),
    credits: num(row.credits),
    semesters: num(row.semesters),
    months: num(row.months),
    semesterFee: num(row.semester_fee),
    tuitionFee: num(row.tuition_fee),
    admissionFee: num(row.admission_fee),
    regularFees: num(row.regular_fees),
    bandText: str(row.band_text),
    bandLow: num(row.band_low),
    bandHigh: num(row.band_high),
    waiverPct: num(row.waiver_pct),
    perCreditFee: num(row.per_credit_fee),
    afterWaiver: num(row.after_waiver),
    tuitionAfterWaiver: num(row.tuition_after_waiver),
    tuitionAfterFairWaiver: num(row.tuition_after_fair_waiver),
    monthlyFee: num(row.monthly_fee),
    semesterWiseFee: num(row.semester_wise_fee),
    totalCost: num(row.total_cost),
    background: str(row.background),
    batch: str(row.batch),
    paidAtAdmission: num(row.paid_at_admission),
    offer: str(row.offer),
    sister: str(row.sister),
    semesterType: str(row.semester_type),
    campus: str(row.campus),
    regularCreditFee: num(row.regular_credit_fee),
    semester: str(row.semester),
  };
}

/* ------------------------------------------------------------------ */
/* Programme normalisation — LLMP-2 vs LLM-2 (dive §8).                */
/* The Programs tab says LLM-2; the fee tabs (Final Data'25, Dataset,  */
/* Draft) and the Results campus table say LLMP-2. A lookup by either  */
/* spelling must match a row stored under the other, so both are       */
/* normalised to the CRM's canonical LLM-2 before comparing. BOSS      */
/* still has to confirm which code is canonical (dive Q6).             */
/* ------------------------------------------------------------------ */

export function normaliseFeeProgram(value: string): string {
  const short = programShortCode(value);
  const upper = short.toUpperCase();
  if (upper === "LLM-2" || upper === "LLMP-2") return "LLM-2";
  return short;
}

function sameText(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/* ------------------------------------------------------------------ */
/* The match — dive §3: the same 8 conditions Results row 5 and       */
/* Master Dash's FILTERs use against Final Data'25. On no match the    */
/* UI shows "Not Match" (like Master Dash).                            */
/* ------------------------------------------------------------------ */

export function matchRateRows(rows: FeeRateRow[], inputs: GeneratorInputs): FeeRateRow[] {
  const program = normaliseFeeProgram(inputs.program);
  return rows.filter((r) => {
    if (normaliseFeeProgram(r.program) !== program) return false;
    if (!(inputs.resultSum >= r.bandLow && inputs.resultSum <= r.bandHigh)) return false;
    if (!sameText(r.background, inputs.background)) return false;
    if (!sameText(r.batch, inputs.batch)) return false;
    if (!sameText(r.sister, inputs.institute)) return false;
    if (!sameText(r.offer, inputs.offer)) return false;
    if (!sameText(r.semester, inputs.semester)) return false;
    return true;
  });
}

export function matchRateRow(rows: FeeRateRow[], inputs: GeneratorInputs): FeeRateRow | null {
  const matches = matchRateRows(rows, inputs);
  // The sheet's FILTER expects exactly one row. If the data ever
  // yields more, the first is returned and the caller can detect the
  // ambiguity with matchRateRows().length.
  return matches[0] ?? null;
}

/* ------------------------------------------------------------------ */
/* Quota table — Results rows 48–60 (cols D–F), dive §5.               */
/* Formula for a percentage quota: Total = totalCost − (post-waiver    */
/* tuition × quota%), where post-waiver tuition is R5 — the tuition    */
/* AFTER the flat fair waiver (tuitionAfterFairWaiver). The deduction   */
/* is rounded to the nearest taka (verified against the demo: 10% →    */
/* 206962, 5% → 214099, 3% → 216954, stored-53% → 145586). The        */
/* W/X/Y quota AMOUNTS on a rate row are different: ROUNDDOWN(P × %)   */
/* on the PRE-flat-waiver tuition P (except NAME rows, which use Q).    */
/*                                                                     */
/* Board of Trustees is 10% here — the sheet's figure (Results row    */
/* 60 + Master Dash demo). The Counseling Panel uses 5% from a         */
/* DataBrandix screenshot only. CONFLICT — needs BOSS (dive Q1).       */
/* ------------------------------------------------------------------ */

export type QuotaKind = "percent" | "freedomFighter" | "dubbleGolden" | "none";

export interface QuotaOption {
  /** The Master Dash E17 label, verbatim from Results col D. */
  value: string;
  /** Stored waiver % from Results col E — as STORED in the sheet,
   *  even where it disagrees with the label (see the two flagged
   *  entries below). */
  pct: number;
  kind: QuotaKind;
  /** The rename suffix from Results col G, e.g. " and 10% Sibling
   *  Quota" — used in the Master Dash J5 headline. */
  rename: string;
  /** Note for the UI / warnings; empty unless the row is anomalous. */
  note: string;
}

export const QUOTA_OPTIONS: QuotaOption[] = [
  { value: "Sibling Quota", pct: 10, kind: "percent", rename: " and 10% Sibling Quota", note: "" },
  { value: "Female Quota", pct: 10, kind: "percent", rename: " and 10% Female Quota", note: "" },
  { value: "Disability Quota", pct: 10, kind: "percent", rename: " and 10% Disability Quota", note: "" },
  { value: "Tribal Quota", pct: 10, kind: "percent", rename: " and 10% Tribal Quota", note: "" },
  { value: "Instructor Quota", pct: 10, kind: "percent", rename: " and 10% Instructor Quota", note: "" },
  { value: "5% Group Waiver", pct: 5, kind: "percent", rename: " and 5% Group Waiver", note: "" },
  { value: "3% Group Waiver", pct: 3, kind: "percent", rename: " and 3% Group Waiver", note: "" },
  {
    value: "10% Board of Trustees Waiver (Special)",
    pct: 10,
    kind: "percent",
    rename: " and 10% Board of Trustees Waiver (Special)",
    note:
      "CONFLICT: the sheet uses 10% here; the Counseling Panel uses 5% (DataBrandix screenshot only). BOSS to decide.",
  },
  {
    value: "Freedom Fighter Quota",
    pct: 100,
    kind: "freedomFighter",
    rename: " and Freedom Fighter Quota",
    note: "Total = semester fee + admission fee + one semester's share of post-fair-waiver tuition (Results F51).",
  },
  {
    value: "Dubble Golden Waiver",
    pct: 100,
    kind: "dubbleGolden",
    rename: " and Dubble Golden Waiver",
    note: "Spelling \"Dubble\" is verbatim from the sheet. Total = semester fee + admission fee (Results F57). SSC and HSC/Diploma Golden A+, without LLB and Postgraduate.",
  },
  {
    value: "15% Payment Waiver",
    pct: 53,
    kind: "percent",
    rename: " and 53% 15% Payment Waiver",
    note:
      "LABEL/VALUE MISMATCH (flagged, not corrected): the label says 15% but the sheet stores 53% (the live result-waiver %). The stored 53% is used. BOSS to confirm what this row should be (dive Q11).",
  },
  {
    value: "80% Admission Fee Waiver",
    pct: 0,
    kind: "percent",
    rename: " and 0% 80% Admission Fee Waiver",
    note:
      "LABEL/VALUE MISMATCH (flagged, not corrected): the label says 80% but the sheet stores 0% — the total-cost formula ignores it. The stored 0% is used. BOSS to confirm what this row should be (dive Q11).",
  },
  { value: ".", pct: 0, kind: "none", rename: "", note: "" },
];

/** Short / alternate spellings seen in the sheet's other quota table
 *  (Results F8:H12) and in ordinary typing, mapped to the D48 option. */
const QUOTA_ALIASES: Record<string, string> = {
  "10% quota": "Sibling Quota",
  "100% quota": "Dubble Golden Waiver",
  "sibling": "Sibling Quota",
  "female": "Female Quota",
  "female quota": "Female Quota",
  "disability": "Disability Quota",
  "tribal": "Tribal Quota",
  "instructor": "Instructor Quota",
  "group waiver 5%": "5% Group Waiver",
  "group waiver 3%": "3% Group Waiver",
  "5% group": "5% Group Waiver",
  "3% group": "3% Group Waiver",
  "board of trustees waiver (special)": "10% Board of Trustees Waiver (Special)",
  "board of trustees": "10% Board of Trustees Waiver (Special)",
  "board waiver": "10% Board of Trustees Waiver (Special)",
  "freedom fighter": "Freedom Fighter Quota",
  "dubble golden": "Dubble Golden Waiver",
  "double golden": "Dubble Golden Waiver",
  "15% payment waiver": "15% Payment Waiver",
  "80% admission fee waiver": "80% Admission Fee Waiver",
  "none": ".",
  "": ".",
};

export function findQuotaOption(quotaValue: string): QuotaOption | null {
  const raw = (quotaValue ?? "").trim();
  const byValue = QUOTA_OPTIONS.find((q) => sameText(q.value, raw));
  if (byValue) return byValue;
  const alias = QUOTA_ALIASES[raw.toLowerCase()];
  if (alias) return QUOTA_OPTIONS.find((q) => q.value === alias) ?? null;
  return null;
}

/** Quota total cost (Master Dash K17 / Results D48:F60 col F).
 *  General rule: Total = totalCost − ROUND(postWaiverTuition × pct%).
 *  100% exceptions: Freedom Fighter = semesterFee + admissionFee +
 *  postWaiverTuition/semesters; Dubble Golden = semesterFee +
 *  admissionFee. An unknown quota label falls back to the no-quota
 *  total (the caller should warn — computeQuote does). */
/** The five figures a quota total needs (from the quote, before the
 *  quota is applied). */
export interface QuotaBase {
  totalCost: number;
  /** Post-fair-waiver tuition (Q) — the quota % applies to this. */
  tuitionAfterFairWaiver: number;
  semesterFee: number;
  admissionFee: number;
  semesters: number;
}

export function quotaTotalCost(quote: QuotaBase, quotaValue: string): number {
  const option = findQuotaOption(quotaValue);
  if (!option) return quote.totalCost;
  if (option.kind === "freedomFighter") {
    return Math.round(
      quote.semesterFee + quote.admissionFee + quote.tuitionAfterFairWaiver / quote.semesters
    );
  }
  if (option.kind === "dubbleGolden") {
    return quote.semesterFee + quote.admissionFee;
  }
  if (option.pct === 0) return quote.totalCost;
  return quote.totalCost - Math.round((quote.tuitionAfterFairWaiver * option.pct) / 100);
}

/* ------------------------------------------------------------------ */
/* The quote.                                                          */
/* ------------------------------------------------------------------ */

export interface PaymentChartRow {
  semester: number;
  label: string;
  /** Credits spread evenly: total credits ÷ total semesters (§7). */
  credits: number;
  semesterFee: number;
  tuitionFee: number;
  /** Admission fee — semester 1 only. */
  admissionFee: number;
  /** Per-semester quota deduction (D48 table — never #N/A). */
  quota: number;
  /** Fair-waiver share — semester 2 onward only (§7). */
  waiver: number;
  semesterWiseCost: number;
}

export interface CreditTransferQuote {
  transferredCredits: number;
  semesters: number;
  months: number;
  credits: number;
  semesterFee: number;
  /** Flat ৳20,000 (tab 9 G27, typed literal). */
  transferFee: number;
  perCreditFee: number;
  /** Tuition on the REMAINING credits only — see the header note
   *  on the sheet's G35 double-subtraction. */
  tuitionFee: number;
  monthlyFee: number;
  semesterWiseFee: number;
  yearlyFee: number;
  /** Tuition + transfer fee + admission + reduced semester fee. */
  totalCost: number;
}

export interface Quote {
  row: FeeRateRow;
  /** I — recomputed: admission + tuition + semester fee. */
  regularFees: number;
  semesterFee: number;
  /** G — pre-waiver tuition (b). */
  tuitionFee: number;
  admissionFee: number;
  bandText: string;
  waiverPct: number;
  perCreditFee: number;
  regularCreditFee: number;
  /** O — recomputed: semesterFee + P + admissionFee. */
  afterWaiver: number;
  /** P — recomputed: perCreditFee × credits. */
  tuitionAfterWaiver: number;
  /** Q — recomputed: P − fairWaiver. */
  tuitionAfterFairWaiver: number;
  /** AG5 = P − U, i.e. afterWaiver − totalCost: the flat fair waiver
   *  implied by the row (40000 / 30000 / 15000 / 10000 / 20000 / 5000). */
  fairWaiver: number;
  /** K7 — ROUNDUP((quotaTotal − paidAtAdmission) / months), using
   *  the row's own month count (44 for the demo — NOT Master Dash
   *  H15's hardcoded 48, which gives a different figure, 5182). */
  monthlyFee: number;
  /** K9 — ROUNDUP((quotaTotal − paidAtAdmission) / semesters). */
  semesterWiseFee: number;
  /** T — recomputed: admissionFee + semesterFee + Q. */
  totalCost: number;
  /** Z — Paid During Admission, from the row. */
  paidAtAdmission: number;
  /** W/X/Y — ROUNDDOWN on P (pre-flat-waiver tuition), except NAME
   *  rows, which use Q (dive §4). */
  female10: number;
  group3: number;
  group5: number;
  /** The resolved quota option (null when the label is unknown —
   *  then the no-quota total is used and a warning is raised). */
  quota: QuotaOption | null;
  /** K17 — total cost with the quota applied. */
  quotaTotal: number;
  /** K19 — quotaTotal − admissionFee. */
  totalWithoutAdmission: number;
  /** Master Dash J5 style headline. */
  headline: string;
  paymentChart: PaymentChartRow[];
  /** Sum of the payment chart's semester-wise costs — reconciles to
   *  quotaTotal (see the header note on the chart deviations). */
  paymentChartTotal: number;
  /** Null unless inputs.creditTransfer is true. */
  creditTransfer: CreditTransferQuote | null;
  /** R/S as recomputed from the row (pre-quota, plain (Q+F)/E and
   *  (Q+F)/D — the seeded Spring-2027 block stores the plain
   *  formulas for all 427 rows). */
  rowMonthlyFee: number;
  rowSemesterWiseFee: number;
  /** Every deviation / assumption / stored-vs-recomputed mismatch. */
  warnings: string[];
}

/** Flat fair-waiver amounts the sheet uses (dive §4, Q column):
 *  40000 = Policy-1 UG, 30000 = Policy-2 UG / 30k fair waiver,
 *  20000 / 5000 = 40% campaign, 15000 = LLB/graduate Policy-1,
 *  10000 = Policy-2 graduate. Used ONLY to validate the row's
 *  implied fair waiver — never to compute a quote. */
const KNOWN_FAIR_WAIVERS = [40000, 30000, 20000, 15000, 10000, 5000];

/** The flat fair waiver implied by the row: stored P − stored Q. */
export function impliedFairWaiver(row: FeeRateRow): number {
  return row.tuitionAfterWaiver - row.tuitionAfterFairWaiver;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;
/** Sheets ROUNDDOWN(x, 0) for non-negative amounts. */
const roundDown = (n: number): number => Math.floor(n);

function ordinal(n: number): string {
  if (n === 1) return "1st Semester";
  if (n === 2) return "2nd Semester";
  if (n === 3) return "3rd Semester";
  return `${n}th Semester`;
}

export function computeQuote(row: FeeRateRow, inputs: GeneratorInputs): Quote {
  const warnings: string[] = [];

  /* ---- §4 recomputation (from the row's typed inputs only) ---- */
  const pTuition = row.perCreditFee * row.credits; // P = N × B
  const regularFees = row.admissionFee + row.tuitionFee + row.semesterFee; // I = H+G+F
  const afterWaiver = row.semesterFee + pTuition + row.admissionFee; // O = F+P+H
  const fairWaiver = impliedFairWaiver(row); // P − Q (stored)
  const qTuition = pTuition - fairWaiver; // Q = P − fair waiver
  const totalCost = row.admissionFee + row.semesterFee + qTuition; // T = H+F+Q

  // R/S, pre-quota, plain formulas — what the seeded Spring-2027
  // block stores for all 427 rows (verified). The §4 sister variant
  // (Q+F−(Z−H))/E exists in older Final Data blocks; a stored value
  // matching that variant is accepted by the cross-check below.
  const rowMonthlyFee = (qTuition + row.semesterFee) / row.months;
  const rowSemesterWiseFee = (qTuition + row.semesterFee) / row.semesters;
  const sisterMonthlyFee =
    (qTuition + row.semesterFee - (row.paidAtAdmission - row.admissionFee)) / row.months;
  const sisterSemesterWiseFee =
    (qTuition + row.semesterFee - (row.paidAtAdmission - row.admissionFee)) / row.semesters;

  /* ---- Stored-vs-recomputed cross-check (tolerance ৳1) ---- */
  const check = (label: string, stored: number, recomputed: number, alt?: number) => {
    const ok =
      Math.abs(stored - recomputed) <= 1 ||
      (alt !== undefined && Math.abs(stored - alt) <= 1);
    if (!ok) {
      warnings.push(
        `Stored ${label} is ৳${stored.toLocaleString("en-US")} but recomputed is ৳${round2(
          recomputed
        ).toLocaleString("en-US")} — the stored value was kept for display only; the quote uses the recomputed value.`
      );
    }
  };
  check("Regular Fees (I)", row.regularFees, regularFees);
  check("Tuition Fee after result waiver (P = N×B)", row.tuitionAfterWaiver, pTuition);
  check("After Waiver (O)", row.afterWaiver, afterWaiver);
  check("Tuition Fee after fair waiver (Q)", row.tuitionAfterFairWaiver, qTuition);
  check("Total Cost (T)", row.totalCost, totalCost);
  check("Monthly Fee (R)", row.monthlyFee, rowMonthlyFee, sisterMonthlyFee);
  check("Semester wise fee (S)", row.semesterWiseFee, rowSemesterWiseFee, sisterSemesterWiseFee);

  // Per-credit fee vs Regular Credit Fee × (1 − waiver%): differs by
  // >৳1 on 24/427 seeded rows (rounding / typed N — dive §9).
  const expectedPerCredit = row.regularCreditFee * (1 - row.waiverPct / 100);
  if (Math.abs(row.perCreditFee - expectedPerCredit) > 1) {
    warnings.push(
      `Per Credit Fee ৳${row.perCreditFee} differs from Regular Credit Fee × (1 − ${row.waiverPct}%) = ৳${round2(
        expectedPerCredit
      )} by more than ৳1 — the row's typed per-credit fee is used (dive §9: 24/427 rows differ this way).`
    );
  }

  // Implied fair waiver should be one of the known flats (dive §4).
  // Two CE rows imply 39,999.5 / 29,999.5 (rounding) — within ৳1.
  if (!KNOWN_FAIR_WAIVERS.some((w) => Math.abs(fairWaiver - w) <= 1)) {
    warnings.push(
      `Implied fair waiver is ৳${fairWaiver.toLocaleString("en-US")}, which is not one of the known flat waivers (40000 / 30000 / 20000 / 15000 / 10000 / 5000) — check the rate row.`
    );
  }

  // Band sanity + LLMP-2 normalisation.
  if (row.bandLow > row.bandHigh) {
    warnings.push(`Result band "${row.bandText}" parses to low ${row.bandLow} > high ${row.bandHigh}.`);
  }
  if (
    programShortCode(inputs.program).toUpperCase() === "LLMP-2" ||
    programShortCode(row.program).toUpperCase() === "LLMP-2"
  ) {
    warnings.push(
      "Programme matched as LLM-2 / LLMP-2 — the Programs tab says LLM-2, the fee tabs say LLMP-2. BOSS has not confirmed which code is canonical."
    );
  }

  /* ---- Quota amounts W/X/Y (ROUNDDOWN on P; NAME rows use Q) ---- */
  const quotaBase = normaliseFeeProgram(row.program) === "NAME" ? qTuition : pTuition;
  const female10 = roundDown(quotaBase * 0.1);
  const group3 = roundDown(quotaBase * 0.03);
  const group5 = roundDown(quotaBase * 0.05);

  /* ---- Quota total (K17) ---- */
  const quota = findQuotaOption(inputs.quota);
  if (!quota) {
    warnings.push(
      `Quota "${inputs.quota}" is not in the Results D48:F60 quota table — the no-quota total is used.`
    );
  } else if (quota.note) {
    warnings.push(`Quota "${quota.value}": ${quota.note}`);
  }
  const baseForQuota: QuotaBase = {
    totalCost,
    tuitionAfterFairWaiver: qTuition,
    semesterFee: row.semesterFee,
    admissionFee: row.admissionFee,
    semesters: row.semesters,
  };
  const quotaTotal = quotaTotalCost(baseForQuota, inputs.quota);
  const totalWithoutAdmission = quotaTotal - row.admissionFee;

  /* ---- Monthly / semester-wise on the quota total (K7 / K9) ---- */
  const monthlyFee = Math.ceil((quotaTotal - row.paidAtAdmission) / row.months);
  const semesterWiseFee = Math.ceil((quotaTotal - row.paidAtAdmission) / row.semesters);

  /* ---- Headline (Master Dash J5) ---- */
  const scholarshipLabel = `After Scholarship On Result ( ${row.waiverPct}%)`;
  let headline: string;
  if (quota && (quota.kind === "freedomFighter" || quota.kind === "dubbleGolden")) {
    headline = `${scholarshipLabel} & ${quota.value}`;
  } else if (quota && quota.kind !== "none") {
    headline = `${scholarshipLabel} & Admission Fair Waiver (${fairWaiver})${quota.rename}`;
  } else {
    headline = `${scholarshipLabel} & Admission Fair Waiver (${fairWaiver})`;
  }

  /* ---- Payment chart (§7) ---- */
  if (row.semesters > 12) {
    warnings.push(
      `This programme has ${row.semesters} semesters; the sheet's payment-chart template shows at most 12 rows.`
    );
  }
  const isHundredPct = !!quota && (quota.kind === "freedomFighter" || quota.kind === "dubbleGolden");
  const creditsPerSemester = row.credits / row.semesters;
  const semesterFeePerSemester = row.semesterFee / row.semesters;
  // Quota deduction per semester — D48 table, single division (the
  // sheet divides by the semester count twice; not reproduced).
  const quotaPerSemester = isHundredPct ? 0 : (totalCost - quotaTotal) / row.semesters;
  // Fair waiver per semester, semesters 2..n only (§7). Spread over
  // n−1 semesters so the chart reconciles to quotaTotal exactly;
  // the sheet spreads it over n semesters from semester 2, which
  // under-applies it by one share (see the header note).
  const waiverPerSemester =
    row.semesters > 1 ? fairWaiver / (row.semesters - 1) : fairWaiver;
  if (!isHundredPct && row.semesters > 1) {
    warnings.push(
      `Payment chart: the fair waiver is spread over semesters 2–${row.semesters} (৳${round2(waiverPerSemester).toLocaleString("en-US")} each) so the chart reconciles to the quota total; the sheet spreads it over ${row.semesters} semesters from semester 2, which under-applies it by one share. The per-semester quota is (total cost − quota total) ÷ semesters — the sheet divides by the semester count twice, which is not reproduced.`
    );
  }
  const paymentChart: PaymentChartRow[] = [];
  for (let s = 1; s <= row.semesters; s++) {
    // 100% quotas: tuition is charged only in semester 1, at the
    // merit rate (the sheet's row-25 form has no 100% guard while
    // rows 26+ blank the tuition) — the semester-1 tuition is set so
    // the chart sums to the quota total: Freedom Fighter pays one
    // semester's share of post-fair-waiver tuition, Dubble Golden
    // pays none. Waiver and quota columns are 0 for 100% quotas.
    const tuitionFee = isHundredPct
      ? s === 1
        ? quotaTotal - row.semesterFee - row.admissionFee
        : 0
      : creditsPerSemester * row.perCreditFee;
    const admissionFee = s === 1 ? row.admissionFee : 0;
    const quotaDeduction = quotaPerSemester;
    const waiver = isHundredPct ? 0 : s === 1 ? 0 : waiverPerSemester;
    const semesterWiseCost =
      semesterFeePerSemester + tuitionFee + admissionFee - quotaDeduction - waiver;
    paymentChart.push({
      semester: s,
      label: ordinal(s),
      credits: round2(creditsPerSemester),
      semesterFee: round2(semesterFeePerSemester),
      tuitionFee: round2(tuitionFee),
      admissionFee,
      quota: round2(quotaDeduction),
      waiver: round2(waiver),
      semesterWiseCost: round2(semesterWiseCost),
    });
  }
  const paymentChartTotal = round2(
    paymentChart.reduce((sum, r) => sum + r.semesterWiseCost, 0)
  );
  if (Math.abs(paymentChartTotal - quotaTotal) > row.semesters) {
    warnings.push(
      `Payment chart total ৳${paymentChartTotal.toLocaleString("en-US")} does not reconcile to the quota total ৳${quotaTotal.toLocaleString("en-US")} — check the rate row.`
    );
  }

  /* ---- Credit transfer (§6) ---- */
  let creditTransfer: CreditTransferQuote | null = null;
  if (inputs.creditTransfer) {
    const transferred = Math.max(0, Math.floor(inputs.approxCredits));
    if (transferred === 0) {
      warnings.push("Credit Transfer is Yes but Approx Credit is 0 — no credits were transferred.");
    }
    const waivedSemesters = Math.ceil(transferred / 12); // 12 credits ≈ 1 semester
    const adjustedSemesters = Math.max(0, row.semesters - waivedSemesters);
    const adjustedMonths = Math.max(
      0,
      round2(row.months - waivedSemesters * (row.months / row.semesters))
    );
    const adjustedCredits = Math.max(0, row.credits - transferred);
    const adjustedSemesterFee = Math.max(
      0,
      round2(row.semesterFee - waivedSemesters * (row.semesterFee / row.semesters))
    );
    // DEVIATION (flagged, BOSS has NOT confirmed — dive Q3): the
    // sheet's tab 9 G35 charges tuition on (remaining − transferred
    // again) = 64 credits in the demo. This engine charges tuition
    // on the REMAINING credits only (104 × 1269 = 131,976).
    const transferTuition = round2(adjustedCredits * row.perCreditFee);
    const transferMonthly =
      adjustedMonths > 0 ? round2((transferTuition + adjustedSemesterFee) / adjustedMonths) : 0;
    creditTransfer = {
      transferredCredits: transferred,
      semesters: adjustedSemesters,
      months: adjustedMonths,
      credits: adjustedCredits,
      semesterFee: adjustedSemesterFee,
      transferFee: 20000,
      perCreditFee: row.perCreditFee,
      tuitionFee: transferTuition,
      monthlyFee: transferMonthly,
      semesterWiseFee: round2(transferMonthly * adjustedSemesters),
      yearlyFee: round2(transferMonthly * 12),
      totalCost: round2(
        transferTuition + 20000 + row.admissionFee + adjustedSemesterFee
      ),
    };
    warnings.push(
      "Credit transfer: tuition is charged on the REMAINING credits only " +
        `(${adjustedCredits} × ৳${row.perCreditFee} = ৳${transferTuition.toLocaleString("en-US")}). ` +
        "The sheet's tab 9 G35 subtracts the transferred credits a second time (demo: 64 credits instead of 104) — that double-subtraction is NOT reproduced. BOSS has not confirmed which is intended (dive Q3)."
    );
  } else if (inputs.approxCredits > 0) {
    warnings.push(
      "Approx Credit is set but Credit Transfer is No — no transfer adjustment was applied. (The sheet's transfer template ignores the Yes/No flag and computes from Approx Credit alone.)"
    );
  }

  return {
    row,
    regularFees,
    semesterFee: row.semesterFee,
    tuitionFee: row.tuitionFee,
    admissionFee: row.admissionFee,
    bandText: row.bandText,
    waiverPct: row.waiverPct,
    perCreditFee: row.perCreditFee,
    regularCreditFee: row.regularCreditFee,
    afterWaiver,
    tuitionAfterWaiver: pTuition,
    tuitionAfterFairWaiver: qTuition,
    fairWaiver,
    monthlyFee,
    semesterWiseFee,
    totalCost,
    paidAtAdmission: row.paidAtAdmission,
    female10,
    group3,
    group5,
    quota,
    quotaTotal,
    totalWithoutAdmission,
    headline,
    paymentChart,
    paymentChartTotal,
    creditTransfer,
    rowMonthlyFee: round2(rowMonthlyFee),
    rowSemesterWiseFee: round2(rowSemesterWiseFee),
    warnings,
  };
}
