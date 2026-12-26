import type { LeadStage } from "@/lib/types";

/**
 * English stage labels shared by the lead detail page, the Log Contact
 * modal and the detail server actions. Kept in a plain module (NOT a
 * "use server" file) because "use server" files may only export async
 * functions — exporting these constants from actions.ts broke the build.
 */
export const LOG_CONTACT_STAGES: { value: LeadStage; label: string }[] = [
  { value: "new_lead", label: "New Lead" },
  { value: "hot_call", label: "Hot Call" },
  { value: "in_contact", label: "Stay In Contact" },
  { value: "visit_scheduled", label: "Schedule Visit" },
  { value: "admitted", label: "Admission Confirmed" },
  { value: "rejected_lost", label: "Lost" },
];

export const STAGE_EN_LABELS: Record<LeadStage, string> = {
  new_lead: "New Lead",
  in_contact: "Stay In Contact",
  hot_call: "Hot Call",
  visit_scheduled: "Schedule Visit",
  visited: "Visited",
  admitted: "Admission Confirmed",
  rejected_lost: "Lost",
};
