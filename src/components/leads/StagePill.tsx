import type { LeadStage } from "@/lib/types";

/**
 * English stage labels. src/lib/constants.ts STAGE_LABELS is Bengali and is
 * owned by another agent, so the English mapping lives here.
 * DB stage "visited" has no DataBrandix filter option; it is shown as "Visited".
 */
export const STAGE_EN: Record<LeadStage, string> = {
  new_lead: "New Lead",
  in_contact: "Stay In Contact",
  hot_call: "Hot Call",
  visit_scheduled: "Schedule Visit",
  visited: "Visited",
  admitted: "Admission Confirmed",
  rejected_lost: "Lost",
};

/** Stages offered in the stage filter (spec section 3 order). */
export const STAGE_FILTER_OPTIONS: { value: LeadStage; label: string }[] = [
  { value: "new_lead", label: "New Lead" },
  { value: "hot_call", label: "Hot Call" },
  { value: "in_contact", label: "Stay In Contact" },
  { value: "visit_scheduled", label: "Schedule Visit" },
  { value: "admitted", label: "Admission Confirmed" },
  { value: "rejected_lost", label: "Lost" },
];

const STAGE_PILL_CLS: Record<LeadStage, string> = {
  new_lead: "bg-blue-100 text-blue-800",
  hot_call: "bg-orange-100 text-orange-800",
  in_contact: "bg-slate-100 text-slate-700",
  visit_scheduled: "bg-teal-100 text-teal-800",
  visited: "bg-teal-100 text-teal-800",
  admitted: "bg-green-100 text-green-800",
  rejected_lost: "bg-red-100 text-red-800",
};

export function StagePill({ stage }: { stage: LeadStage }) {
  return (
    <span
      className={`inline-block whitespace-nowrap text-xs font-semibold rounded-full px-2 py-0.5 ${STAGE_PILL_CLS[stage] ?? "bg-slate-100 text-slate-700"}`}
    >
      {STAGE_EN[stage] ?? stage}
    </span>
  );
}

/**
 * Student type is derived — the leads table has no student_type column.
 * walk_in source -> "Walk-in"; referral source -> "Referral"; otherwise "Fresh".
 */
export function deriveStudentType(source: string): "Fresh" | "Referral" | "Walk-in" {
  if (source === "walk_in") return "Walk-in";
  if (source === "referral") return "Referral";
  return "Fresh";
}

/**
 * Status pill. The DB has no separate status column, so this is derived:
 * admitted -> "Admitted", rejected_lost -> "Lost",
 * never contacted (last_contact_at null) -> "Not Started", otherwise "Active".
 */
export function deriveStatus(
  stage: LeadStage,
  lastContactAt: string | null
): "Active" | "Not Started" | "Admitted" | "Lost" {
  if (stage === "admitted") return "Admitted";
  if (stage === "rejected_lost") return "Lost";
  if (!lastContactAt) return "Not Started";
  return "Active";
}

export function StatusPill({
  stage,
  lastContactAt,
}: {
  stage: LeadStage;
  lastContactAt: string | null;
}) {
  const status = deriveStatus(stage, lastContactAt);
  const cls: Record<string, string> = {
    Active: "bg-blue-100 text-blue-800",
    "Not Started": "bg-slate-100 text-slate-700",
    Admitted: "bg-green-100 text-green-800",
    Lost: "bg-red-100 text-red-800",
  };
  return (
    <span
      className={`inline-block whitespace-nowrap text-xs font-semibold rounded-full px-2 py-0.5 ${cls[status]}`}
    >
      {status}
    </span>
  );
}
