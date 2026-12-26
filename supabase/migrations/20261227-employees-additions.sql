-- Employees directory additions (2026-12-27).
--
-- Adds 3 people BOSS sent on 2026-12-27 00:03 (DataBrandix employee
-- list paste): Abdur Rob Shohag, Nourin Osman (both Sr. Education
-- Counselor (Telecom), reporting to MD Younus) and MD Younus (Team
-- Lead, Telecommunication, reporting to Md. Mehedy Hasan). Email
-- attribution confirmed by BOSS the same night: Shohag =
-- suadm.data18@gmail.com, Nourin = suadm.data12@gmail.com.
--
-- Also backfills BOSS's own databrandix_id (DBX72504), which the
-- original seed left null.
--
-- These are DIRECTORY rows, not logins — like the original 14, the 3
-- new people have NO auth accounts and must register themselves
-- through the app; the Super Admin then approves them.
--
-- Re-runnable via ON CONFLICT (email) DO NOTHING; the UPDATE is a
-- no-op once the id is set.

insert into public.employees
  (employee_code, full_name, email, designation, department, reporting_to, databrandix_id, status, profile_id)
values
  ('00015', 'Abdur Rob Shohag', 'suadm.data18@gmail.com', 'Sr. Education Counselor (Telecom)', 'SU Admission', 'MD Younus', 'DBX72514', 'Active', null),
  ('00016', 'Nourin Osman', 'suadm.data12@gmail.com', 'Sr. Education Counselor (Telecom)', 'SU Admission', 'MD Younus', 'DBX72522', 'Active', null),
  ('00017', 'MD Younus', 'su.databrandix02@gmail.com', 'Team Lead, Telecommunication', 'SU Admission', 'Md. Mehedy Hasan', 'DBX72505', 'Active', null)
on conflict (email) do nothing;

update public.employees
  set databrandix_id = 'DBX72504'
  where employee_code = '00001' and databrandix_id is null;
