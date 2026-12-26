"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import {
  computeFees,
  findRate,
  type FairWaiverKey,
  type FeeCategory,
  type GroupWaiverKey,
  type OtherWaiverKey,
} from "@/lib/counseling-fees";

/* ------------------------------------------------------------------ */
/* Counseling Panel server actions (Task 2, 2026-12-27).               */
/* Kept in this file — NOT in leads/[id]/actions.ts — because Worker 2 */
/* owns that file in parallel.                                         */
/*                                                                     */
/* saveQuote stores an Applied fee preview as a saved quote for the    */
/* lead in public.lead_quotes (proposal-only migration                 */
/* 20261227-lead-quotes.sql, NOT run). Until it runs the action        */
/* reports honestly that the migration is needed, instead of writing   */
/* anywhere else. Amounts are RECOMPUTED server-side from fee_policies */
/* / fee_rates — the client's preview JSON is never trusted for money. */
/* ------------------------------------------------------------------ */

export interface CounselingActionResult {
  ok: boolean;
  error?: string;
}

const FAIR_KEYS = ["none", "main", "policy2"] as const;
const OTHER_KEYS = ["none", "sibling", "female", "disability", "tribal", "instructor"] as const;
const GROUP_KEYS = ["none", "group_2_4", "group_5_plus"] as const;
const FEE_CATEGORIES = ["regular", "sister", "re_admission"] as const;
const SHIFTS = ["Morning", "Friday", "Evening"] as const;

function isFairKey(v: unknown): v is FairWaiverKey {
  return typeof v === "string" && (FAIR_KEYS as readonly string[]).includes(v);
}
function isOtherKey(v: unknown): v is OtherWaiverKey {
  return typeof v === "string" && (OTHER_KEYS as readonly string[]).includes(v);
}
function isGroupKey(v: unknown): v is GroupWaiverKey {
  return typeof v === "string" && (GROUP_KEYS as readonly string[]).includes(v);
}
function isFeeCategory(v: unknown): v is FeeCategory {
  return typeof v === "string" && (FEE_CATEGORIES as readonly string[]).includes(v);
}

export async function saveQuote(
  _prevState: CounselingActionResult,
  formData: FormData
): Promise<CounselingActionResult> {
  const session = await requireUser();
  if (!canWrite(session)) {
    return { ok: false, error: "You do not have permission to save quotes." };
  }

  const leadId = String(formData.get("lead_id") ?? "").trim();
  if (!leadId) return { ok: false, error: "Missing lead." };

  let preview: Record<string, unknown>;
  try {
    preview = JSON.parse(String(formData.get("preview_json") ?? "{}")) as Record<string, unknown>;
  } catch {
    return { ok: false, error: "Could not read the fee preview. Press Apply again." };
  }

  const program = String(preview.program ?? "").trim();
  const shift = String(preview.shift ?? "");
  const feeCategory = preview.fee_category;
  const qualification = String(preview.qualification ?? "");
  const policyId = String(preview.policy_id ?? "");
  if (!program || !SHIFTS.includes(shift as (typeof SHIFTS)[number]) || !isFeeCategory(feeCategory) || !policyId) {
    return { ok: false, error: "Incomplete fee preview. Press Apply again." };
  }
  if (!isFairKey(preview.fair_waiver_key) || !isOtherKey(preview.other_waiver_key) || !isGroupKey(preview.group_waiver_key)) {
    return { ok: false, error: "Incomplete waiver selection. Press Apply again." };
  }

  const supabase = await createServerSupabase();

  const { data: lead } = await supabase.from("leads").select("id, program_level").eq("id", leadId).single();
  if (!lead) return { ok: false, error: "Lead not found." };

  // Recompute server-side from Fee Settings — never trust client amounts.
  const { data: policy, error: policyError } = await supabase
    .from("fee_policies")
    .select("id, name")
    .eq("id", policyId)
    .maybeSingle();
  if (policyError || !policy) {
    return {
      ok: false,
      error:
        "Fee Settings are not set up yet — apply the fee-policies migration (20261225-databrandix-parity.sql / 20261226-fullaccess-kpi-fees.sql) and add policies in Fee Settings first.",
    };
  }
  const { data: rates, error: ratesError } = await supabase
    .from("fee_rates")
    .select("*")
    .eq("policy_id", policyId);
  if (ratesError) {
    return {
      ok: false,
      error:
        "Fee Settings are not set up yet — apply the fee-policies migration (20261225-databrandix-parity.sql / 20261226-fullaccess-kpi-fees.sql) first.",
    };
  }
  const level =
    /^PG\s*-/i.test(program)
      ? "Postgraduate"
      : "Undergraduate";
  const rate = findRate(
    (rates ?? []).map((r) => ({
      id: String(r.id),
      policy_id: String(r.policy_id),
      program: String(r.program),
      level: String(r.level ?? ""),
      admission_fee: Number(r.admission_fee) || 0,
      waiver: Number(r.waiver) || 0,
      registration_fee: Number(r.registration_fee) || 0,
      per_credit_fee: Number(r.per_credit_fee) || 0,
    })),
    policyId,
    program,
    level
  );
  if (!rate) {
    return {
      ok: false,
      error: `No rate for ${program} under ${String((policy as { name?: string }).name ?? "this policy")} yet — add it in Fee Settings.`,
    };
  }
  const computed = computeFees({
    rate,
    feeCategory,
    fairWaiver: preview.fair_waiver_key,
    otherWaiver: preview.other_waiver_key,
    groupWaiver: preview.group_waiver_key,
    boardWaiver: preview.board_waiver_applied === true,
  });

  const { error: insertError } = await supabase.from("lead_quotes").insert({
    lead_id: leadId,
    program,
    shift,
    fee_category: feeCategory,
    qualification,
    ssc_gpa: typeof preview.ssc_gpa === "number" ? preview.ssc_gpa : null,
    diploma_cgpa: typeof preview.diploma_cgpa === "number" ? preview.diploma_cgpa : null,
    policy_id: policyId,
    policy_name: String((policy as { name?: string }).name ?? ""),
    admission_fee: computed.admissionFee,
    waiver: computed.rateWaiver,
    registration_fee: computed.registrationFee,
    per_credit_fee: computed.perCreditFee,
    per_credit_after_waiver: computed.perCreditAfterWaiver,
    paid_during_admission: computed.paidDuringAdmission,
    fair_waiver_key: preview.fair_waiver_key,
    fair_waiver_label: String(preview.fair_waiver_label ?? "No fair waiver"),
    fair_waiver_amount: computed.fairWaiverAmount,
    other_waiver_key: preview.other_waiver_key,
    other_waiver_label:
      typeof preview.other_waiver_label === "string" ? preview.other_waiver_label : null,
    group_waiver_key: preview.group_waiver_key,
    group_waiver_label:
      typeof preview.group_waiver_label === "string" ? preview.group_waiver_label : null,
    board_waiver_applied: preview.board_waiver_applied === true,
    show_payment_options: preview.show_payment_options === true,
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
