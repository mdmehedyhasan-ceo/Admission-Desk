/* ------------------------------------------------------------------ */
/* Counseling Panel — fee / waiver model and deterministic computation.*/
/*                                                                     */
/* SOURCES — where each figure comes from (nothing here is invented):  */
/*  - Admission Fair Waiver ৳40,000 (Main Policy, UG) and ৳30,000      */
/*    (7,500 Policy, UG): admission-fees-policies.md, Spring 2027     */
/*    Admission Fair Policy — Policy-1 fair waiver UG ৳40,000;        */
/*    Policy-2 UG ৳30,000 (BOSS confirmed 2026-12-15; the Fair Policy */
/*    PDF's ৳35,000 must NOT be quoted).                              */
/*  - Other waivers 10% (Sibling, Female Student, Disability Quota,   */
/*    Tribal Quota, Instructor Quota) and Group Waiver 3% (2–4) /     */
/*    5% (5+): the DataBrandix screenshot AND su-website-info.md §7   */
/*    (Scholarship Policy) — sibling 10% per student, female 10%,     */
/*    disability 10%, tribal 10%, instructor 10%, group 2–4: 3%,     */
/*    5+: 5%. The percentages are therefore corroborated by the       */
/*    website notes, but they are NOT BOSS-confirmed policy — the      */
/*    panel labels them as screenshot/website figures.                */
/*  - Board of Trustees Waiver (Special) 5%: DataBrandix screenshot   */
/*    ONLY — not found in su-website-info.md or the fee rules, so it  */
/*    is shown with its "Exceptional cases only" note and must be     */
/*    confirmed by BOSS before being quoted as policy.                */
/*  - Fee Category options: there is NO fee-category table or list    */
/*    anywhere in the code (Fee Settings' "Category & Sister" tab is  */
/*    deferred — "no category or sister-concern table"). The options  */
/*    below come from the fee sheet (course-fee-spring-2027.csv,      */
/*    427 rows): Sister Concern column (Others Institute / Our        */
/*    Institute) + Offer Category column (Policy-1 / Policy-2 /       */
/*    Re-Admission (Zero Credit Fee-5500)).                           */
/*  - Sister Concern pays ৳1,000 tuition with the admission fee       */
/*    (Policy-1: ৳9,500 = ৳8,500 + ৳1,000; Policy-2: ৳6,500 =         */
/*    ৳5,500 + ৳1,000) and Re-Admission admission fee is ৳5,500:      */
/*    admission-fees-policies.md.                                     */
/*  - The fee sheet (course-fee-spring-2027.csv) is a REFERENCE for   */
/*    what the rates should be, never a runtime source. Amounts load  */
/*    only from public.fee_policies / public.fee_rates.               */
/* ------------------------------------------------------------------ */

/** Fee rate row as read from public.fee_rates (both proposal versions). */
export interface FeeRateRow {
  id: string;
  policy_id: string;
  program: string;
  level: string;
  admission_fee: number;
  waiver: number;
  /** Extra columns exist only in 20261226-fullaccess-kpi-fees.sql. */
  registration_fee: number;
  per_credit_fee: number;
}

export interface FeePolicyOption {
  id: string;
  name: string;
  semester: string;
  year: number;
  status: string;
}

export type FeeCategory = "regular" | "sister" | "re_admission";

export const FEE_CATEGORIES: { value: FeeCategory; label: string }[] = [
  { value: "regular", label: "Regular" },
  { value: "sister", label: "Sister Concern (Our Institute)" },
  { value: "re_admission", label: "Re-Admission (Zero Credit Fee)" },
];

export const SHIFTS = ["Morning", "Friday", "Evening"] as const;
export type Shift = (typeof SHIFTS)[number];

/** Qualification options — the fee sheet's Background column. */
export const QUALIFICATIONS = ["HSC", "Diploma"] as const;

export type FairWaiverKey = "none" | "main" | "policy2";
export type OtherWaiverKey =
  | "none"
  | "sibling"
  | "female"
  | "disability"
  | "tribal"
  | "instructor";
export type GroupWaiverKey = "none" | "group_2_4" | "group_5_plus";

export interface WaiverOption {
  key: string;
  label: string;
  /** Flat taka amount (fair waiver) or percent (all other groups). */
  amount: number;
  kind: "flat" | "percent";
}

/** Admission Fair Waiver — pick one. Flat amounts from the stored fee
 *  rules (admission-fees-policies.md). */
export const FAIR_WAIVERS: WaiverOption[] = [
  { key: "main", label: "Admission Fair Waiver – Main Policy", amount: 40000, kind: "flat" },
  { key: "policy2", label: "Admission Fair Waiver – 7,500 Policy", amount: 30000, kind: "flat" },
];

/** Other Waivers — pick one. 10% each: DataBrandix screenshot,
 *  corroborated by su-website-info.md §7 (Scholarship Policy). */
export const OTHER_WAIVERS: WaiverOption[] = [
  { key: "sibling", label: "Sibling Waiver", amount: 10, kind: "percent" },
  { key: "female", label: "Female Student Waiver", amount: 10, kind: "percent" },
  { key: "disability", label: "Disability Quota Waiver", amount: 10, kind: "percent" },
  { key: "tribal", label: "Tribal Quota Waiver", amount: 10, kind: "percent" },
  { key: "instructor", label: "Instructor Quota Waiver (Polytechnic Instructor)", amount: 10, kind: "percent" },
];

/** Group Waiver — pick one; can go with any other waiver.
 *  3% / 5%: screenshot, corroborated by su-website-info.md §7. */
export const GROUP_WAIVERS: WaiverOption[] = [
  { key: "group_2_4", label: "Group Waiver (2-4)", amount: 3, kind: "percent" },
  { key: "group_5_plus", label: "Group Waiver (5+)", amount: 5, kind: "percent" },
];

/** Board of Trustees Waiver — screenshot ONLY, unverified in the fee
 *  rules or website notes. Shown with "Exceptional cases only". */
export const BOARD_WAIVER: WaiverOption = {
  key: "board",
  label: "Board of Trustees Waiver (Special)",
  amount: 5,
  kind: "percent",
};

/**
 * "UG - ME" -> "ME"; "PG - MBA" -> "MBA-1" (legacy alias);
 * "UG - Civil" -> "CE"; "ME" -> "ME". Re-exported from the single
 * source of truth in src/lib/programs.ts so callers do not break.
 * Legacy DataBrandix values are mapped to the canonical codes there;
 * "PG - LLM" is ambiguous (LLM-1 vs LLM-2) and defaults to LLM-1 —
 * see the comment on LEGACY_ALIASES in programs.ts.
 */
import { programShortCode } from "./programs";
export { programShortCode };

/** "UG - ME" -> "Undergraduate"; "PG - MBA" -> "Postgraduate". */
export function programLevel(program: string, fallbackLevel: string): string {
  if (/^UG\s*-/i.test(program)) return "Undergraduate";
  if (/^PG\s*-/i.test(program)) return "Postgraduate";
  return fallbackLevel === "Postgrad" || fallbackLevel === "Postgraduate"
    ? "Postgraduate"
    : "Undergraduate";
}

export function money(n: number): string {
  return `৳${Number(n).toLocaleString("en-US")}`;
}

export interface FeeComputation {
  /** A matching fee_rates row was found for this policy + program. */
  rateFound: boolean;
  admissionFee: number;
  /** Flat waiver stored on the rate row (fee_rates.waiver). */
  rateWaiver: number;
  registrationFee: number;
  perCreditFee: number;
  /** Selected Admission Fair Waiver flat amount (0 when none). */
  fairWaiverAmount: number;
  /** Combined optional-waiver percent (other + group + board). */
  optionalWaiverPct: number;
  /** Per-credit fee after the optional waivers. */
  perCreditAfterWaiver: number;
  /** What the student pays at admission. Sister Concern adds the
   *  ৳1,000 tuition component; Re-Admission is ৳5,500 (fee rules). */
  paidDuringAdmission: number;
}

/**
 * Deterministic fee computation from a fee_rates row + the selected
 * waivers. No AI, no fee-sheet lookup, no invented amounts.
 *
 * Waiver-combination assumption (NOT in any source — flag for BOSS):
 * the picked Other / Group / Board percentages are ADDED together and
 * applied once to the per-credit fee (e.g. Sibling 10% + Group 5% =
 * 15% off per-credit fee). DataBrandix shows only that Group "can go
 * with any other waiver"; it does not say whether percentages add or
 * apply sequentially. The fair waiver is a flat amount deducted from
 * the total cost, so it is shown as its own line, not netted here:
 * a total cost needs the programme's total credits, and fee_rates has
 * NO credits column — that is a data gap, not something to guess.
 */
export function computeFees(args: {
  rate: FeeRateRow | null;
  feeCategory: FeeCategory;
  fairWaiver: FairWaiverKey;
  otherWaiver: OtherWaiverKey;
  groupWaiver: GroupWaiverKey;
  boardWaiver: boolean;
}): FeeComputation {
  const rate = args.rate;
  const fair = FAIR_WAIVERS.find((w) => w.key === args.fairWaiver);
  const fairWaiverAmount = fair ? fair.amount : 0;
  const other = OTHER_WAIVERS.find((w) => w.key === args.otherWaiver);
  const group = GROUP_WAIVERS.find((w) => w.key === args.groupWaiver);
  const optionalWaiverPct =
    (other ? other.amount : 0) +
    (group ? group.amount : 0) +
    (args.boardWaiver ? BOARD_WAIVER.amount : 0);

  if (!rate) {
    return {
      rateFound: false,
      admissionFee: 0,
      rateWaiver: 0,
      registrationFee: 0,
      perCreditFee: 0,
      fairWaiverAmount,
      optionalWaiverPct,
      perCreditAfterWaiver: 0,
      paidDuringAdmission: 0,
    };
  }

  const perCreditFee = Number(rate.per_credit_fee) || 0;
  const perCreditAfterWaiver =
    Math.round(perCreditFee * (1 - optionalWaiverPct / 100) * 100) / 100;

  // Re-Admission admission fee is ৳5,500 flat (fee rules); otherwise the
  // rate row's admission fee, plus the ৳1,000 tuition component for
  // Sister Concern students.
  const admissionFee =
    args.feeCategory === "re_admission"
      ? 5500
      : (Number(rate.admission_fee) || 0) + (args.feeCategory === "sister" ? 1000 : 0);

  return {
    rateFound: true,
    admissionFee,
    rateWaiver: Number(rate.waiver) || 0,
    registrationFee: Number(rate.registration_fee) || 0,
    perCreditFee,
    fairWaiverAmount,
    optionalWaiverPct,
    perCreditAfterWaiver,
    paidDuringAdmission: admissionFee,
  };
}

/** Find the rate row for a policy + program (short code, case-insensitive). */
export function findRate(
  rates: FeeRateRow[],
  policyId: string,
  program: string,
  level: string
): FeeRateRow | null {
  const short = programShortCode(program);
  return (
    rates.find(
      (r) =>
        r.policy_id === policyId &&
        programShortCode(r.program) === short &&
        (!r.level || r.level.toLowerCase() === level.toLowerCase())
    ) ?? null
  );
}

/* ------------------------------------------------------------------ */
/* Course Fee Generator wiring (2026-12-28).                           */
/*                                                                     */
/* Maps the Counseling Panel's inputs onto the generator engine's      */
/* GeneratorInputs (src/lib/course-fees.ts). The mapping is partial    */
/* by design — the sheet applies ONE quota per quote and its Sum of    */
/* Result is SSC+HSC (or SSC+Diploma), while the panel lets the user   */
/* combine several percentage waivers and records only SSC + Diploma  */
/* results. When the mapping does not fit, this returns the reason     */
/* instead of inputs and the panel stays on the old computeFees path   */
/* (see the report in the panel). Nothing here computes a fee.         */
/* ------------------------------------------------------------------ */

import type { GeneratorInputs } from "./course-fees";

export interface PanelToEngineResult {
  inputs: GeneratorInputs | null;
  /** Why the engine preview is unavailable (null when it can run). */
  unavailableReason: string | null;
  /** Notes to show with the engine preview (defaults / conflicts). */
  notes: string[];
}

/**
 * Map the panel's waiver picks onto the engine's single quota value by
 * keyword-matching the QUOTA_OPTIONS labels. Returns an error when
 * more than one percentage waiver is picked — the sheet never combines
 * two percentage waivers on one quote (Master Dash E17 is a single
 * value), so a combined pick has no engine equivalent.
 */
export function panelWaiversToQuota(
  args: {
    otherWaiver: OtherWaiverKey;
    groupWaiver: GroupWaiverKey;
    boardWaiver: boolean;
  },
  quotaOptions: { value: string; label: string }[]
): { quota: string; boardNote: string | null } | { error: string } {
  const picked: string[] = [];
  if (args.otherWaiver !== "none") {
    const w = OTHER_WAIVERS.find((o) => o.key === args.otherWaiver);
    if (w) picked.push(w.label.replace(" Waiver", ""));
  }
  if (args.groupWaiver !== "none") {
    const w = GROUP_WAIVERS.find((o) => o.key === args.groupWaiver);
    if (w) picked.push(w.label);
  }
  if (args.boardWaiver) picked.push("Board of Trustees");

  if (picked.length === 0) return { quota: ".", boardNote: null };
  if (picked.length > 1) {
    return {
      error:
        "More than one percentage waiver is selected — the fee sheet applies one quota per quote, so the full course-fee quote cannot represent this combination. The preview below uses the old calculation instead.",
    };
  }

  const keyword = picked[0].toLowerCase();
  const match = quotaOptions.find((o) => {
    const hay = `${o.value} ${o.label}`.toLowerCase();
    if (keyword.includes("group")) {
      // "Group Waiver (2-4)" -> 3%; "Group Waiver (5+)" -> 5%.
      return hay.includes("group") && hay.includes(keyword.includes("2-4") ? "3%" : "5%");
    }
    return hay.includes(keyword);
  });
  if (!match) {
    return {
      error: `The selected waiver ("${picked[0]}") has no matching quota in the fee rate rows, so the full course-fee quote cannot run. The preview below uses the old calculation instead.`,
    };
  }
  return {
    quota: match.value,
    boardNote: args.boardWaiver
      ? "Board of Trustees waiver: the fee sheet uses 10%; the panel's 5% figure comes from the DataBrandix screenshot only and is unconfirmed — BOSS still has to decide (10% vs 5%)."
      : null,
  };
}

/**
 * Map the panel's Apply inputs onto GeneratorInputs. Returns inputs
 * only when every engine dimension can be derived; otherwise the
 * reason the engine preview cannot run.
 *
 * Mapping: program → short code; background → qualification (the panel
 * offers HSC / Diploma only — a blank qualification cannot match);
 * resultSum → SSC + Diploma, Diploma background only (the panel has no
 * HSC-result input, so an HSC background has no sum to match);
 * batch → shift; institute → fee category (sister = Our Institute);
 * offer → fair waiver (Main Policy → Policy-1, 7,500 Policy →
 * Policy-2; Re-Admission fee category → the Re-Admission offer);
 * semester → the selected policy's semester + year.
 */
export function panelInputsToEngineInputs(args: {
  program: string;
  qualification: string;
  sscGpa: number | null;
  diplomaCgpa: number | null;
  shift: string;
  feeCategory: FeeCategory;
  fairWaiver: FairWaiverKey;
  otherWaiver: OtherWaiverKey;
  groupWaiver: GroupWaiverKey;
  boardWaiver: boolean;
  policySemester: string | null;
  quotaOptions: { value: string; label: string }[];
}): PanelToEngineResult {
  const notes: string[] = [];
  const short = programShortCode(args.program);
  if (!short) return { inputs: null, unavailableReason: "No program selected.", notes };

  if (args.qualification !== "HSC" && args.qualification !== "Diploma") {
    return {
      inputs: null,
      unavailableReason:
        "Pick a Qualification (HSC or Diploma) to run the full course-fee quote — the rate rows are matched by background. The preview below uses the old calculation instead.",
      notes,
    };
  }
  let resultSum: number | null = null;
  if (args.qualification === "Diploma") {
    if (args.sscGpa === null || args.diplomaCgpa === null) {
      return {
        inputs: null,
        unavailableReason:
          "Enter both SSC and Diploma results to run the full course-fee quote — the rate rows are matched by the Sum of Result. The preview below uses the old calculation instead.",
        notes,
      };
    }
    resultSum = args.sscGpa + args.diplomaCgpa;
  } else {
    return {
      inputs: null,
      unavailableReason:
        "The panel records SSC and Diploma results only — there is no HSC-result input, so the Sum of Result (SSC+HSC) cannot be built for an HSC background. The preview below uses the old calculation instead.",
      notes,
    };
  }

  if (!args.policySemester) {
    return {
      inputs: null,
      unavailableReason:
        "No fee policy is selected, so the semester for the rate-row match is unknown. The preview below uses the old calculation instead.",
      notes,
    };
  }

  const quotaResult = panelWaiversToQuota(
    { otherWaiver: args.otherWaiver, groupWaiver: args.groupWaiver, boardWaiver: args.boardWaiver },
    args.quotaOptions
  );
  if ("error" in quotaResult) {
    return { inputs: null, unavailableReason: quotaResult.error, notes };
  }
  if (quotaResult.boardNote) notes.push(quotaResult.boardNote);

  let offer: string;
  if (args.feeCategory === "re_admission") {
    offer = "Re-Admission (Zero Credit Fee-5500)";
  } else if (args.fairWaiver === "policy2") {
    offer = "Policy-2";
  } else {
    offer = "Policy-1";
    if (args.fairWaiver === "none") {
      notes.push(
        "No fair waiver is picked, so the offer defaults to Policy-1 for the rate-row match — pick the Main Policy fair waiver to match this explicitly."
      );
    }
  }

  return {
    inputs: {
      program: short,
      resultSum,
      background: args.qualification as GeneratorInputs["background"],
      batch: args.shift as GeneratorInputs["batch"],
      institute:
        args.feeCategory === "sister" ? "Our Institute" : "Others Institute",
      offer,
      quota: quotaResult.quota,
      semester: args.policySemester,
      creditTransfer: false,
      approxCredits: 0,
    },
    unavailableReason: null,
    notes,
  };
}
