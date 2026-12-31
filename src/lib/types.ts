export type Role = "super_admin" | "coordinator" | "officer" | "counselor" | "viewer" | "social_media_assistant";

export type LeadStage =
  | "new_lead"
  | "in_contact"
  | "hot_call"
  | "visit_scheduled"
  | "visited"
  | "admitted"
  | "rejected_lost";

export type LeadSource = "web" | "facebook" | "referral" | "walk_in" | "phone";
export type Campus = "mohakhali" | "panthapath" | "uttara";
export type Temperature = "hot" | "warm" | "cold";

export interface Profile {
  id: string;
  full_name: string;
  mobile: string;
  email: string;
  role: Role;
  approved: boolean;
  designation: string;
  department: string;
  dob: string | null;
  two_factor_enabled: boolean;
  recovery_code_hash: string | null;
  created_at: string;
  updated_at: string;
}

export interface Lead {
  id: string;
  name: string;
  mobile: string;
  mobile_digits: string;
  email: string;
  program: string;
  program_level: string;
  stage: LeadStage;
  source: LeadSource;
  campus: Campus | null;
  temperature: Temperature;
  owner_id: string | null;
  owner_name: string;
  last_contact_at: string | null;
  next_followup_at: string | null;
  lost_reason: string | null;
  re_enquiry_count: number;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface LeadNote {
  id: string;
  lead_id: string;
  author_id: string | null;
  author_name: string;
  kind: "call" | "note" | "visit" | "followup" | "system";
  body: string;
  outcome: string;
  created_at: string;
}

export interface Visit {
  id: string;
  lead_id: string;
  lead_name: string;
  campus: Campus;
  scheduled_for: string;
  status: "upcoming" | "due" | "visited" | "admitted" | "no_show" | "rescheduled";
  assigned_officer_id: string | null;
  assigned_officer_name: string;
  followup_responsible: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface SeatBooking {
  id: string;
  lead_id: string;
  lead_name: string;
  program: string;
  target_amount: number;
  paid_amount: number;
  status: "waiting" | "ready" | "completed" | "cancelled";
  policy: string;
  booked_by: string;
  booked_at: string;
  created_at: string;
  updated_at: string;
}

export interface Admission {
  id: string;
  lead_id: string | null;
  student_name: string;
  su_id: string;
  program: string;
  fee: number;
  type: "fresh" | "referral";
  referred_by: string;
  admitted_on: string;
  followup_by: string;
  created_at: string;
  // On-campus admit (proposal migration 20261226-on-campus-admit.sql, NOT
  // applied yet): who admitted the student, whether the admission came via
  // a handover or a walk-in at the front desk, and which admission policy
  // was chosen. Optional so rows pre-dating the migration still type-check;
  // the same facts are also recorded in a lead_notes system note at admit
  // time, so nothing is lost before the migration lands.
  admitted_by?: string | null;
  admitted_by_name?: string | null;
  source?: "handover" | "walk_in" | null;
  admission_policy?: string | null;
}

export interface Handover {
  id: string;
  lead_id: string;
  lead_name: string;
  program: string;
  from_officer: string;
  /* Only stored after the proposal migration
     supabase/migrations/20261226-handovers-parity.sql is applied. */
  from_officer_id?: string | null;
  reason?: string | null;
  note?: string | null;
  to_officer_id: string | null;
  to_officer_name: string;
  /* 'handed_back' only exists after the same proposal migration. */
  status: "to_call" | "done" | "handed_back";
  handed_at: string;
  created_at: string;
  /* Why the lead came back — only stored after the proposal migration
     supabase/migrations/20261226-handed-back-parity.sql is applied.
     Until then the reason lives in the hand-back system note on the
     lead's timeline (see handBackHandover in handovers/actions.ts). */
  returned_reason?: string | null;
  returned_at?: string | null;
}

export interface Referrer {
  id: string;
  name: string;
  phone: string;
  type: "running_student" | "ex_student" | "staff";
  su_id: string;
  added_by: string;
  status: "active" | "inactive";
  created_at: string;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
}

export interface DeskStats {
  today_followups: number;
  overdue_followups: number;
  hot_leads: number;
  month_contacts: number;
  month_conversations: number;
  month_admissions: number;
  month_target: number;
  pending_calls: number;
  pending_visits: number;
}

export interface DashboardStats {
  total_leads: number;
  new_leads_month: number;
  overdue_followups: number;
  hot_leads: number;
  visits_scheduled: number;
  admissions_month: number;
  seat_bookings_active: number;
  lost_leads_total: number;
}

export interface LeaderboardRow {
  officer_id: string;
  officer_name: string;
  admissions: number;
  contacts: number;
  visits: number;
}

/* ---------------- HR ---------------- */

export type LeaveType = "sick" | "casual" | "paid" | "unpaid" | "marriage" | "maternity";
export type LeaveStatus = "pending" | "approved" | "rejected";

export interface Leave {
  id: string;
  user_id: string | null;
  user_name: string;
  leave_type: LeaveType;
  start_date: string;
  end_date: string;
  days: number;
  reason: string;
  status: LeaveStatus;
  is_preapproved: boolean;
  decided_by: string;
  created_at: string;
  updated_at: string;
}

export interface Shift {
  id: string;
  user_id: string | null;
  user_name: string;
  shift_date: string;
  shift_type: string;
  start_time: string;
  end_time: string;
  created_at: string;
}

export interface AttendanceRow {
  id: string;
  user_id: string | null;
  user_name: string;
  att_date: string;
  status: "present" | "late" | "absent" | "day_off" | "holiday" | "on_leave" | "half_day" | "wfh";
  hours_clocked: number | null;
  late_minutes: number;
  created_at: string;
}

export interface Holiday {
  id: string;
  name: string;
  holiday_date: string;
  created_at: string;
}

export interface Appreciation {
  id: string;
  user_id: string | null;
  user_name: string;
  kind: string;
  message: string;
  given_at: string;
  created_at: string;
}

export interface HrApplication {
  id: string;
  user_id: string | null;
  user_name: string;
  kind: string;
  details: string;
  sent_to: string;
  status: LeaveStatus;
  created_at: string;
  updated_at: string;
}

/* ---------------- Work ---------------- */

export interface Project {
  id: string;
  code: string;
  name: string;
  department: string;
  category: string;
  status: string;
  priority: string;
  progress: number;
  deadline: string | null;
  created_at: string;
}

export interface TaskItem {
  id: string;
  code: string;
  title: string;
  project_id: string | null;
  project_name: string;
  assigned_to: string | null;
  assigned_to_name: string;
  assigned_by: string;
  status: string;
  priority: string;
  due_date: string | null;
  estimated_hours: number | null;
  hours_logged: number;
  created_at: string;
  updated_at: string;
}

export interface TimeLog {
  id: string;
  user_id: string | null;
  user_name: string;
  task_id: string | null;
  task_title: string;
  project_name: string;
  start_at: string;
  end_at: string | null;
  hours: number | null;
  created_at: string;
}

export interface Ticket {
  id: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  channel: string;
  type: string;
  assigned_to: string;
  created_at: string;
  updated_at: string;
}

export interface CalEvent {
  id: string;
  title: string;
  event_date: string;
  start_time: string | null;
  end_time: string | null;
  location: string;
  status: string;
  created_at: string;
}

export interface Notice {
  id: string;
  title: string;
  body: string;
  category: string;
  is_urgent: boolean;
  published_at: string;
  created_at: string;
}

export interface KbCategory {
  id: string;
  name: string;
  created_at: string;
}

export interface KbArticle {
  id: string;
  category_id: string;
  category_name: string;
  title: string;
  body: string;
  created_at: string;
  updated_at: string;
}

/* ---------------- Assets / Messages / Policy / Recruit ---------------- */

export interface Asset {
  id: string;
  name: string;
  asset_type: string;
  serial: string;
  status: "lent" | "returned" | "available";
  given_to: string;
  given_at: string | null;
  return_date: string | null;
  created_at: string;
}

export interface Conversation {
  id: string;
  kind: "private" | "group" | "channel";
  name: string;
  last_message: string;
  last_at: string | null;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_id: string | null;
  sender_name: string;
  body: string;
  created_at: string;
}

export interface Policy {
  id: string;
  title: string;
  body: string;
  departments: string;
  published_at: string;
  created_at: string;
}

export interface Job {
  id: string;
  title: string;
  department: string;
  job_type: string;
  location: string;
  experience: string;
  salary_note: string;
  status: "open" | "closed";
  created_at: string;
}

export interface ZoomMeeting {
  id: string;
  meeting_id: string;
  title: string;
  host: string;
  start_at: string;
  end_at: string;
  status: string;
  attendees: number;
  created_at: string;
}
