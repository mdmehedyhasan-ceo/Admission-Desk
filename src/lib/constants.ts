import type { Campus, LeadSource, LeadStage, Temperature } from "./types";
import { PROGRAMS as PROGRAM_ROWS } from "./programs";

export const STAGES: { value: LeadStage; label: string }[] = [
  { value: "new_lead", label: "New Lead" },
  { value: "in_contact", label: "Stay In Contact" },
  { value: "hot_call", label: "Hot Call" },
  { value: "visit_scheduled", label: "Schedule Visit" },
  { value: "visited", label: "Visited" },
  { value: "admitted", label: "Admission Confirmed" },
  { value: "rejected_lost", label: "Lost" },
];

export const STAGE_LABELS: Record<LeadStage, string> = Object.fromEntries(
  STAGES.map((s) => [s.value, s.label])
) as Record<LeadStage, string>;

export type PillTone =
  | "blue"
  | "green"
  | "amber"
  | "red"
  | "slate"
  | "teal"
  | "purple";

/** Stage -> soft pill tone (used by StagePill). */
export const STAGE_TONES: Record<LeadStage, PillTone> = {
  new_lead: "blue",
  in_contact: "slate",
  hot_call: "amber",
  visit_scheduled: "teal",
  visited: "blue",
  admitted: "green",
  rejected_lost: "red",
};

export const SOURCES: { value: LeadSource; label: string }[] = [
  { value: "web", label: "Website" },
  { value: "facebook", label: "Facebook" },
  { value: "referral", label: "Referral" },
  { value: "walk_in", label: "Walk-in" },
  { value: "phone", label: "Phone Call" },
];

export const SOURCE_LABELS: Record<LeadSource, string> = Object.fromEntries(
  SOURCES.map((s) => [s.value, s.label])
) as Record<LeadSource, string>;

/**
 * Source filter options as shown in DataBrandix. "Meta Ads", "Google Ads"
 * and "WhatsApp" are display-only values with no matching DB source, so
 * they map to the closest stored source: Meta Ads -> facebook,
 * Google Ads -> web, WhatsApp -> phone.
 */
export const SOURCE_FILTER_OPTIONS: {
  value: string;
  label: string;
  mapsTo: LeadSource;
}[] = [
  { value: "meta_ads", label: "Meta Ads", mapsTo: "facebook" },
  { value: "google_ads", label: "Google Ads", mapsTo: "web" },
  { value: "web", label: "Website", mapsTo: "web" },
  { value: "walk_in", label: "Walk-in", mapsTo: "walk_in" },
  { value: "referral", label: "Referral", mapsTo: "referral" },
  { value: "phone", label: "Phone Call", mapsTo: "phone" },
  { value: "facebook", label: "Facebook", mapsTo: "facebook" },
  { value: "whatsapp", label: "WhatsApp", mapsTo: "phone" },
];

export const CAMPUSES: { value: Campus; label: string }[] = [
  { value: "mohakhali", label: "Mohakhali" },
  { value: "panthapath", label: "Panthapath" },
  { value: "uttara", label: "Uttara" },
];

export const CAMPUS_LABELS: Record<Campus, string> = Object.fromEntries(
  CAMPUSES.map((c) => [c.value, c.label])
) as Record<Campus, string>;

export const TEMPERATURE_LABELS: Record<Temperature, string> = {
  hot: "Hot",
  warm: "Warm",
  cold: "Cold",
};

/**
 * Programs — stored values ("UG - CSE" / "PG - MBA-1") derived from the
 * single source of truth in src/lib/programs.ts (owner's 23-program
 * table, SL order). Previously a hand-maintained list here using legacy
 * DataBrandix codes ("UG - Civil", "UG - Textile", "UG - BANGLA",
 * "PG - MBA", "PG - LLM", ...) plus a "Test Data" entry. "Test Data"
 * was DROPPED: a grep found no use for it anywhere in src (it only
 * appeared in this list), and it is not a real programme — it could be
 * picked on the Add Lead / Counseling / Academic Details forms by
 * mistake. The old list also had no LLM-2; the new list has all 23.
 * Legacy stored values on existing leads are NOT rewritten — they keep
 * working because programShortCode() in programs.ts maps them to the
 * canonical codes, and the academic-details save guard accepts a
 * lead's own stored value as-is.
 */
export const PROGRAMS: string[] = PROGRAM_ROWS.map((p) => p.stored);

/** Lost reasons (spec §7). */
export const LOST_REASONS = [
  "Course Changed",
  "Not interested",
  "Financial Issue",
  "Wrong Number",
  "No Response",
  "Already Admitted Elsewhere",
  "Family Issue",
  "No Follow-up Required",
  "Low GPA",
  "Already Admitted",
  "Location Issue",
  "Bad Contact",
  "Other",
];

/** Reasons a lead comes back — the "Why it came back" input for the
 *  handed-back flow (DataBrandix counselor deep dive 2026-12-26, §3.4).
 *  Lives here (not in handovers/actions.ts) because "use server" files
 *  may only export async functions. */
export const HAND_BACK_REASONS = [
  "No Show — student did not come",
  "Came but not admitted",
  "Student asked for more time",
  "Not reachable after visit",
  "Other",
] as const;

export const VISIT_STATUSES = [
  { value: "upcoming", label: "Upcoming" },
  { value: "due", label: "Due Today" },
  { value: "visited", label: "Visited" },
  { value: "admitted", label: "Admitted" },
  { value: "no_show", label: "No Show" },
  { value: "rescheduled", label: "Rescheduled" },
] as const;

export const MONTHLY_ADMISSION_TARGET = 64;

export const ROLE_LABELS: Record<string, string> = {
  super_admin: "Super Admin",
  coordinator: "Coordinator",
  officer: "Admission Officer",
  counselor: "Education Counselor (Telecommunication Officer)",
  viewer: "Viewer",
};

/* ---------------- HR ---------------- */

export const LEAVE_TYPES = [
  { value: "sick", label: "Sick" },
  { value: "casual", label: "Casual" },
  { value: "paid", label: "Paid" },
  { value: "unpaid", label: "Unpaid" },
  { value: "marriage", label: "Marriage" },
  { value: "maternity", label: "Maternity" },
] as const;

export const LEAVE_TYPE_LABELS: Record<string, string> = Object.fromEntries(
  LEAVE_TYPES.map((t) => [t.value, t.label])
) as Record<string, string>;

export const LEAVE_STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
};

export const SHIFT_TYPES = [
  "Admission Regular",
  "Admission Morning",
  "Admission Night",
  "General Shift",
  "Early Morning",
  "Evening",
  "Day Off",
  "Holiday",
  "Sick",
  "Paid Leave",
  "Unpaid Leave",
  "Casual Leave",
  "Marriage Leave",
  "Maternity Leave",
];

export const ATTENDANCE_LABELS: Record<string, string> = {
  present: "Present",
  late: "Late",
  absent: "Absent",
  day_off: "Day Off",
  holiday: "Holiday",
  on_leave: "On Leave",
  half_day: "Half Day",
  wfh: "WFH",
};

export const HR_APPLICATION_KINDS = [
  { value: "late_waiver", label: "Late waiver" },
  { value: "leave_correction", label: "Leave correction" },
  { value: "other", label: "Other" },
] as const;

/* ---------------- Work ---------------- */

export const TASK_STATUSES = ["todo", "in_progress", "review", "completed"];
export const TASK_STATUS_LABELS: Record<string, string> = {
  todo: "To Do",
  in_progress: "In Progress",
  review: "Review",
  completed: "Completed",
};

export const TICKET_STATUSES = ["open", "pending", "resolved", "closed"];
export const TICKET_STATUS_LABELS: Record<string, string> = {
  open: "Open",
  pending: "Pending",
  resolved: "Resolved",
  closed: "Closed",
};

export const NOTICE_CATEGORIES = [
  "Urgent",
  "General",
  "Leave",
  "KPI & Incentive",
  "Training",
  "Policy",
];

export const KB_CATEGORIES = [
  "SU Admission Policy",
  "Counselling",
  "Tele Counselling",
  "SU Public Relationships Data",
  "SU Admission",
  "SU Admission Guidelines",
  "SOP",
  "Admission Test",
  "Tele-Counselling Script",
  "Admission Officers Training",
];

export const ASSET_TYPES = ["Company Sim", "Mobile Phone", "Laptop", "Other"];

export const REFERRER_TYPES = [
  { value: "running_student", label: "Running Student" },
  { value: "ex_student", label: "Ex-Student / Outsider" },
  { value: "staff", label: "Staff" },
] as const;

export const REFERRER_TYPE_LABELS: Record<string, string> = Object.fromEntries(
  REFERRER_TYPES.map((t) => [t.value, t.label])
) as Record<string, string>;
