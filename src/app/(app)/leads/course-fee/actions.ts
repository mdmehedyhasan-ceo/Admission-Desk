"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import {
  computeQuote,
  dbRowToFeeRateRow,
  matchRateRow,
  type GeneratorInputs,
} from "@/lib/course-fees";

/* ------------------------------------------------------------------ */
/* Course Fee Generator — save quote (lead only).                      */
/*                                                                     */
/* Reuses the existing public.lead_quotes table and the same pattern   */
/* as the Counseling Panel's saveQuote: amounts are RECOMPUTED         */
/* server-side from public.fee_rate_rows — the client's inputs are     */
/* validated and the client's amounts are never trusted.               */
/*                                                                     */
/* Mapping note: lead_quotes was built for the old Counseling Panel    */
/* preview (20261227-lead-quotes.sql), so it has no columns for the    */
/* generator's total cost, monthly / semester-wise fees, headline or   */
/* payment chart — those are NOT stored. What is stored is the mapped  */
/* subset below (program, batch, fee category, background, admission   */
/* fee, per-credit fee, paid at admission, fair waiver, the single     */
/* quota mapped onto the panel's waiver columns). A future migration   */
/* could add total-cost columns; until then the saved quote shows in   */
/* the panel's quote list with the mapped fields only.                 */
/* ------------------------------------------------------------------ */

export interface CourseFeeActionResult {
  ok: boolean;
  error?: string;
}

const BACKGROUNDS = ["HSC", "Diploma", "General"] as const;
const BATCHES = ["Morning", "Friday", "Evening"] as const;
const INSTITUTES = ["Others Institute", "Our Institute"] as const;

function isBackground(v: unknown): v is GeneratorInputs["background"] {
  return typeof v === "string" && (BACKGROUNDS as readonly string[]).includes(v);
}
function isBatch(v: unknown): v is GeneratorInputs["batch"] {
  return typeof v === "string" && (BATCHES as readonly string[]).includes(v);
}
function isInstitute(v: unknown): v is GeneratorInputs["institute"] {
  return typeof v === "string" && (INSTITUTES as readonly string[]).includes(v);
}

/** Map the engine's single quota value onto the lead_quotes waiver
 *  columns by keyword — the panel's columns only hold one Other waiver,
 *  one Group waiver and a Board flag, and the sheet applies one quota
 *  per quote, so at most one of them is set. */
function mapQuota(quota: string): {
  otherKey: string;
  otherLabel: string | null;
  groupKey: string;
  groupLabel: string | null;
  boardApplied: boolean;
} {
  const q = quota.toLowerCase();
  const base = {
    otherKey: "none",
    otherLabel: null as string | null,
    groupKey: "none",
    groupLabel: null as string | null,
    boardApplied: false,
  };
  if (!q || q === ".") return base;
  if (q.includes("board of trustees")) return { ...base, boardApplied: true };
  if (q.includes("group") && q.includes("5%"))
    return { ...base, groupKey: "group_5_plus", groupLabel: "Group Waiver (5+)" };
  if (q.includes("group") && q.includes("3%"))
    return { ...base, groupKey: "group_2_4", groupLabel: "Group Waiver (2-4)" };
  if (q.includes("sibling"))
    return { ...base, otherKey: "sibling", otherLabel: "Sibling Waiver" };
  if (q.includes("female"))
    return { ...base, otherKey: "female", otherLabel: "Female Student Waiver" };
  if (q.includes("disability"))
    return { ...base, otherKey: "disability", otherLabel: "Disability Quota Waiver" };
  if (q.includes("tribal"))
    return { ...base, otherKey: "tribal", otherLabel: "Tribal Quota Waiver" };
  if (q.includes("instructor"))
    return { ...base, otherKey: "instructor", otherLabel: "Instructor Quota Waiver (Polytechnic Instructor)" };
  return base;
}

export async function saveCourseFeeQuote(
  _prevState: CourseFeeActionResult,
  formData: FormData
): Promise<CourseFeeActionResult> {
  const session = await requireUser();
  if (!canWrite(session)) {
    return { ok: false, error: "You do not have permission to save quotes." };
  }

  const leadId = String(formData.get("lead_id") ?? "").trim();
  if (!leadId) return { ok: false, error: "Missing lead." };

  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(String(formData.get("inputs_json") ?? "{}")) as Record<string, unknown>;
  } catch {
    return { ok: false, error: "Could not read the generator inputs. Press Generate again." };
  }

  const program = String(raw.program ?? "").trim();
  const resultSum = Number(raw.resultSum);
  const offer = String(raw.offer ?? "").trim();
  const quota = String(raw.quota ?? ".").trim();
  const semester = String(raw.semester ?? "").trim();
  if (
    !program ||
    !Number.isFinite(resultSum) ||
    !isBackground(raw.background) ||
    !isBatch(raw.batch) ||
    !isInstitute(raw.institute) ||
    !offer ||
    !semester
  ) {
    return { ok: false, error: "Incomplete generator inputs. Press Generate again." };
  }
  const inputs: GeneratorInputs = {
    program,
    resultSum,
    background: raw.background,
    batch: raw.batch,
    institute: raw.institute,
    offer,
    quota,
    semester,
    creditTransfer: raw.creditTransfer === true,
    approxCredits: Number(raw.approxCredits) || 0,
  };

  const supabase = await createServerSupabase();

  const { data: lead } = await supabase
    .from("leads")
    .select("id, ssc_gpa, diploma_cgpa")
    .eq("id", leadId)
    .single();
  if (!lead) return { ok: false, error: "Lead not found." };

  // Recompute server-side from fee_rate_rows — never trust client amounts.
  const { data: rows, error: rowsError } = await supabase.from("fee_rate_rows").select("*");
  if (rowsError) {
    return {
      ok: false,
      error:
        "Fee rate rows are not set up yet — the fee_rate_rows table does not exist. Apply the proposal-only migrations supabase/migrations/20261228-course-fee-rates.sql and 20261228-course-fee-rates-seed.sql first.",
    };
  }
  const rate = matchRateRow(
    (rows ?? []).map((r) => dbRowToFeeRateRow(r as Record<string, unknown>)),
    inputs
  );
  if (!rate) {
    return { ok: false, error: "Not Match — no fee rate row matches these inputs." };
  }
  const quote = computeQuote(rate, inputs);

  const feeCategory =
    offer === "Re-Admission (Zero Credit Fee-5500)"
      ? "re_admission"
      : inputs.institute === "Our Institute"
        ? "sister"
        : "regular";
  const fairKey = offer === "Policy-1" ? "main" : offer === "Policy-2" ? "policy2" : "none";
  const fairLabel =
    fairKey === "main"
      ? "Admission Fair Waiver – Main Policy"
      : fairKey === "policy2"
        ? "Admission Fair Waiver – 7,500 Policy"
        : "No fair waiver";
  const quotaMap = mapQuota(quota);

  const { error: insertError } = await supabase.from("lead_quotes").insert({
    lead_id: leadId,
    program,
    shift: inputs.batch,
    fee_category: feeCategory,
    qualification: inputs.background,
    ssc_gpa:
      typeof (lead as { ssc_gpa?: unknown }).ssc_gpa === "number"
        ? (lead as { ssc_gpa: number }).ssc_gpa
        : null,
    diploma_cgpa:
      typeof (lead as { diploma_cgpa?: unknown }).diploma_cgpa === "number"
        ? (lead as { diploma_cgpa: number }).diploma_cgpa
        : null,
    policy_id: null,
    policy_name: `Course Fee · ${semester}`,
    admission_fee: quote.admissionFee,
    waiver: quote.fairWaiver,
    registration_fee: 0,
    per_credit_fee: quote.perCreditFee,
    per_credit_after_waiver: quote.perCreditFee,
    paid_during_admission: quote.paidAtAdmission,
    fair_waiver_key: fairKey,
    fair_waiver_label: fairLabel,
    fair_waiver_amount: quote.fairWaiver,
    other_waiver_key: quotaMap.otherKey,
    other_waiver_label: quotaMap.otherLabel,
    group_waiver_key: quotaMap.groupKey,
    group_waiver_label: quotaMap.groupLabel,
    board_waiver_applied: quotaMap.boardApplied,
    show_payment_options: false,
    created_by: session.authId,
    created_by_name: session.profile?.full_name ?? "",
  });
  if (insertError) {
    return {
      ok: false,
      error:
        "Quotes cannot be saved yet — the lead_quotes table does not exist. Apply the proposal-only migration supabase/migrations/20261227-lead-quotes.sql first.",
    };
  }

  revalidatePath(`/leads/${leadId}`);
  return { ok: true };
}
