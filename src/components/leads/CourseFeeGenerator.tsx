"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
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
/* Course Fee Generator — the CRM front end for the Master Dash quote.  */
/*                                                                     */
/* Inputs mirror Master Dash exactly (dive record §2): Program, Sum    */
/* of Result, Background, Batch, Institute Status, Offer Category,     */
/* Quota, Semester, Credit Transfer + Approx Credit. Rates come ONLY   */
/* from public.fee_rate_rows (passed in as props); a missing table     */
/* shows an honest empty state and never invented rates. On Generate   */
/* the page runs the single engine in src/lib/course-fees.ts           */
/* (matchRateRow + computeQuote); on no match it shows "Not Match"     */
/* exactly like Master Dash. Outputs mirror the Print Veiw template    */
/* (dive §5) plus the credit-transfer template (dive §6) and the       */
/* Course Payment Chart (dive §7 — semester numbers only, no due       */
/* dates: the sheet has none and none are invented).                   */
/*                                                                     */
/* Save: only when opened from a lead (leadId prop). The quote is      */
/* saved via saveCourseFeeQuote, which RECOMPUTES server-side from     */
/* fee_rate_rows — the client's amounts are never trusted. Standalone  */
/* use without a lead does not save a quote.                           */
/* ------------------------------------------------------------------ */

const inputCls =
  "w-full rounded-lg border border-slate-300 px-3 py-2 bg-white text-sm disabled:bg-slate-50 disabled:text-slate-500";
const labelCls = "block text-xs font-semibold text-slate-500 mb-1";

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

export function CourseFeeGenerator({
  rows,
  rowsMissing,
  leadId,
  leadName,
  prefill,
  writable,
}: {
  rows: FeeRateRow[];
  rowsMissing: boolean;
  leadId: string | null;
  leadName: string | null;
  prefill: CourseFeePrefill;
  writable: boolean;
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
  const [approxCredits, setApproxCredits] = useState(prefill.approxCredits);
  const [generated, setGenerated] = useState(false);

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
    () => (generated && inputs ? matchRateRow(rows, inputs) : null),
    [generated, inputs, rows]
  );
  const quote = useMemo(
    () => (generated && inputs && matchedRow ? computeQuote(matchedRow, inputs) : null),
    [generated, inputs, matchedRow]
  );

  const inputsJson = useMemo(() => (inputs ? JSON.stringify(inputs) : ""), [inputs]);

  const [saveState, saveAction, savePending] = useActionState<CourseFeeActionResult, FormData>(
    saveCourseFeeQuote,
    { ok: false }
  );
  useEffect(() => {
    if (saveState.ok) router.refresh();
  }, [saveState.ok, router]);

  const canGenerate = Boolean(inputs) && !rowsMissing;
  const chartRows: PaymentChartRow[] = quote ? quote.paymentChart : [];
  const transfer: CreditTransferQuote | null = quote ? quote.creditTransfer : null;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold leading-tight text-slate-900">Course Fee Generator</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Generate a course-fee quote from the fee rate rows — the same inputs as the Master Dash
          sheet (Program, Sum of Result, Background, Batch, Institute Status, Offer Category,
          Quota, Semester, Credit Transfer).
        </p>
        {leadId && leadName && (
          <p className="text-sm text-slate-600 mt-1">
            For lead:{" "}
            <Link href={`/leads/${leadId}`} className="font-semibold text-blue-600 hover:underline">
              {leadName}
            </Link>{" "}
            — inputs are prefilled from the lead where the lead stores them; check them before
            generating.
          </p>
        )}
      </div>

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

      {/* ---- Inputs ---- */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm px-4 py-4">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
          <div>
            <label className={labelCls} htmlFor="cfg-program">Program</label>
            <select
              id="cfg-program"
              className={inputCls}
              value={program}
              onChange={(e) => { setProgram(e.target.value); setGenerated(false); }}
            >
              <option value="">Select program</option>
              {PROGRAMS.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.code} — {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="cfg-result">Sum of Result</label>
            <input
              id="cfg-result"
              className={inputCls}
              inputMode="decimal"
              placeholder="e.g. 8"
              value={resultSum}
              onChange={(e) => { setResultSum(e.target.value); setGenerated(false); }}
            />
            <p className="text-[11px] text-slate-500 mt-1">SSC + HSC combined (or SSC + Diploma).</p>
          </div>
          <div>
            <label className={labelCls} htmlFor="cfg-background">Background</label>
            <select
              id="cfg-background"
              className={inputCls}
              value={background}
              onChange={(e) => { setBackground(e.target.value); setGenerated(false); }}
            >
              <option value="">Select</option>
              {BACKGROUNDS.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="cfg-batch">Batch</label>
            <select
              id="cfg-batch"
              className={inputCls}
              value={batch}
              onChange={(e) => { setBatch(e.target.value); setGenerated(false); }}
            >
              <option value="">Select</option>
              {BATCHES.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="cfg-institute">Institute Status</label>
            <select
              id="cfg-institute"
              className={inputCls}
              value={institute}
              onChange={(e) => { setInstitute(e.target.value); setGenerated(false); }}
            >
              <option value="">Select</option>
              {INSTITUTES.map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="cfg-offer">Offer Category</label>
            <select
              id="cfg-offer"
              className={inputCls}
              value={offer}
              onChange={(e) => { setOffer(e.target.value); setGenerated(false); }}
            >
              <option value="">Select</option>
              {OFFERS.map((o) => (
                <option key={o} value={o}>{o}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="cfg-quota">Quota</label>
            <select
              id="cfg-quota"
              className={inputCls}
              value={quota}
              onChange={(e) => { setQuota(e.target.value); setGenerated(false); }}
            >
              {quotaChoices.map((q) => (
                <option key={q.value} value={q.value}>{q.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="cfg-semester">Semester</label>
            <select
              id="cfg-semester"
              className={inputCls}
              value={semester}
              onChange={(e) => { setSemester(e.target.value); setGenerated(false); }}
            >
              <option value="">Select</option>
              {SEMESTERS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Credit Transfer</label>
            <div className="flex items-center gap-3 pt-2">
              <label className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={creditTransfer}
                  onChange={(e) => { setCreditTransfer(e.target.checked); setGenerated(false); }}
                  className="accent-blue-600"
                />
                Yes
              </label>
              <input
                className={inputCls}
                inputMode="decimal"
                placeholder="Approx Credit"
                aria-label="Approx Credit"
                value={approxCredits}
                disabled={!creditTransfer}
                onChange={(e) => { setApproxCredits(e.target.value); setGenerated(false); }}
              />
            </div>
            <p className="text-[11px] text-slate-500 mt-1">Transferred-credit count, typed by hand.</p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="inline-flex items-center justify-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg px-5 py-2 text-sm disabled:opacity-60"
            disabled={!canGenerate}
            title={
              rowsMissing
                ? "Fee rate rows are not set up yet."
                : !inputs
                  ? "Fill in Program, Sum of Result, Background, Batch, Institute Status, Offer Category and Semester first."
                  : "Generate the quote."
            }
            onClick={() => setGenerated(true)}
          >
            Generate
          </button>
          {!rowsMissing && !inputs && (
            <p className="text-sm text-slate-500">
              Fill in the inputs above, then press Generate.
            </p>
          )}
        </div>
      </div>

      {/* ---- No match ---- */}
      {generated && inputs && !matchedRow && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm px-4 py-4">
          <p className="text-lg font-bold text-slate-900">Not Match</p>
          <p className="text-sm text-slate-600 mt-1">
            No fee rate row matches {inputs.program} · Sum of Result {inputs.resultSum} ·{" "}
            {inputs.background} · {inputs.batch} · {inputs.institute} · {inputs.offer} ·{" "}
            {inputs.semester}. Check the inputs, or add the missing rate row in Fee Settings.
          </p>
        </div>
      )}

      {/* ---- Quote ---- */}
      {generated && quote && (
        <div className="space-y-4">
          {/* Headline */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm px-4 py-4">
            <p className="text-base font-bold text-slate-900">{quote.headline}</p>
            <p className="text-sm text-slate-500 mt-1">
              {quote.bandText ? `Result band ${quote.bandText} · ` : ""}
              {typeof quote.waiverPct === "number" ? `Tuition waiver ${quote.waiverPct}% · ` : ""}
              {programShortCode(program)} · {batch} · {semester}
            </p>
          </div>

          {/* Fee summary — Print Veiw template */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm px-4 py-4">
            <h2 className="font-bold text-slate-900">Fee Summary</h2>
            <dl className="text-sm divide-y divide-slate-100 mt-1">
              <SummaryRow label="Regular Cost (a+b+c)" value={fmtNum(quote.regularFees)} bold />
              <SummaryRow label="Total Semester Fee (a)" value={fmtNum(quote.semesterFee)} />
              <SummaryRow label="Total Tuition Fee (b)" value={fmtNum(quote.tuitionFee)} />
              <SummaryRow label="Admission Fee (c)" value={fmtNum(quote.admissionFee)} />
              <SummaryRow label="Payment During Admission" value={fmtNum(quote.paidAtAdmission)} bold />
              <SummaryRow label="Regular Credit Fee" value={fmtNum(quote.regularCreditFee)} />
              <SummaryRow label="Cost Package" value={fmtNum(quote.totalCost)} bold />
            </dl>
          </div>

          {/* Per-credit / periodic / tuition */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm px-4 py-4">
              <h2 className="font-bold text-slate-900">Per Credit &amp; Periodic Fees</h2>
              <dl className="text-sm divide-y divide-slate-100 mt-1">
                <SummaryRow label="Per Credit Fee (after scholarship)" value={fmtNum(quote.perCreditFee)} />
                <SummaryRow label="Monthly Fee" value={fmtNum(quote.monthlyFee)} />
                <SummaryRow label="Semester wise Fee" value={fmtNum(quote.semesterWiseFee)} />
                <SummaryRow
                  label="Yearly Fee (monthly × 12)"
                  value={typeof quote.monthlyFee === "number" ? fmtNum(quote.monthlyFee * 12) : "—"}
                />
                <SummaryRow label="Monthly Fee (before quota)" value={fmtNum(quote.rowMonthlyFee)} />
                <SummaryRow label="Semester wise Fee (before quota)" value={fmtNum(quote.rowSemesterWiseFee)} />
              </dl>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm px-4 py-4">
              <h2 className="font-bold text-slate-900">Tuition Fee</h2>
              <dl className="text-sm divide-y divide-slate-100 mt-1">
                <SummaryRow label="Tuition Fee" value={fmtNum(quote.tuitionFee)} />
                <SummaryRow label="Tuition Fee (after result waiver)" value={fmtNum(quote.tuitionAfterWaiver)} />
                <SummaryRow label="Tuition Fee (after fair waiver)" value={fmtNum(quote.tuitionAfterFairWaiver)} />
                <SummaryRow label="Fair Waiver" value={fmtNum(quote.fairWaiver)} />
                <SummaryRow label="After Waiver total (a+b+c)" value={fmtNum(quote.afterWaiver)} bold />
              </dl>
            </div>
          </div>

          {/* Total cost + quota */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm px-4 py-4">
            <h2 className="font-bold text-slate-900">Total Cost</h2>
            <dl className="text-sm divide-y divide-slate-100 mt-1">
              <SummaryRow label="Total Cost (without quota)" value={fmtNum(quote.totalCost)} />
              <SummaryRow label="Total Cost (with quota)" value={fmtNum(quote.quotaTotal)} bold />
              <SummaryRow label="Total Cost (without admission)" value={fmtNum(quote.totalWithoutAdmission)} />
              <SummaryRow label="Female Quota 10% amount" value={fmtNum(quote.female10)} />
              <SummaryRow label="Group Waiver 3% amount" value={fmtNum(quote.group3)} />
              <SummaryRow label="Group Waiver 5% amount" value={fmtNum(quote.group5)} />
            </dl>
            <p className="text-xs text-slate-500 mt-2">
              Quota amounts above are computed on the pre-fair-waiver tuition, as in the sheet.
              Applied quota: {quote.quota ? `${quote.quota.value} (${quote.quota.pct}%)` : "None"}.
            </p>
          </div>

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
                    ? "Generate a quote first to save it."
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
