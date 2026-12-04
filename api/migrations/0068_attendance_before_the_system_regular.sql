-- migrate:up

-- Attendance before the system gains a top choice of Regular (decision 0522, owner
-- 2026-12-04). A count was 0 to 4, where 4 read "4 or more" and counted as 4, so a count
-- alone reached 4th Timer at most and never the Regular a Life Class registration asks
-- for. It is now 0 to 5: 4 reads "4th Timer" and counts as 4, and 5 reads "Regular" and
-- counts as 5, which Section 12's ladder makes Regular by itself.
--
-- No row is rewritten. A count already saved as 4 keeps counting as 4, the stage it has
-- always given; reading it as 5 would raise stages for weeks already reported, which is a
-- backdated change nobody made (Section 7). An administrator who means Regular saves the
-- count again, with a reason, from the earliest week still open.

ALTER TABLE attendance_before_system DROP CONSTRAINT attendance_before_system_dcc_count;
ALTER TABLE attendance_before_system DROP CONSTRAINT attendance_before_system_cell_count;

ALTER TABLE attendance_before_system
  ADD CONSTRAINT attendance_before_system_dcc_count CHECK (dcc_count BETWEEN 0 AND 5);
ALTER TABLE attendance_before_system
  ADD CONSTRAINT attendance_before_system_cell_count CHECK (cell_count BETWEEN 0 AND 5);

-- migrate:down

-- Restoring 0 to 4 fails while any row holds a 5, which is the refusal wanted: a saved
-- Regular is history, and narrowing the check cannot say what it should become.

ALTER TABLE attendance_before_system DROP CONSTRAINT attendance_before_system_dcc_count;
ALTER TABLE attendance_before_system DROP CONSTRAINT attendance_before_system_cell_count;

ALTER TABLE attendance_before_system
  ADD CONSTRAINT attendance_before_system_dcc_count CHECK (dcc_count BETWEEN 0 AND 4);
ALTER TABLE attendance_before_system
  ADD CONSTRAINT attendance_before_system_cell_count CHECK (cell_count BETWEEN 0 AND 4);
