-- Employees directory addition (2026-12-31).
--
-- Adds Jannatul Azad Refat (DBX72532), Social Media Assistant,
-- reporting to MD Younus. BOSS sent the details on 2026-12-31 01:36,
-- correcting an earlier "Nobel" name — Nobel is NOT added.
--
-- Department defaults to 'SU Admission' like the other 17 rows;
-- BOSS did not specify a department for this row.
--
-- This is a DIRECTORY row, not a login — like the other 17, she has
-- NO auth account and must register herself through the app; the
-- Super Admin then approves her.
--
-- Re-runnable via ON CONFLICT (email) DO NOTHING.

insert into public.employees
  (employee_code, full_name, email, designation, department, reporting_to, databrandix_id, status, profile_id)
values
  ('00018', 'Jannatul Azad Refat', 'work.databrandix14@gmail.com', 'Social Media Assistant', 'SU Admission', 'MD Younus', 'DBX72532', 'Active', null)
on conflict (email) do nothing;
