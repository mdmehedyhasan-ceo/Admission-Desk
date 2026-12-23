import type { Campus, LeadSource, LeadStage, Temperature } from "./types";

export const STAGES: { value: LeadStage; label: string }[] = [
  { value: "new_lead", label: "নতুন লিড" },
  { value: "in_contact", label: "যোগাযোগে" },
  { value: "hot_call", label: "হট কল" },
  { value: "visit_scheduled", label: "ভিজিট নির্ধারিত" },
  { value: "visited", label: "ভিজিট হয়েছে" },
  { value: "admitted", label: "ভর্তি হয়েছে" },
  { value: "rejected_lost", label: "হারানো" },
];

export const STAGE_LABELS: Record<LeadStage, string> = Object.fromEntries(
  STAGES.map((s) => [s.value, s.label])
) as Record<LeadStage, string>;

export const SOURCES: { value: LeadSource; label: string }[] = [
  { value: "web", label: "Web" },
  { value: "facebook", label: "Facebook" },
  { value: "referral", label: "Referral" },
  { value: "walk_in", label: "Walk-in" },
  { value: "phone", label: "Phone" },
];

export const SOURCE_LABELS: Record<LeadSource, string> = Object.fromEntries(
  SOURCES.map((s) => [s.value, s.label])
) as Record<LeadSource, string>;

export const CAMPUSES: { value: Campus; label: string }[] = [
  { value: "mohakhali", label: "মোহাখালী" },
  { value: "panthapath", label: "পান্থপথ" },
  { value: "uttara", label: "উত্তরা" },
];

export const CAMPUS_LABELS: Record<Campus, string> = Object.fromEntries(
  CAMPUSES.map((c) => [c.value, c.label])
) as Record<Campus, string>;

export const TEMPERATURE_LABELS: Record<Temperature, string> = {
  hot: "হট",
  warm: "Warm",
  cold: "Cold",
};

/** Sub-programs seen on DataBrandix Lead Contacts (More filters). */
export const PROGRAMS = [
  "BSc CSE",
  "BSc EEE",
  "BSc ME",
  "BSc CE",
  "BSc Textile",
  "BBA",
  "BSc AMT",
  "BSc FDT",
  "LLB",
  "BA Bangla",
  "BSc BARC",
  "BSc NAME",
  "BA JMS",
  "MBA",
  "EMBA",
  "MSc CS",
  "MSCS",
  "MSc CSE",
  "LLM",
  "MSc Economics",
  "B.Arch",
  "BSc Pharmacy",
  "BA English",
];

export const LOST_REASONS = [
  "Other",
  "Chose another university",
  "No longer interested",
  "Not eligible",
  "Unreachable",
  "Location",
  "Chose another program",
  "Bad contact",
  "Fee too high",
  "Financial constraints",
];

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
  pending: "অপেক্ষায়",
  approved: "অনুমোদিত",
  rejected: "বাতিল",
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
