-- ============================================================================
-- Admission Desk — demo seed (DEMO DATA ONLY)
-- Run after supabase/schema.sql. Idempotent: re-running does nothing.
--
-- Every row here is clearly fake demo data (names "ডেমো শিক্ষার্থী",
-- phones 0100000000x, demo officer names). NO real person, phone number,
-- email or lead from DataBrandix is in this file. Delete the demo rows
-- (is_demo = true) after the real CSV import.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Demo leads (8)
-- ---------------------------------------------------------------------------
insert into public.leads
  (id, name, mobile, mobile_digits, email, program, program_level, stage, source,
   campus, temperature, owner_name, last_contact_at, next_followup_at,
   re_enquiry_count, is_demo)
values
  ('10000000-0000-4000-8000-000000000001', 'ডেমো শিক্ষার্থী ১', '01000000001', '01000000001', '', 'BSc CSE', 'Undergrad', 'hot_call', 'facebook', 'mohakhali', 'hot', 'ডেমো অফিসার', now() - interval '1 day', now(), 0, true),
  ('10000000-0000-4000-8000-000000000002', 'ডেমো শিক্ষার্থী ২', '01000000002', '01000000002', '', 'BBA', 'Undergrad', 'new_lead', 'web', 'panthapath', 'warm', '', null, now() + interval '1 day', 0, true),
  ('10000000-0000-4000-8000-000000000003', 'ডেমো শিক্ষার্থী ৩', '01000000003', '01000000003', '', 'BSc EEE', 'Undergrad', 'in_contact', 'referral', 'mohakhali', 'warm', 'ডেমো অফিসার', now() - interval '2 days', now() - interval '2 days', 0, true),
  ('10000000-0000-4000-8000-000000000004', 'ডেমো শিক্ষার্থী ৪', '01000000004', '01000000004', '', 'MBA', 'Postgrad', 'visit_scheduled', 'web', 'uttara', 'warm', 'ডেমো অফিসার', now() - interval '1 day', now() + interval '2 days', 0, true),
  ('10000000-0000-4000-8000-000000000005', 'ডেমো শিক্ষার্থী ৫', '01000000005', '01000000005', '', 'LLB', 'Undergrad', 'visited', 'facebook', 'mohakhali', 'cold', 'ডেমো অফিসার', now() - interval '3 days', now() + interval '3 days', 1, true),
  ('10000000-0000-4000-8000-000000000006', 'ডেমো শিক্ষার্থী ৬', '01000000006', '01000000006', '', 'BSc Textile', 'Undergrad', 'admitted', 'web', 'mohakhali', 'warm', 'ডেমো অফিসার', now() - interval '5 days', null, 0, true),
  ('10000000-0000-4000-8000-000000000007', 'ডেমো শিক্ষার্থী ৭', '01000000007', '01000000007', '', 'BSc ME', 'Undergrad', 'rejected_lost', 'phone', 'panthapath', 'cold', 'ডেমো অফিসার', now() - interval '10 days', null, 0, true),
  ('10000000-0000-4000-8000-000000000008', 'ডেমো শিক্ষার্থী ৮', '01000000008', '01000000008', '', 'MSc CS', 'Postgrad', 'new_lead', 'facebook', 'mohakhali', 'hot', '', null, now(), 0, true)
on conflict (id) do nothing;

update public.leads set lost_reason = 'Chose another university'
where id = '10000000-0000-4000-8000-000000000007';

-- ---------------------------------------------------------------------------
-- Demo lead notes
-- ---------------------------------------------------------------------------
insert into public.lead_notes (id, lead_id, author_name, kind, body, outcome)
values
  ('10000000-0000-4000-8000-000000000101', '10000000-0000-4000-8000-000000000001', 'ডেমো অফিসার', 'call', 'ডেমো কল — CSE ফি জানতে চেয়েছেন।', 'connected'),
  ('10000000-0000-4000-8000-000000000102', '10000000-0000-4000-8000-000000000003', 'ডেমো অফিসার', 'call', 'ডেমো কল — ফলো-আপে কথা হয়নি।', 'not_reachable'),
  ('10000000-0000-4000-8000-000000000103', '10000000-0000-4000-8000-000000000005', 'ডেমো অফিসার', 'visit', 'ডেমো ভিজিট — ক্যাম্পাস ঘুরে দেখেছেন।', 'visited'),
  ('10000000-0000-4000-8000-000000000104', '10000000-0000-4000-8000-000000000006', 'ডেমো অফিসার', 'system', 'ডেমো — ভর্তি সম্পন্ন হয়েছে।', 'admitted')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Demo visits
-- ---------------------------------------------------------------------------
insert into public.visits
  (id, lead_id, lead_name, campus, scheduled_for, status, assigned_officer_name, followup_responsible, notes)
values
  ('10000000-0000-4000-8000-000000000201', '10000000-0000-4000-8000-000000000004', 'ডেমো শিক্ষার্থী ৪', 'uttara', now() + interval '1 day', 'upcoming', 'ডেমো অফিসার', 'ডেমো অফিসার', 'ডেমো ভিজিট'),
  ('10000000-0000-4000-8000-000000000202', '10000000-0000-4000-8000-000000000005', 'ডেমো শিক্ষার্থী ৫', 'mohakhali', now() - interval '3 days', 'visited', 'ডেমো অফিসার', 'ডেমো অফিসার', 'ডেমো ভিজিট সম্পন্ন'),
  ('10000000-0000-4000-8000-000000000203', '10000000-0000-4000-8000-000000000001', 'ডেমো শিক্ষার্থী ১', 'mohakhali', now() - interval '1 day', 'no_show', 'ডেমো অফিসার', 'ডেমো অফিসার', 'ডেমো — আসেননি')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Demo seat bookings + admissions + handovers + referrers
-- ---------------------------------------------------------------------------
insert into public.seat_bookings
  (id, lead_id, lead_name, program, target_amount, paid_amount, status, policy, booked_by)
values
  ('10000000-0000-4000-8000-000000000301', '10000000-0000-4000-8000-000000000004', 'ডেমো শিক্ষার্থী ৪', 'MBA', 12500, 1000, 'waiting', 'Main', 'ডেমো অফিসার'),
  ('10000000-0000-4000-8000-000000000302', '10000000-0000-4000-8000-000000000001', 'ডেমো শিক্ষার্থী ১', 'BSc CSE', 12500, 500, 'waiting', 'Main', 'ডেমো অফিসার')
on conflict (id) do nothing;

insert into public.admissions
  (id, lead_id, student_name, su_id, program, fee, type, referred_by, admitted_on, followup_by)
values
  ('10000000-0000-4000-8000-000000000401', '10000000-0000-4000-8000-000000000006', 'ডেমো শিক্ষার্থী ৬', 'DEMO-0001', 'BSc Textile', 12500, 'fresh', '', current_date - 5, 'ডেমো অফিসার'),
  ('10000000-0000-4000-8000-000000000402', null, 'ডেমো শিক্ষার্থী ৯', 'DEMO-0002', 'BBA', 12500, 'referral', 'ডেমো রেফারার ১', current_date - 2, 'ডেমো অফিসার')
on conflict (id) do nothing;

insert into public.handovers
  (id, lead_id, lead_name, program, from_officer, to_officer_name, status)
values
  ('10000000-0000-4000-8000-000000000501', '10000000-0000-4000-8000-000000000002', 'ডেমো শিক্ষার্থী ২', 'BBA', 'ডেমো অফিসার ২', 'ডেমো অফিসার', 'to_call')
on conflict (id) do nothing;

insert into public.referrers (id, name, phone, type, su_id, added_by)
values
  ('10000000-0000-4000-8000-000000000601', 'ডেমো রেফারার ১', '01000000011', 'running_student', 'DEMO-R-001', 'ডেমো অফিসার'),
  ('10000000-0000-4000-8000-000000000602', 'ডেমো রেফারার ২', '01000000012', 'ex_student', 'DEMO-R-002', 'ডেমো অফিসার'),
  ('10000000-0000-4000-8000-000000000603', 'ডেমো রেফারার ৩', '01000000013', 'staff', '', 'ডেমো অফিসার')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Demo HR: leaves, shifts, attendance, holidays, appreciations, applications
-- ---------------------------------------------------------------------------
insert into public.leaves
  (id, user_name, leave_type, start_date, end_date, days, reason, status, is_preapproved)
values
  ('10000000-0000-4000-8000-000000000701', 'ডেমো অফিসার', 'sick', current_date, current_date, 1, 'ডেমো ছুটি — জ্বর', 'approved', false),
  ('10000000-0000-4000-8000-000000000702', 'ডেমো অফিসার ২', 'casual', current_date + 4, current_date + 5, 2, 'ডেমো ছুটি — পারিবারিক কাজ', 'pending', false),
  ('10000000-0000-4000-8000-000000000703', 'ডেমো অফিসার', 'sick', current_date - 30, current_date - 27, 4, 'ডেমো ছুটি', 'approved', true)
on conflict (id) do nothing;

insert into public.shifts (id, user_name, shift_date, shift_type, start_time, end_time)
values
  ('10000000-0000-4000-8000-000000000801', 'ডেমো অফিসার', current_date - 1, 'Admission Regular', '10:00', '18:30'),
  ('10000000-0000-4000-8000-000000000802', 'ডেমো অফিসার', current_date, 'Sick', null, null),
  ('10000000-0000-4000-8000-000000000803', 'ডেমো অফিসার', current_date + 1, 'Admission Morning', '09:00', '17:30'),
  ('10000000-0000-4000-8000-000000000804', 'ডেমো অফিসার ২', current_date, 'Admission Regular', '10:00', '18:30'),
  ('10000000-0000-4000-8000-000000000805', 'ডেমো অফিসার ২', current_date + 1, 'Admission Regular', '10:00', '18:30')
on conflict (id) do nothing;

insert into public.attendance (id, user_name, att_date, status, hours_clocked, late_minutes)
values
  ('10000000-0000-4000-8000-000000000901', 'ডেমো অফিসার', current_date - 2, 'present', 8.5, 0),
  ('10000000-0000-4000-8000-000000000902', 'ডেমো অফিসার', current_date - 1, 'late', 8.0, 25),
  ('10000000-0000-4000-8000-000000000903', 'ডেমো অফিসার', current_date, 'on_leave', null, 0),
  ('10000000-0000-4000-8000-000000000904', 'ডেমো অফিসার ২', current_date - 1, 'present', 8.5, 0),
  ('10000000-0000-4000-8000-000000000905', 'ডেমো অফিসার ২', current_date, 'present', 8.5, 0)
on conflict (id) do nothing;

insert into public.holidays (id, name, holiday_date)
values
  ('10000000-0000-4000-8000-000000000a01', 'বিজয় দিবস', '2026-12-16'),
  ('10000000-0000-4000-8000-000000000a02', 'বড়দিন', '2026-12-25'),
  ('10000000-0000-4000-8000-000000000a03', 'ইংরেজি নববর্ষ', '2027-01-01')
on conflict (id) do nothing;

insert into public.appreciations (id, user_name, kind, message)
values
  ('10000000-0000-4000-8000-000000000b01', 'ডেমো অফিসার', '1st Years Working Anniversary', 'ডেমো — এক বছর পূর্তিতে অভিনন্দন।'),
  ('10000000-0000-4000-8000-000000000b02', 'ডেমো অফিসার ২', 'Welcome as Regular Employee', 'ডেমো — স্থায়ী কর্মী হিসেবে স্বাগতম।')
on conflict (id) do nothing;

insert into public.hr_applications (id, user_name, kind, details, sent_to, status)
values
  ('10000000-0000-4000-8000-000000000c01', 'ডেমো অফিসার', 'late_waiver', 'ডেমো — ১২ দিনের দেরির ছাড়ের আবেদন।', 'ডেমো কোঅর্ডিনেটর', 'approved')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Demo work: projects, tasks, timelogs, tickets, events, notices, KB
-- ---------------------------------------------------------------------------
insert into public.projects (id, code, name, department, category, status, priority, progress, deadline)
values
  ('10000000-0000-4000-8000-000000000d01', 'DEMO-P-001', 'ডেমো প্রজেক্ট — সাপ্তাহিক ভর্তি রিভিউ', 'SU Admission', 'Internal Meeting', 'in_progress', 'high', 40, null),
  ('10000000-0000-4000-8000-000000000d02', 'DEMO-P-002', 'ডেমো প্রজেক্ট — ভর্তি উন্নয়ন', 'SU Development', 'Development', 'in_progress', 'medium', 65, '2026-12-31'),
  ('10000000-0000-4000-8000-000000000d03', 'DEMO-P-003', 'ডেমো প্রজেক্ট — ডেটা ব্যবস্থাপনা', 'SU Admission', 'Data Management', 'in_progress', 'medium', 80, '2027-02-01')
on conflict (id) do nothing;

insert into public.tasks
  (id, code, title, project_id, project_name, assigned_to_name, assigned_by, status, priority, due_date, estimated_hours, hours_logged)
values
  ('10000000-0000-4000-8000-000000000e01', 'DEMO-T-001', 'ডেমো টাস্ক — লিড ফলো-আপ তালিকা তৈরি', '10000000-0000-4000-8000-000000000d01', 'ডেমো প্রজেক্ট — সাপ্তাহিক ভর্তি রিভিউ', 'ডেমো অফিসার', 'ডেমো কোঅর্ডিনেটর', 'completed', 'high', current_date - 2, 4, 4),
  ('10000000-0000-4000-8000-000000000e02', 'DEMO-T-002', 'ডেমো টাস্ক — ভর্তি রিপোর্ট তৈরি', '10000000-0000-4000-8000-000000000d02', 'ডেমো প্রজেক্ট — ভর্তি উন্নয়ন', 'ডেমো অফিসার ২', 'ডেমো কোঅর্ডিনেটর', 'in_progress', 'medium', current_date + 3, 6, 2),
  ('10000000-0000-4000-8000-000000000e03', 'DEMO-T-003', 'ডেমো টাস্ক — নোটিশ বোর্ড আপডেট', '10000000-0000-4000-8000-000000000d01', 'ডেমো প্রজেক্ট — সাপ্তাহিক ভর্তি রিভিউ', 'ডেমো অফিসার', 'ডেমো কোঅর্ডিনেটর', 'todo', 'low', current_date + 5, 2, 0),
  ('10000000-0000-4000-8000-000000000e04', 'DEMO-T-004', 'ডেমো টাস্ক — রেফারার তালিকা যাচাই', '10000000-0000-4000-8000-000000000d03', 'ডেমো প্রজেক্ট — ডেটা ব্যবস্থাপনা', 'ডেমো অফিসার ২', 'ডেমো কোঅর্ডিনেটর', 'review', 'medium', current_date + 1, 3, 3)
on conflict (id) do nothing;

insert into public.timelogs (id, user_name, task_id, task_title, project_name, start_at, end_at, hours)
values
  ('10000000-0000-4000-8000-000000000f01', 'ডেমো অফিসার', '10000000-0000-4000-8000-000000000e01', 'ডেমো টাস্ক — লিড ফলো-আপ তালিকা তৈরি', 'ডেমো প্রজেক্ট — সাপ্তাহিক ভর্তি রিভিউ', now() - interval '2 days 8 hours', now() - interval '2 days 4 hours', 4),
  ('10000000-0000-4000-8000-000000000f02', 'ডেমো অফিসার ২', '10000000-0000-4000-8000-000000000e02', 'ডেমো টাস্ক — ভর্তি রিপোর্ট তৈরি', 'ডেমো প্রজেক্ট — ভর্তি উন্নয়ন', now() - interval '1 day 6 hours', now() - interval '1 day 4 hours', 2)
on conflict (id) do nothing;

insert into public.tickets (id, title, description, status, priority, channel, type, assigned_to)
values
  ('10000000-0000-4000-8000-000000001001', 'ডেমো টিকিট — কল সিস্টেমে একদিকে শব্দ শোনা যাচ্ছে না', 'ডেমো সমস্যার বিবরণ।', 'open', 'high', 'Phone', 'Technical', 'ডেমো অফিসার'),
  ('10000000-0000-4000-8000-000000001002', 'ডেমো টিকিট — ERP থেকে স্বয়ংক্রিয় লগআউট', 'ডেমো সমস্যার বিবরণ।', 'pending', 'medium', 'Web', 'Technical', 'ডেমো অফিসার ২')
on conflict (id) do nothing;

insert into public.events (id, title, event_date, start_time, end_time, location, status)
values
  ('10000000-0000-4000-8000-000000001101', 'ডেমো ইভেন্ট — ভর্তি দল প্রশিক্ষণ', current_date + 7, '10:00', '12:00', 'Green Road Campus', 'upcoming'),
  ('10000000-0000-4000-8000-000000001102', 'ডেমো ইভেন্ট — সাপ্তাহিক রিভিউ মিটিং', current_date + 2, '16:00', '17:00', 'Mohakhali Campus', 'upcoming')
on conflict (id) do nothing;

insert into public.notices (id, title, body, category, is_urgent, published_at)
values
  ('10000000-0000-4000-8000-000000001201', 'ডেমো নোটিশ — বিজয় দিবসের ছুটি', 'ডেমো নোটিশের বিবরণ — ১৬ ডিসেম্বর ছুটি থাকবে।', 'Leave', false, now() - interval '8 days'),
  ('10000000-0000-4000-8000-000000001202', 'ডেমো নোটিশ — উপস্থিতি ও দৈনিক রিপোর্ট', 'ডেমো নোটিশের বিবরণ — উপস্থিতি ও দৈনিক রিপোর্ট জমা দিতে হবে।', 'General', true, now() - interval '5 days'),
  ('10000000-0000-4000-8000-000000001203', 'ডেমো নোটিশ — ভর্তি অফিসার প্রশিক্ষণ', 'ডেমো নোটিশের বিবরণ — প্রশিক্ষণের তারিখ পরে জানানো হবে।', 'Training', false, now() - interval '3 days'),
  ('10000000-0000-4000-8000-000000001204', 'ডেমো নোটিশ — KPI লক্ষ্য ও ইনসেনটিভ', 'ডেমো নোটিশের বিবরণ — এ মাসের KPI লক্ষ্য।', 'KPI & Incentive', false, now() - interval '1 day')
on conflict (id) do nothing;

insert into public.kb_categories (id, name)
values
  ('10000000-0000-4000-8000-000000001301', 'SU Admission Policy'),
  ('10000000-0000-4000-8000-000000001302', 'Counselling'),
  ('10000000-0000-4000-8000-000000001303', 'Tele Counselling'),
  ('10000000-0000-4000-8000-000000001304', 'SU Admission Guidelines'),
  ('10000000-0000-4000-8000-000000001305', 'SOP')
on conflict (id) do nothing;

insert into public.kb_articles (id, category_id, category_name, title, body)
values
  ('10000000-0000-4000-8000-000000001401', '10000000-0000-4000-8000-000000001301', 'SU Admission Policy', 'ডেমো নিবন্ধ — ভর্তি নীতিমালা সংক্ষেপ', 'ডেমো নিবন্ধের বিষয়বস্তু — ভর্তি নীতিমালার মূল পয়েন্টগুলো এখানে থাকবে।'),
  ('10000000-0000-4000-8000-000000001402', '10000000-0000-4000-8000-000000001302', 'Counselling', 'ডেমো নিবন্ধ — কাউন্সেলিং স্ক্রিপ্ট', 'ডেমো নিবন্ধের বিষয়বস্তু — শিক্ষার্থীকে কীভাবে বোঝাতে হবে।'),
  ('10000000-0000-4000-8000-000000001403', '10000000-0000-4000-8000-000000001303', 'Tele Counselling', 'ডেমো নিবন্ধ — টেলি কাউন্সেলিং নির্দেশনা', 'ডেমো নিবন্ধের বিষয়বস্তু — ফোনে কথা বলার নিয়ম।'),
  ('10000000-0000-4000-8000-000000001404', '10000000-0000-4000-8000-000000001304', 'SU Admission Guidelines', 'ডেমো নিবন্ধ — ভর্তি প্রক্রিয়ার ধাপ', 'ডেমো নিবন্ধের বিষয়বস্তু — ধাপে ধাপে ভর্তি প্রক্রিয়া।'),
  ('10000000-0000-4000-8000-000000001405', '10000000-0000-4000-8000-000000001305', 'SOP', 'ডেমো নিবন্ধ — লিড ফলো-আপ SOP', 'ডেমো নিবন্ধের বিষয়বস্তু — ফলো-আপের মানদণ্ড।'),
  ('10000000-0000-4000-8000-000000001406', '10000000-0000-4000-8000-000000001301', 'SU Admission Policy', 'ডেমো নিবন্ধ — ওয়েভার ও পলিসি', 'ডেমো নিবন্ধের বিষয়বস্তু — ওয়েভার নীতিমালা।')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Demo assets, messages, policies, jobs, Zoom meetings
-- ---------------------------------------------------------------------------
insert into public.assets (id, name, asset_type, serial, status, given_to, given_at)
values
  ('10000000-0000-4000-8000-000000001501', 'ডেমো কোম্পানি সিম', 'Company Sim', 'DEMO-SIM-001', 'lent', 'ডেমো অফিসার', now() - interval '30 days'),
  ('10000000-0000-4000-8000-000000001502', 'ডেমো মোবাইল ফোন', 'Mobile Phone', 'DEMO-IMEI-001', 'lent', 'ডেমো অফিসার', now() - interval '30 days')
on conflict (id) do nothing;

insert into public.conversations (id, kind, name, last_message, last_at)
values
  ('10000000-0000-4000-8000-000000001601', 'private', 'ডেমো সহকর্মী', 'ডেমো বার্তা — ছুটির বিষয়ে।', now() - interval '1 day'),
  ('10000000-0000-4000-8000-000000001602', 'group', 'ডেমো ভর্তি দল', 'ডেমো বার্তা — আজকের টার্গেট।', now() - interval '2 hours'),
  ('10000000-0000-4000-8000-000000001603', 'channel', 'ডেমো নোটিশ চ্যানেল', 'ডেমো বার্তা — নতুন নোটিশ।', now() - interval '3 days')
on conflict (id) do nothing;

insert into public.messages (id, conversation_id, sender_name, body)
values
  ('10000000-0000-4000-8000-000000001701', '10000000-0000-4000-8000-000000001601', 'ডেমো সহকর্মী', 'ডেমো বার্তা — ছুটির বিষয়ে জানতে চাই।'),
  ('10000000-0000-4000-8000-000000001702', '10000000-0000-4000-8000-000000001601', 'ডেমো অফিসার', 'ডেমো উত্তর — ছুটি অনুমোদিত হয়েছে।'),
  ('10000000-0000-4000-8000-000000001703', '10000000-0000-4000-8000-000000001602', 'ডেমো কোঅর্ডিনেটর', 'ডেমো বার্তা — আজকের টার্গেট সবাই দেখে নিন।'),
  ('10000000-0000-4000-8000-000000001704', '10000000-0000-4000-8000-000000001603', 'ডেমো কোঅর্ডিনেটর', 'ডেমো বার্তা — নতুন নোটিশ প্রকাশিত হয়েছে।')
on conflict (id) do nothing;

insert into public.policies (id, title, body, departments, published_at)
values
  ('10000000-0000-4000-8000-000000001801', 'ডেমো পলিসি — HR নীতিমালা', 'ডেমো পলিসির বিষয়বস্তু — ছুটি, উপস্থিতি ও আচরণবিধি।', 'All', now() - interval '60 days'),
  ('10000000-0000-4000-8000-000000001802', 'ডেমো পলিসি — ভর্তি নীতিমালা', 'ডেমো পলিসির বিষয়বস্তু — ভর্তি প্রক্রিয়ার নিয়ম।', 'SU Admission', now() - interval '30 days')
on conflict (id) do nothing;

insert into public.jobs (id, title, department, job_type, location, experience, salary_note, status)
values
  ('10000000-0000-4000-8000-000000001901', 'ডেমো পদ — জুনিয়র এক্সিকিউটিভ, ডিজিটাল মার্কেটিং', 'Marketing', 'Full time', 'Dhaka', '0–1 বছর', 'আলোচনা সাপেক্ষে', 'open'),
  ('10000000-0000-4000-8000-000000001902', 'ডেমো পদ — অ্যাডমিশন অফিসার', 'SU Admission', 'Full time', 'Dhaka', '0–2 বছর', 'আলোচনা সাপেক্ষে', 'open')
on conflict (id) do nothing;

insert into public.zoom_meetings (id, meeting_id, title, host, start_at, end_at, status, attendees)
values
  ('10000000-0000-4000-8000-000000001a01', 'DEMO-000000001', 'ডেমো মিটিং — ভর্তি দল প্রশিক্ষণ', 'ডেমো কোঅর্ডিনেটর', now() + interval '2 days', now() + interval '2 days 1 hour', 'upcoming', 11),
  ('10000000-0000-4000-8000-000000001a02', 'DEMO-000000002', 'ডেমো মিটিং — সাপ্তাহিক রিভিউ', 'ডেমো কোঅর্ডিনেটর', now() - interval '5 days', now() - interval '5 days 1 hour', 'finished', 8)
on conflict (id) do nothing;
