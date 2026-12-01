-- migrate:up

-- ---------------------------------------------------------------------------
-- Attendance before the system (SKILL.md sections 9, 12 and 20, decision 0521)
--
-- How many DCC Sundays and Cell Group meetings a person attended before their attendance
-- was recorded here, each None, 1, 2, 3 or "4 or more" (stored as 0 to 4), set by the
-- Admin or a Network Admin with a reason. A person's DCC and Cell stages count it with
-- the attendance recorded here.
--
-- Append-only: a change is a new row, and the row a period reads is the latest one whose
-- `effective_week` begins on or before the period's last day. `effective_week` is the
-- Monday of the earliest week still open when the row was saved, so no closed week, and so
-- no closed month, ever reads a row written after it closed (owner, "open months only",
-- and "A" on closed weeks, 2026-12-02). Nothing is updated or deleted, so the history of
-- who set what, when and why stays on the table as well as in the audit log.
--
-- `replaces_records` names the records already merged into this one when a count was saved
-- on it: that count replaces the counts they carried (owner, "A" on merged pairs,
-- 2026-12-02). A record merged in later is not named, so its count is still compared, and a
-- merged pair otherwise reads the larger of each record's own count.
--
-- Two church-wide settings go with it: whether counts may be set at all
-- (`before_system_open`, closed and reopened by the Admin), and who may change a count
-- already set (`before_system_changes_by`). Additive: a new table, and two seeded setting
-- rows with the check widened to name them. No existing row is rewritten and no effective
-- date is set, so this is not backdating (section 5).
-- ---------------------------------------------------------------------------

CREATE TABLE attendance_before_system (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id       uuid NOT NULL REFERENCES persons(id),
  dcc_count       smallint NOT NULL,
  cell_count      smallint NOT NULL,
  effective_week  date NOT NULL,
  replaces_records uuid[] NOT NULL DEFAULT '{}',
  reason          text NOT NULL,
  set_by          uuid NOT NULL REFERENCES accounts(id),
  set_at          timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT attendance_before_system_dcc_count CHECK (dcc_count BETWEEN 0 AND 4),
  CONSTRAINT attendance_before_system_cell_count CHECK (cell_count BETWEEN 0 AND 4),
  -- A week begins on Monday (decision 0054).
  CONSTRAINT attendance_before_system_week_is_monday
    CHECK (EXTRACT(ISODOW FROM effective_week) = 1),
  -- `~ '\S'` with `IS NOT NULL` beside it, as on the Growth tables (migration 0018).
  CONSTRAINT attendance_before_system_has_reason CHECK (reason IS NOT NULL AND reason ~ '\S')
);

CREATE INDEX attendance_before_system_by_person
  ON attendance_before_system (person_id, set_at DESC);

CREATE FUNCTION refuse_change_to_attendance_before_system() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION
    'attendance_before_system is append-only: a count is changed by saving a new one '
    '(SKILL.md section 9, decision 0521)'
    USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER attendance_before_system_append_only
  BEFORE UPDATE OR DELETE ON attendance_before_system
  FOR EACH ROW EXECUTE FUNCTION refuse_change_to_attendance_before_system();

-- A stored month is cleared by what can move it (section 20, decision 0320). A new row
-- moves the month its effective week begins in and every later one. That week is open when
-- the row is written, so its month is too, and no stored month is ever moved by it in
-- practice; the trigger is here so the guarantee rests on the database rather than on that
-- reasoning.
CREATE FUNCTION report_months_move_before_system() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM report_months_move_from(NEW.effective_week);
  RETURN NULL;
END
$$;

CREATE TRIGGER report_months_attendance_before_system
  AFTER INSERT ON attendance_before_system
  FOR EACH ROW EXECUTE FUNCTION report_months_move_before_system();

ALTER TABLE settings DROP CONSTRAINT settings_key_is_known;

ALTER TABLE settings ADD CONSTRAINT settings_key_is_known
  CHECK (key IN ('cell_attention_months', 'initial_encoding_open', 'dcc_calendar_start',
                 'record_verse', 'before_system_open', 'before_system_changes_by'));

-- Open, and both the Admin and Network Admins change a count, as the owner approved the
-- Settings screen on 2026-12-01. Seeded by a system action, so `updated_by` is null.
INSERT INTO settings (key, value, updated_by) VALUES
  ('before_system_open', 'true'::jsonb, NULL),
  ('before_system_changes_by', '"ADMIN_AND_NETWORK_ADMINS"'::jsonb, NULL);

-- migrate:down:refuse-if-populated attendance_before_system

-- A count is history, a statement of somebody's attendance before the system with its reason,
-- so reverting is refused once one is saved, as it is for the Growth tables (migration 0018).

ALTER TABLE settings DISABLE TRIGGER settings_no_delete;
DELETE FROM settings WHERE key IN ('before_system_open', 'before_system_changes_by');
ALTER TABLE settings ENABLE TRIGGER settings_no_delete;

ALTER TABLE settings DROP CONSTRAINT settings_key_is_known;

ALTER TABLE settings ADD CONSTRAINT settings_key_is_known
  CHECK (key IN ('cell_attention_months', 'initial_encoding_open', 'dcc_calendar_start',
                 'record_verse'));

DROP TRIGGER report_months_attendance_before_system ON attendance_before_system;
DROP FUNCTION report_months_move_before_system();
DROP TRIGGER attendance_before_system_append_only ON attendance_before_system;
DROP TABLE attendance_before_system;
DROP FUNCTION refuse_change_to_attendance_before_system();
