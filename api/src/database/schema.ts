/**
 * The database as the query builder sees it.
 *
 * Hand-written, and deliberately so: `migrations/` is the source of truth for the
 * schema, this file is the type view of it, and the two are kept in step by the
 * schema tests in `test/database/`. Nothing here creates, alters or drops
 * anything.
 */
import type { ColumnType, Generated, GeneratedAlways } from 'kysely';

export type Sex = 'MALE' | 'FEMALE';
export type CivilStatus = 'SINGLE' | 'MARRIED' | 'WIDOWED';
export type NetworkName = 'MENS' | 'WOMENS';
export type LifecycleState = 'CURRENT' | 'ARCHIVED';
export type ArchiveReason =
  | 'NO_LONGER_IN_CURRENT_NETWORK'
  | 'RECORD_CREATED_IN_ERROR'
  | 'OTHER'
  // Migration 0032 (decision 0397); NO_LONGER_IN_CURRENT_NETWORK is given for no new archive.
  | 'WORKING_AWAY'
  | 'STUDYING_AWAY'
  | 'MOVED_AWAY'
  | 'ATTENDS_ANOTHER_CHURCH'
  | 'PASSED_AWAY';
export type AccountStatus = 'PENDING_ACTIVATION' | 'ACTIVE' | 'DISABLED';
export type AccountRole = 'SENIOR_PASTOR' | 'ADMIN' | 'NETWORK_ADMIN' | 'LEADER' | 'REGISTRAR';
export type AccountTokenPurpose = 'PASSWORD_RESET' | 'ACTIVATION' | 'EMAIL_CHANGE';
export type ScopeTypeValue = 'OWN_SUBTREE' | 'SUBTREE_EXCL_SELF' | 'NETWORK' | 'WHOLE_CHURCH';

/** Written by the database default, never sent by the application. */
type ServerTimestamp = ColumnType<Date, Date | string | undefined, Date | string>;

/**
 * A `jsonb` column's value. Null is not a member: a nullable jsonb column is
 * written `Json | null`, so the type says which columns may be absent.
 */
export type Json = string | number | boolean | Json[] | { [key: string]: Json | null };

export interface PersonsTable {
  id: Generated<string>;
  member_id: Generated<string>;
  /** Bishop, Pastora (decision 0271). Display only, never compared. */
  title: string | null;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  birth_date: ColumnType<string | null, string | null, string | null>;
  sex: Sex;
  civil_status: CivilStatus;
  mobile_number: string | null;
  mobile_number_normalized: string | null;
  /** The names folded for the people search; the database writes these (migration 0021). */
  search_first_name: GeneratedAlways<string>;
  search_last_name: GeneratedAlways<string>;
  search_full_name: GeneratedAlways<string>;
  merged_into_id: string | null;
  /** When, by which Admin account and why this record was merged away (migration 0033). */
  merged_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
  merged_by: string | null;
  merge_reason: string | null;
  created_at: ServerTimestamp;
  updated_at: ServerTimestamp;
}

export interface PersonLifecycleTable {
  id: Generated<string>;
  person_id: string;
  state: LifecycleState;
  reason: ArchiveReason | null;
  note: string | null;
  actor_id: string | null;
  started_at: ColumnType<Date, Date | string, Date | string>;
  ended_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
}

export interface NetworkAssignmentsTable {
  id: Generated<string>;
  person_id: string;
  network: NetworkName;
  reason: string | null;
  actor_id: string | null;
  started_at: ColumnType<Date, Date | string, Date | string>;
  ended_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
}

export interface PastoralAssignmentsTable {
  id: Generated<string>;
  person_id: string;
  /** Null only for a Network root leader (SKILL.md section 5, Network roots). */
  leader_id: string | null;
  /**
   * The root seat for a Network, non-null on exactly the rows whose `leader_id`
   * is null (migration 0008). A partial unique index over it is what makes
   * section 5's "exactly one root leader" per Network enforced rather than
   * asserted, and a constraint trigger checks it against the person's own Network
   * so the seat cannot be claimed dishonestly.
   */
  root_network: NetworkName | null;
  started_at: ColumnType<Date, Date | string, Date | string>;
  ended_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
}

export interface AccountsTable {
  id: Generated<string>;
  person_id: string;
  email: string;
  email_normalized: string;
  password_hash: string | null;
  status: Generated<AccountStatus>;
  sessions_revoked_at: Date | null;
  last_login_at: Date | null;
  /**
   * Full view (section 7, decision 0323): without it a Leader account holds no
   * `reports.view_subtree` and no Training or Conquest capability. Set only by an
   * account holding `roles.manage`.
   */
  full_view: Generated<boolean>;
  /**
   * Approves Cells (section 7, decision 0352): with it a Leader account holds
   * `cell.approve_leadership` over its own branch, excluding itself. Set only by an
   * account holding `roles.manage`.
   */
  approves_cells: Generated<boolean>;
  /**
   * Moves people (sections 5 and 7, decision 0356): with it a Leader account holds
   * `people.manage_pastoral_assignment` over its own subtree. Set only by an account holding
   * `roles.manage`, and only with Full view.
   */
  moves_people: Generated<boolean>;
  coordinates_life_class: Generated<boolean>;
  /** SOL 1 Coordinator (decision 0514): one tick per level, offered only with Full view. */
  coordinates_sol_1: Generated<boolean>;
  /** SOL 2 Coordinator (decision 0516), as SOL 1's is. */
  coordinates_sol_2: Generated<boolean>;
  /** SOL 3 Coordinator (decision 0517), as SOL 2's is. */
  coordinates_sol_3: Generated<boolean>;
  /**
   * Sign-in takes it or the email address (section 6, decision 0337). Lowercase letters
   * and numbers, unique; both are database constraints. Set only by its holder.
   */
  username: string | null;
  created_at: ServerTimestamp;
  updated_at: ServerTimestamp;
}

export interface AccountRolesTable {
  id: Generated<string>;
  account_id: string;
  role: AccountRole;
  /**
   * One of the two Senior Pastor slots (SKILL.md section 7). Required where the
   * role is SENIOR_PASTOR and null otherwise; a partial unique index over it is
   * what caps the role at the two Persons section 4 names.
   */
  senior_pastor_slot: number | null;
  granted_by: string | null;
  granted_at: ServerTimestamp;
  revoked_at: Date | null;
}

export interface CapabilityGrantsTable {
  id: Generated<string>;
  account_id: string;
  capability: string;
  scope_type: ScopeTypeValue;
  scope_network: NetworkName | null;
  read_only: Generated<boolean>;
  /** Required. A grant explains itself (SKILL.md section 7). */
  reason: string;
  /** Required. An explicit grant is always issued by an Admin. */
  granted_by: string;
  granted_at: ServerTimestamp;
  revoked_at: Date | null;
}

export interface RefreshTokensTable {
  id: Generated<string>;
  account_id: string;
  token_hash: string;
  device_label: string | null;
  replaced_by_id: string | null;
  /**
   * Written by the application, never left to the column default. It is compared
   * against `accounts.sessions_revoked_at` and against a JWT's `iat`, both of
   * which the application stamps, and the database's clock is a different one.
   * Required on insert so the compiler holds that at every path.
   */
  issued_at: ColumnType<Date, Date, Date>;
  expires_at: ColumnType<Date, Date | string, Date | string>;
  last_used_at: Date | null;
  revoked_at: Date | null;
  /**
   * When a browser session stops being renewable if nobody has used it; null for a
   * session begun in the installed app (decision 0435).
   */
  idle_expires_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
  /**
   * When the session stops being renewable however often it is used: thirty days after
   * its sign-in, seven for an `ADMIN` or `SENIOR_PASTOR` account (decision 0450). Carried
   * unchanged to every replacement; `expires_at` never passes it. Null on a row that was
   * no longer renewable when the column was added, or one an API process older than the
   * column wrote after it; a rotation gives such a row one.
   */
  session_ends_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
}

/**
 * The second sign-in step of an `ADMIN` or `SENIOR_PASTOR` account (SKILL.md section 6,
 * decision 0302). The secret is AES-256-GCM ciphertext under `SECOND_STEP_KEY`, never
 * the secret itself.
 */
export interface SecondStepsTable {
  id: Generated<string>;
  account_id: string;
  secret_ciphertext: string;
  /** Kysely reads `bigint` as a string; see `SecondStepService`. */
  last_used_step: ColumnType<string | null, number | null, number | null>;
  /** Stamped by the application, like every instant compared against a token. */
  set_up_at: ColumnType<Date, Date, Date>;
  revoked_at: Date | null;
}

export interface SecondStepRecoveryCodesTable {
  id: Generated<string>;
  second_step_id: string;
  code_hash: string;
  used_at: Date | null;
}

/**
 * Wrong passwords for one email address or username as typed, and the pause they start
 * (SKILL.md section 6, decision 0413). Transient: removed on a correct password, on a
 * completed reset, and a day after it was last touched.
 */
export interface SignInPausesTable {
  /** `email:<normalized address>` or `username:<lowercase name>`. */
  identifier: string;
  failed_at: ColumnType<Date[], Date[] | undefined, Date[]>;
  paused_until: Date | null;
  /** Fifteen minutes after a completed reset, when that browser's sign-in works anyway. */
  exempt_until: Date | null;
  /** The SHA-256 of the proof the reset answered with; only it opens the allowance. */
  exempt_proof_hash: string | null;
  updated_at: ColumnType<Date, Date | undefined, Date>;
}

/** When the Admin was emailed about a pause, for the daily caps (decisions 0413, 0441). */
export interface SignInPauseAlertsTable {
  account_id: string;
  sent_at: ColumnType<Date, Date | undefined, never>;
  /** A pause of a name after wrong passwords, or of an account's second step after wrong codes. */
  kind: ColumnType<
    'PASSWORD' | 'SECOND_STEP' | 'CURRENT_PASSWORD',
    'PASSWORD' | 'SECOND_STEP' | 'CURRENT_PASSWORD' | undefined,
    never
  >;
}

/**
 * An account holder's tick that they read the Privacy Notice (SKILL.md sections 6 and 24,
 * decision 0496). Append-only by trigger: a row is never changed or removed.
 */
export interface PrivacyNoticeAcknowledgmentsTable {
  account_id: string;
  /** The notice's "Last updated" date, `YYYY-MM-DD`. */
  notice_version: string;
  acknowledged_at: ColumnType<Date, Date | undefined, never>;
}

/**
 * The wrong second-step codes of one account in the last fifteen minutes, and the pause they
 * start at the tenth (section 6, decision 0441). Transient: removed by a right code, by a reset
 * of the step, and a day after it was last touched.
 */
export interface SecondStepPausesTable {
  account_id: string;
  failed_at: ColumnType<Date[], Date[] | undefined, Date[]>;
  paused_until: Date | null;
  updated_at: ColumnType<Date, Date | undefined, Date>;
}

export interface SecondStepChallengesTable {
  id: Generated<string>;
  account_id: string;
  token_hash: string;
  pending_secret_ciphertext: string | null;
  failed_attempts: Generated<number>;
  expires_at: ColumnType<Date, Date, Date>;
  used_at: Date | null;
  created_at: ServerTimestamp;
}

export interface AccountTokensTable {
  id: Generated<string>;
  account_id: string;
  purpose: AccountTokenPurpose;
  token_hash: string;
  expires_at: ColumnType<Date, Date | string, Date | string>;
  used_at: Date | null;
  created_at: ServerTimestamp;
  /** The address an `EMAIL_CHANGE` token sets, and only that purpose (decision 0415). */
  new_email: ColumnType<string | null, string | null | undefined, string | null>;
  new_email_normalized: ColumnType<string | null, string | null | undefined, string | null>;
}

/**
 * SKILL.md section 21 opens its list of auditable actions with "including", so
 * unlike the capability list in section 7 it is not a closed enumeration and is
 * deliberately not modelled as one. The column is `text` with a shape check; this
 * type carries the identifiers that exist today, so a typo is a compile error
 * while an addition stays a one-line change rather than an amendment.
 */
export type AuditAction =
  | 'person.created'
  | 'person.updated'
  // Section 21's "Person archive" and "Person restore", the archive entry carrying the
  // account-access decision whichever was chosen (section 6, decision 0397).
  | 'person.archived'
  | 'person.restored'
  // Section 21's "Person merge", targeting the absorbed record (decision 0408).
  | 'person.merged'
  | 'pastoral_assignment.transferred'
  | 'network.changed'
  | 'sex.corrected'
  | 'effective_date.backdated'
  | 'setting.changed'
  // A count of attendance before the system set or changed, with its reason (decision 0521).
  | 'attendance_before_system.recorded'
  // Section 21 lists "Account creation/activation/disablement" and "Role/permission
  // changes" as separate auditable actions, so each is a separate entry rather than
  // one describing a provisioning request: a reader searching for role grants must
  // find that entry whether it arose from provisioning or from a later change.
  | 'account.created'
  | 'account.activated'
  | 'account.activation_resent'
  // A reset link sent to an account in use by an administrator (decision 0393), to the
  // account's own address. Targets the account; the reset itself is `password.reset`.
  | 'account.password_reset_sent'
  | 'account.email_corrected'
  | 'account.email_changed'
  | 'account.email_replaced'
  // Disabled and re-enabled by an administrator (decision 0307); section 21's
  // "disablement" and "Account reactivation". Each targets the account.
  | 'account.disabled'
  | 'account.reactivated'
  // Full view ticked or cleared (section 7, decision 0323), with its previous and new
  // value, by an administrator. Targets the account.
  | 'account.full_view_changed'
  // Approves Cells ticked or cleared (section 7, decision 0352), with its previous and
  // new value, by an administrator. Targets the account.
  | 'account.approves_cells_changed'
  // Moves people ticked or cleared (sections 5 and 7, decision 0356), with its previous and
  // new value, by an administrator. Targets the account.
  | 'account.moves_people_changed'
  | 'account.coordinates_life_class_changed'
  // SOL 1 Coordinator ticked or cleared (decision 0514), as the Life Class one is.
  | 'account.coordinates_sol_1_changed'
  // SOL 2 Coordinator ticked or cleared (decision 0516), as the SOL 1 one is.
  | 'account.coordinates_sol_2_changed'
  // SOL 3 Coordinator ticked or cleared (decision 0517), as the SOL 2 one is.
  | 'account.coordinates_sol_3_changed'
  // A username set or changed by its holder, with the old and the new (decision 0337).
  // Targets the account.
  | 'account.username_set'
  // Section 21 lists "Second sign-in step set up or reset, and a recovery code used".
  // Each targets the account.
  | 'second_step.set_up'
  | 'second_step.reset'
  | 'second_step.recovery_code_used'
  // Section 21 lists a church-wide people search (decision 0303). It targets the
  // searching account; the noun is the directory the search reached.
  | 'directory.searched'
  | 'equipping_class.clash_checked'
  // Section 21 lists a duplicate check that shows a Person outside the searcher's scope
  // (decision 0304), targeting the searching account.
  | 'directory.matched'
  // `password.reset`, not `account.password_reset`: section 21's convention is
  // `<noun>.<past-tense verb>`, and "password_reset" is a noun phrase. The noun is
  // the thing the action happened to.
  | 'password.reset'
  // Sign-in for an account's address or username paused after ten wrong passwords
  // (decision 0413). A system action: nobody signed in caused it. Targets the account.
  | 'sign_in.paused'
  | 'current_password.paused'
  | 'second_step.paused'
  // The holder changing it while signed in (decision 0351).
  | 'password.changed'
  | 'role.granted'
  // Section 21's convention, `<noun>.<past-tense verb>`. Two entries rather than
  // one, on the same reasoning as the account pair above: creating a Cell and
  // opening the leadership assignment that makes somebody a current Cell Leader
  // (section 11) are separately auditable facts, and a reader searching for who
  // began leading a Cell must find that entry whether it arose from the
  // initial-encoding path or from an approval.
  | 'cell.created'
  // **All three leadership actions target the Cell** (section 21, settled 2026-08-31).
  // Section 7 resolves an audit entry's scope through its target and resolves a
  // leadership through the Cell's leader as of the period, falling back to its last
  // leader once the Cell is closed. `opened` named the person until then, so the three
  // did not agree and nothing had decided that they should not.
  //
  // `cell_leadership.account_pending` below carries the same noun and is outside the
  // rule: section 21 lists it separately, and what is pending is a provisioning step on
  // a Person (section 6), so it names that Person.
  // Section 21 lists "DCC event removed from the calendar, with reason" and names
  // no counterpart for creating one, because its list opens with "including".
  // Generating the calendar is an act somebody scheduled that changes what every
  // month's N is measured against, so it is audited on the same footing as removing
  // a Sunday — one entry per event, targeting the event's own date, which is what
  // section 9 makes the identity of an event.
  | 'dcc_event.created'
  // Section 21 lists "Attendance submission on behalf" and "Attendance corrections"
  // and lists no ordinary first submission, so these are the two that exist. A
  // submission a leader makes for their own checklist writes no entry: it is the
  // record itself, and `dcc_attendance` is append-only and carries its actor.
  //
  // **Both target the Person**, on the reasoning that settled the Cell leadership
  // trio above. Section 7 resolves an audit entry's scope through its target, a
  // Person resolves through their pastoral position, and section 7 says in terms
  // that a DCC event "resolves through nothing" -- so an entry targeting the event
  // would be readable by nobody's scope.
  | 'dcc_attendance.submitted_on_behalf'
  | 'dcc_attendance.corrected'
  // Section 28's four, each targeting the Person the record is about (section 21).
  | 'suynl_lesson.confirmed'
  | 'suynl_lesson.corrected'
  | 'training_graduation.confirmed'
  | 'training_graduation.corrected'
  | 'encounter_season.created'
  | 'encounter_season.changed'
  // Section 29's five (decision 0499). A registration and an enrollment target the Person
  // they are about, as section 21 resolves an entry's scope through its target; a class
  // targets itself, being about nobody in particular.
  | 'equipping_registration.created'
  | 'equipping_registration.cancelled'
  | 'equipping_class.created'
  | 'equipping_class.teacher_named'
  | 'equipping_class.corrected'
  | 'equipping_class.cancelled'
  | 'equipping_class.guide_named'
  | 'equipping_class.guide_removed'
  | 'equipping_enrollment.guide_changed'
  | 'equipping_lesson.recorded'
  | 'equipping_lesson.corrected'
  | 'equipping_make_up.recorded'
  | 'equipping_items.brought'
  | 'equipping_items.unticked'
  | 'equipping_quiz.set'
  | 'equipping_quiz.try_recorded'
  | 'equipping_book.recorded'
  | 'equipping_enrollment.created'
  | 'equipping_enrollment.ended'
  | 'equipping_enrollment.reopened'
  | 'equipping_encounter_enrollment.created'
  | 'equipping_encounter_attendance.recorded'
  | 'equipping_class.checked'
  | 'equipping_final_grade.posted'
  | 'equipping_final_grade.passed_later'
  | 'equipping_final_grade.changed'
  // The Cell counterpart of the pair above, on the same reading of section 21: it
  // lists "Attendance submission on behalf" without naming a domain, and lists no
  // ordinary first submission — which is the record itself. `cell_attendance` rather
  // than `cell_meeting`, so the two domains carry one noun for one concept, and
  // because what section 21 is auditing is somebody recording attendance for people
  // who are not their own.
  //
  // **It targets the Cell**, unlike its DCC twin, which targets the Person (section 21,
  // decision 0189). Section 7 resolves an entry's scope through its target and resolves a
  // Cell meeting through the Cell's leader; the DCC twin names a Person because a DCC
  // event "is church-wide and resolves through nothing". Same rule, different targets,
  // because the two domains hang their attendance off different things.
  //
  // *Section 21 said "Both target the Person" until 2026-09-03, giving the DCC reason as
  // the general one. This entry diverged from that sentence the day it was written, and
  // the rule that reconciles them lived here rather than in the specification — which
  // `CLAUDE.md` calls unfinished work. It is now section 21's, and this comment cites it
  // rather than carrying it.*
  | 'cell_attendance.submitted_on_behalf'
  // Section 21's "Attendance corrections", the Cell half. **Written whoever the
  // actor is**, unlike the pair above: a first submission by the meeting's own
  // leader writes no entry because the record is the entry, and a correction is a
  // change to a record that already stood — so the audit log is the only place the
  // *fact of the change* lives, `cell_meetings` carrying one mutable version and
  // `cell_attendance` carrying only the successor's own actor.
  //
  // Targets the Cell, with its `submitted_on_behalf` twin and for that entry's
  // reason: section 7 resolves an entry through its target, and a Cell meeting
  // resolves through the Cell.
  | 'cell_attendance.corrected'
  // Amending a month that has already closed (section 13, decision 0182). **Its own
  // action rather than a field on the entries above**, because a first submission writes
  // no audit entry at all — only one made on behalf does — so an amendment that records a
  // meeting nobody had reported would leave a closed month rewritten with nothing in the
  // log. Section 13 requires it audited, and the entry has to exist whatever the
  // submission underneath it was.
  //
  // Targets the Cell, on the reasoning that settled the pair above (section 21,
  // 2026-08-31): section 7 resolves an entry through its target, and a Cell meeting
  // resolves through the Cell.
  | 'cell_attendance.amended'
  // Section 21 names both by hand: "Cell meeting rescheduled" and "Cell meeting declared
  // Not Held, with reason". Two actions rather than one `cell_meeting.status_changed`,
  // because a reader looking for meetings that moved and a reader looking for meetings
  // that did not happen are asking different questions, and section 21's own list draws
  // the line there.
  //
  // Both target the **Cell**, on the reasoning that settled the attendance pair above
  // (section 21, 2026-09-03): section 7 resolves an entry through its target, and a Cell
  // meeting resolves through the Cell.
  | 'cell_meeting.rescheduled'
  | 'cell_meeting.not_held'
  | 'cell_meeting.status_corrected'
  | 'cell_meeting.facilitator_recorded'
  // The DCC half, targeting the Person for the reason its twins do: a DCC event is
  // church-wide and resolves through nothing, so the Person is what a reader can
  // resolve an entry against (sections 9 and 21, decision 0189).
  | 'dcc_attendance.amended'
  | 'cell_leadership.opened'
  // Section 21 lists this as an action in its own right: "Cell leadership assignment
  // left with account provisioning pending". It names a state rather than an actor,
  // and every Cell created outside an approval is in it until somebody provisions
  // the account (section 6, section 7).
  | 'cell_leadership.account_pending'
  // Section 21 names three: "Cell membership added, moved, or ended". Three actions
  // rather than the two an earlier version had, and a move is **one** entry rather
  // than an ending plus an opening — section 21 asks for one entry per action
  // performed, and a move is one action. Its `before` names the Cell left and its
  // `after` the Cell joined, so a reader searching for moves has something to search
  // on and a reader asking who left a Cell finds it against that Cell.
  //
  // `added` rather than `opened`, matching section 21's own noun.
  | 'cell_membership.added'
  | 'cell_membership.moved'
  | 'cell_membership.ended'
  // Section 10 requires a category change and a schedule change to be audited, and
  // section 7 governs both with one capability. Two actions rather than one, because
  // section 21 asks for one entry per action performed and these are different facts
  // with different effective dates — a category change takes effect the day it is
  // made, a schedule change at the start of the following month.
  //
  // `cell_category` and `cell_schedule` rather than `cell`, matching
  // `cell_membership` above: the noun is the thing that changed, so a reader asking
  // when a Cell last moved its meeting day has something to search on.
  | 'cell_category.changed'
  | 'cell_schedule.changed'
  // Section 21 lists "Cell closure with reason". One entry for the closure itself,
  // and the membership entries above carry the dispersals — a dispersal *is* a move
  // and leaving somebody unassigned *is* an ending, so a reader searching for either
  // must find them whichever operation performed them.
  | 'cell.closed'
  // Section 21 lists "Cell leadership opened, ended, or changed, carrying the
  // outgoing and the incoming leader where each exists — a reader asking who led a
  // Cell before a handover must find it here".
  //
  // **An earlier version of this comment argued a closure needed no such entry**,
  // because the ending "is not a separate decision, and its date is the closure's".
  // That is the argument the membership pair above rejects, and section 21 makes no
  // exception for leadership. A closure writes one with a null incoming leader.
  //
  // *Two earlier claims about this are withdrawn.* It said "the opened half arrives with
  // the handover workflow" — `cell_leadership.opened` is above, predates it, and is
  // written by direct creation. And it said the null incoming leader "is what
  // distinguishes a closure from a handover in the log", which stopped being true the
  // moment a handover got an action of its own: a handover writes neither of these, it
  // is one action and writes `changed`, below. What a closure's entry is distinguished
  // *from* is nothing — it is the only writer of this action.
  | 'cell_leadership.ended'
  // A handover, which is one action rather than an ending beside an opening: section
  // 10 has the outgoing assignment end and the incoming one open "at the same
  // instant", in one statement, so a log splitting them would report two events at one
  // timestamp and leave a reader to pair them. The entry carries both leaders, which
  // is what section 21 asks of it.
  | 'cell_leadership.changed'
  // Section 21 names three request actions, all under one noun: "Cell leadership
  // request submitted / approved / declined, with the kind" (and the reason, for a
  // decline).
  //
  // **Section 21's first line said "Cell leadership requested" and was amended rather
  // than transliterated.** Read literally it gives `cell_leadership.requested`, which
  // would put one workflow's three actions under two nouns — and a reader asking how a
  // leader was developed, which is exactly what section 10 calls the retained decline
  // record, would have to know both to find the whole of it. The convention is
  // `<noun>.<past-tense verb>` and the noun is the thing the action happened to: a
  // request is submitted, approved and declined, whereas no leadership exists yet to be
  // "requested" and none at all is touched by a decline. Section 21's list opens with
  // "including", so rewording one bullet is a wording change rather than a rule change
  // — and it is the amendment rather than a comment here that keeps the two agreeing.
  //
  // `approved` arrived with the approval endpoint rather than ahead of it, on the rule
  // this comment previously stated as a promise: a member of a closed union that
  // nothing writes is the shape this repository has already removed once, from
  // `PRECONDITION_CODES`.
  | 'cell_leadership_request.submitted'
  | 'cell_leadership_request.approved'
  | 'cell_leadership_request.declined';

export interface AuditLogTable {
  id: Generated<string>;
  /** Null only for a system action (SKILL.md section 21). */
  actor_id: string | null;
  action: AuditAction;
  target_type: string;
  /**
   * `text` rather than `uuid`, and required. Not every target is identified by a
   * UUID: `settings` is keyed by `key` (SKILL.md section 7), and a setting change
   * is on section 21's list of auditable actions.
   */
  target_id: string;
  before: Json | null;
  after: Json | null;
  reason: string | null;
  /** Groups the per-record entries of one bulk import (SKILL.md section 2). */
  batch_id: string | null;
  occurred_at: ServerTimestamp;
}

export type CellState = 'ACTIVE' | 'CLOSED';
// Youngest to oldest, the order every screen shows; J12 Kids since decision 0431.
export type CellCategory = 'J12_KIDS' | 'YOUTH' | 'YOUNG_PRO' | 'COUPLE';
export type CellClosureReason =
  | 'MERGED_INTO_ANOTHER_CELL'
  | 'LEADER_STEPPED_DOWN'
  | 'LEADER_MOVED_AWAY'
  | 'LEADER_LEFT_THE_CHURCH'
  | 'LEADER_PASSED_AWAY'
  | 'MEMBERS_STOPPED_ATTENDING'
  /** Kept on Cells closed before decision 0355; no new closure gives it. */
  | 'MEMBERS_DISPERSED'
  | 'CREATED_IN_ERROR'
  | 'OTHER';
export type CellRequestKind = 'NEW_CELL' | 'HANDOVER';
export type CellRequestState = 'PENDING' | 'APPROVED' | 'DECLINED';
export type CellDeclineReason =
  | 'LEADER_DEVELOPMENT_CONTINUING'
  | 'TIMING_DEFERRED'
  | 'DUPLICATE_REQUEST'
  | 'SUBMITTED_IN_ERROR'
  | 'OTHER';

/**
 * ISO 8601 day number: 1 is Monday, 7 is Sunday, matching `EXTRACT(ISODOW ...)`
 * and the Monday week boundary of SKILL.md section 20. Not a union of literals:
 * the value is arithmetic against a calendar, and a check constraint holds the
 * range in the database.
 */
export type IsoDayOfWeek = number;

/**
 * Leader, category and schedule are deliberately not columns here. Each carries
 * history the specification guarantees and lives in its own effective-dated table
 * (SKILL.md section 10, section 26).
 */
export interface CellsTable {
  id: Generated<string>;
  cell_id: Generated<string>;
  state: Generated<CellState>;
  /** The closure's effective date, and the date its leadership and memberships ended on. */
  closed_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
  closure_reason: CellClosureReason | null;
  /** Required where the reason is `OTHER`, and forbidden where there is no reason. */
  closure_note: string | null;
  /**
   * The closed Cell this one resumes, where it is a restart (decision 0264).
   *
   * Set by approval from the request's `restart_of_cell_id` and never afterwards. At
   * most one Cell may name any given ancestor, so the chain runs backwards and never
   * branches.
   */
  restarted_from_cell_id: string | null;
  created_at: ServerTimestamp;
}

export interface CellCategoriesTable {
  id: Generated<string>;
  cell_id: string;
  category: CellCategory;
  actor_id: string | null;
  started_at: ColumnType<Date, Date | string, Date | string>;
  ended_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
}

/**
 * `id` and `actor_id` are beyond the shape section 10 first gave, and were added
 * to it in the same change as migration 0009: every other effective-dated table
 * here has a primary key, and section 10 says a schedule change is audited as a
 * category change is.
 */
export interface CellSchedulesTable {
  id: Generated<string>;
  cell_id: string;
  day_of_week: IsoDayOfWeek;
  /** Wall-clock time in Asia/Manila (section 20), with no offset of its own. */
  time_of_day: string;
  actor_id: string | null;
  started_at: ColumnType<Date, Date | string, Date | string>;
  ended_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
}

export interface CellLeadershipsTable {
  id: Generated<string>;
  person_id: string;
  cell_id: string;
  started_at: ColumnType<Date, Date | string, Date | string>;
  ended_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
}

export interface CellMembershipsTable {
  id: Generated<string>;
  person_id: string;
  cell_id: string;
  /** Section 10's optional "source/reason"; free text, explaining an ordinary move. */
  reason: string | null;
  /**
   * No `actor_id`. Section 10 puts the actor in the audit entry rather than on the
   * row, and `pastoral_assignments` -- the closest analogue here -- does the same.
   */
  started_at: ColumnType<Date, Date | string, Date | string>;
  ended_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
}

/**
 * One table, two kinds (SKILL.md section 10, Creating a Cell). `kind` decides
 * which columns are required, and `cell_id` is the one column meaning something
 * different in each: for a handover it names the Cell at request, and for a
 * creation nothing names it until approval mints it.
 *
 * `requested_by` and `decided_by` are accounts, as every actor column here is.
 * The prohibition on naming yourself therefore cannot be a check constraint --
 * `prospective_leader_id` is a Person -- and is a domain check in `cells`.
 */
export interface CellLeadershipRequestsTable {
  id: Generated<string>;
  kind: CellRequestKind;
  prospective_leader_id: string;
  requested_by: string;
  /** Required where the kind is `NEW_CELL`, and absent on a handover. */
  category: CellCategory | null;
  day_of_week: IsoDayOfWeek | null;
  time_of_day: string | null;
  state: Generated<CellRequestState>;
  decline_reason: CellDeclineReason | null;
  /** Required where the decline reason is `OTHER`. */
  note: string | null;
  decided_by: string | null;
  /** Required for a handover; null on a new Cell until approval sets it. */
  cell_id: string | null;
  /** The closed Cell a `NEW_CELL` request asks to resume, where it is one (decision 0264). */
  restart_of_cell_id: string | null;
  /**
   * The category and day of the Cell a handover or a restart names, as they stood when
   * the request was sent (decision 0346). Null on a plain new-Cell request, and on one
   * sent before migration 0026; never rewritten.
   */
  named_cell_category: CellCategory | null;
  named_cell_day_of_week: IsoDayOfWeek | null;
  requested_at: ServerTimestamp;
  decided_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
}

/** The three members a new-Cell request names (section 10, decision 0353). Never changed. */
export interface CellLeadershipRequestMembersTable {
  request_id: string;
  person_id: string;
}

export type IdempotencyState = 'IN_FLIGHT' | 'COMPLETED';

export interface IdempotencyKeysTable {
  key: string;
  account_id: string;
  request_fingerprint: string;
  state: IdempotencyState;
  response_status: number | null;
  response_body: Json | null;
  /**
   * Identifies one claim on this key. A takeover under the lease mints a new one,
   * so a request that has lost the key matches nothing rather than acting on the
   * claim that replaced it (SKILL.md section 22).
   */
  claim_id: Generated<string>;
  /**
   * When this attempt was claimed, which bounds how long it may sit unfinished
   * (SKILL.md section 22). Distinct from `expires_at`, which is how long the
   * response is retained: one bounds an attempt, the other keeps an answer.
   */
  claimed_at: ServerTimestamp;
  created_at: ServerTimestamp;
  expires_at: ColumnType<Date, Date | string, Date | string>;
}

/**
 * The key set is fixed by SKILL.md section 7, not open. A check constraint holds
 * the same two names in the database.
 */
export type SettingKey =
  | 'cell_attention_months'
  | 'initial_encoding_open'
  /**
   * The first Sunday the DCC calendar covers (section 9). Seeded null and set
   * once by the generation command's first run; an Admin may move it afterwards.
   */
  | 'dcc_calendar_start'
  /** The verse under Record's welcome, `{ text, reference }`, both null for none (decision 0425). */
  | 'record_verse'
  /** Whether a count of attendance before the system may be set (decision 0521). */
  | 'before_system_open'
  /** Who changes a count already set: `ADMIN` or `ADMIN_AND_NETWORK_ADMINS` (decision 0521). */
  | 'before_system_changes_by';

export interface SettingsTable {
  key: SettingKey;
  value: Json;
  /** Null only for the system action that seeds the defaults (section 7). */
  updated_by: string | null;
  updated_at: ServerTimestamp;
}

/**
 * Attendance before the system (SKILL.md sections 9 and 12, decision 0521), migration 0067.
 * Append-only: a change is a new row, and a period reads the latest row whose
 * `effective_week` begins on or before its last day.
 */
export interface AttendanceBeforeSystemTable {
  id: Generated<string>;
  person_id: string;
  /** DCC Sundays before the system, 0 to 5, where 5 is "Regular" (decision 0522). */
  dcc_count: number;
  /** Cell Group meetings before the system, 0 to 5, where 5 is "Regular" (decision 0522). */
  cell_count: number;
  /** The Monday of the earliest week open when the row was saved (decision 0521). */
  effective_week: string;
  /** The records merged into this one when it was saved, whose counts it replaces (decision 0521). */
  replaces_records: Generated<string[]>;
  reason: string;
  set_by: string;
  set_at: ServerTimestamp;
}

/**
 * Attendance (SKILL.md sections 9, 12, 13 and 14), migration 0011.
 *
 * **Every date-only column is `string`, and that is the section 22 rule rather than
 * a convenience.** A meeting date, an event date and a reporting month are Manila
 * calendar days; the driver is configured to hand back OID 1082 as the server's raw
 * `YYYY-MM-DD` text rather than as an instant, precisely so a day never becomes a
 * timestamp on the way through. `birth_date` above is the same type for the same
 * reason.
 */
export type CellMeetingStatus = 'HELD' | 'RESCHEDULED' | 'NOT_HELD';

/**
 * Section 13 fixes this list and says why: reasons editable at runtime make
 * reporting incomparable across periods. Adding one is an amendment to the
 * specification, a migration, and a change here.
 */
export type CellMeetingNotHeldReason =
  | 'LEADER_UNAVAILABLE'
  | 'WEATHER_OR_CALAMITY'
  | 'HOLIDAY_OR_CHURCH_EVENT'
  | 'NO_MEMBERS_AVAILABLE'
  | 'OTHER';

/** A Manila calendar day, as the server renders it. Never an instant (section 22). */
type DateOnly = ColumnType<string, string, string>;

export interface DccEventsTable {
  id: Generated<string>;
  event_date: DateOnly;
  removed_at: Date | null;
  removed_by: string | null;
  removal_reason: string | null;
  created_at: ServerTimestamp;
}

export interface DccAttendanceTable {
  id: Generated<string>;
  dcc_event_id: string;
  person_id: string;
  present: boolean;
  /**
   * The person's direct pastoral leader as of the event date, fixed (section 9).
   * Null only for a Network root, who has none; the service refuses a Person with
   * no open assignment rather than writing null for them, because the two states
   * are different and only the first is a root.
   */
  responsible_leader_id: string | null;
  recorded_by: string;
  recorded_at: ServerTimestamp;
  superseded_at: Date | null;
  /** The row that replaced this one, not an actor (section 9). */
  superseded_by: string | null;
  correction_reason: string | null;
  version: Generated<number>;
}

export interface CellMeetingsTable {
  id: Generated<string>;
  cell_id: string;
  /** The identity, with `cell_id` (ruling of 2026-08-31). */
  scheduled_date: DateOnly;
  scheduled_time: string;
  /** Derived from `scheduled_date` and checked by the database, not trusted. */
  week_starting: DateOnly;
  reporting_month: DateOnly;
  status: CellMeetingStatus;
  actual_date: DateOnly | null;
  actual_time: string | null;
  not_held_reason: CellMeetingNotHeldReason | null;
  not_held_note: string | null;
  /** Null means the responsible leader ran it, which is the ordinary case. */
  facilitated_by: string | null;
  /** Frozen at first write and never re-resolved (rulings of 2026-08-31). */
  responsible_leader_id: string;
  submitted_by: string | null;
  submitted_at: Date | null;
  /** The unit a Cell submission compares (section 14). */
  version: Generated<number>;
  created_at: ServerTimestamp;
}

export interface CellAttendanceTable {
  id: Generated<string>;
  cell_meeting_id: string;
  person_id: string;
  present: boolean;
  recorded_by: string;
  recorded_at: ServerTimestamp;
  superseded_at: Date | null;
  superseded_by: string | null;
  correction_reason: string | null;
  /** Guards a correction to one person's record, not a submission (section 14). */
  version: Generated<number>;
}

export interface CellMeetingChangesTable {
  id: Generated<string>;
  cell_meeting_id: string;
  from_status: CellMeetingStatus;
  to_status: CellMeetingStatus;
  from_date: DateOnly | null;
  from_time: string | null;
  to_date: DateOnly | null;
  to_time: string | null;
  reason: CellMeetingNotHeldReason | null;
  note: string | null;
  actor_id: string;
  occurred_at: ServerTimestamp;
}

export type TrainingProgram = 'ENCOUNTER' | 'LIFE_CLASS' | 'SOL_1' | 'SOL_2' | 'SOL_3';
export type ConquestGoal = 'WIN_3' | 'OPEN_A_CELL' | 'COMPLETION_OF_12' | 'RAISE_12_LEADERS';

/**
 * What every Growth record carries (SKILL.md sections 27 and 28).
 *
 * The three tables differ in what they are about and agree on everything else:
 * whose statement it is, which account filed it, and the correction that
 * superseded it. `confirmed_by` is null only for a Network root, and for a
 * graduation the school filed (decision 0509); a root has no
 * pastoral leader to confirm for them; the three correction columns are set
 * together or not at all, which the database enforces rather than this type.
 */
interface GrowthStatement {
  id: Generated<string>;
  person_id: string;
  confirmed_by: string | null;
  recorded_by: string;
  confirmed_at: ServerTimestamp;
  superseded_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
  corrected_by: string | null;
  correction_reason: string | null;
}

export interface SuynlLessonsTable extends GrowthStatement {
  /** 1 to 10. The day the tick carries is `confirmed_at` in Manila, never a stated date. */
  lesson: number;
}

export interface TrainingGraduationsTable extends GrowthStatement {
  program: TrainingProgram;
  /** Null where the leader does not know it (section 28). */
  graduated_on: DateOnly | null;
  /** Filed by the school, a posted pass or the Encounter attended (decision 0509). */
  from_school: Generated<boolean>;
}

export interface ConquestConfirmationsTable extends GrowthStatement {
  goal: ConquestGoal;
  /** Required: a confirmation of history nobody else holds says nothing undated. */
  reached_on: DateOnly;
}

/**
 * One Encounter season (section 28, decision 0296): the Men's and Women's weekends and the
 * LC Party before each, recorded by an administrator. Each party is at least five weeks
 * before its own weekend, a constraint in migration 0019.
 */
/** Section 29's levels (decisions 0499, 0514, 0516 and 0517): Life Class, then SOL 1 to 3. */
export type EquippingLevel = 'LIFE_CLASS' | 'SOL_1' | 'SOL_2' | 'SOL_3';

/** The record requirements a registration can be made despite (decision 0499, point 7). */
export type EquippingRequirement =
  | 'HAS_LEADER'
  | 'CELL_REGULAR'
  | 'DCC_REGULAR'
  | 'SUYNL_LESSONS_1_TO_4'
  // SOL 1's three (decision 0501, point 18; decision 0514).
  | 'LIFE_CLASS_PASSED'
  | 'WIN_3'
  | 'SOL_1_MANUAL'
  // SOL 2's three (decision 0501, point 18; decision 0516).
  | 'SOL_1_PASSED'
  | 'LEADS_A_CELL'
  | 'SOL_2_BOOK'
  // SOL 3's four (decision 0501, point 18; decision 0517).
  | 'SOL_2_PASSED'
  | 'TWELVE_DISCIPLES'
  | 'SOL_3_BOOK';

/** A class of one level in one term (section 29, migration 0050). Never deleted. */
export interface EquippingClassesTable {
  id: Generated<string>;
  level: EquippingLevel;
  term_year: number;
  term_number: number;
  name: string;
  /** ISO 8601: 1 is Monday, 7 is Sunday. */
  day_of_week: number;
  /** `HH:MM:SS`, as `pg` returns a `time`. */
  time_of_day: string;
  place: string | null;
  first_lesson_on: DateOnly;
  teacher_person_id: string | null;
  /** Life Class names its Encounter weekend; a SOL 1 class names none (migration 0060). */
  encounter_season_id: string | null;
  run_by: Generated<'CHURCH'>;
  created_by: string;
  created_at: ServerTimestamp;
  /** Cancelled while it had no students and no lesson saved (decision 0510); final. */
  cancelled_at: Date | null;
  cancelled_by: string | null;
  cancel_reason: string | null;
}

/** A person signed up for a level in a term (section 29, migration 0050). Never deleted. */
export interface EquippingRegistrationsTable {
  id: Generated<string>;
  person_id: string;
  level: EquippingLevel;
  term_year: number;
  term_number: number;
  bible_confirmed: boolean;
  manual_confirmed: boolean;
  unmet: Generated<EquippingRequirement[]>;
  exception_reason: string | null;
  note: string | null;
  registered_by: string;
  registered_at: ServerTimestamp;
  cancelled_at: Date | null;
  cancelled_by: string | null;
  cancel_reason: string | null;
}

/** A registration placed in a class (section 29, migration 0050). Ended, never deleted. */
export interface EquippingEnrollmentsTable {
  id: Generated<string>;
  registration_id: string;
  class_id: string;
  started_at: ServerTimestamp;
  started_by: string;
  ended_at: Date | null;
  ended_by: string | null;
  end_reason: 'MOVED' | 'WITHDRAWN' | 'ARCHIVED' | 'COMPLETED' | null;
  withdraw_note: string | null;
  /** The enrollment whose lessons 1 to 4 this one keeps, joining at Lesson 6 (decision 0512). */
  carried_from_enrollment_id: string | null;
}

/** A Person named a Guide of one class (section 29, decision 0501). */
export interface EquippingClassGuidesTable {
  id: Generated<string>;
  class_id: string;
  person_id: string;
  named_by: string;
  named_at: ServerTimestamp;
  removed_at: Date | null;
  removed_by: string | null;
}

/** A student's Guide in the class they are enrolled in (section 29, decision 0501). */
export interface EquippingGuideStudentsTable {
  id: Generated<string>;
  enrollment_id: string;
  guide_id: string;
  started_by: string;
  started_at: ServerTimestamp;
  ended_at: Date | null;
  ended_by: string | null;
  end_reason: 'SWAPPED' | 'GUIDE_REMOVED' | 'ENROLLMENT_ENDED' | null;
}

/** One recorded lesson of a class (section 29, decision 0503). Lesson 5 is the Encounter's. */
export interface EquippingLessonsTable {
  id: Generated<string>;
  class_id: string;
  lesson: number;
  held_on: DateOnly;
  recorded_by: string;
  recorded_at: ServerTimestamp;
  version: Generated<number>;
}

/** Whether a student came to a lesson; a correction closes the row and opens another. */
export interface EquippingMarksTable {
  id: Generated<string>;
  lesson_id: string;
  enrollment_id: string;
  came: boolean;
  recorded_by: string;
  recorded_at: ServerTimestamp;
  superseded_at: Date | null;
  superseded_by: string | null;
  correction_reason: string | null;
  /** SOL's memory verse and devotional, for a student who came; null otherwise (decision 0514). */
  verse: boolean | null;
  devotional: boolean | null;
}

/** A make-up of a missed lesson, recorded as M with its date (decision 0501, point 12). */
export interface EquippingMakeUpsTable {
  id: Generated<string>;
  lesson_id: string;
  enrollment_id: string;
  made_up_on: DateOnly;
  recorded_by: string;
  recorded_at: ServerTimestamp;
  superseded_at: Date | null;
  superseded_by: string | null;
  /** SOL's memory verse and devotional, ticked at the make-up; null on Life Class's (0514). */
  verse: boolean | null;
  devotional: boolean | null;
}

/** A SOL verse or devotional brought after its lesson (decision 0514, point 10). */
export interface EquippingItemsBroughtTable {
  id: Generated<string>;
  lesson_id: string;
  enrollment_id: string;
  item: 'VERSE' | 'DEVOTIONAL';
  brought_on: DateOnly;
  recorded_by: string;
  recorded_at: ServerTimestamp;
  superseded_at: Date | null;
  superseded_by: string | null;
}

/** A SOL class's quiz: its number of items (decision 0501, point 18). */
export interface EquippingQuizzesTable {
  class_id: string;
  items: number;
  set_by: string;
  set_at: ServerTimestamp;
}

/** One try's score, every score kept (decision 0501, point 18; owner, 2026-11-26). */
export interface EquippingQuizTriesTable {
  id: Generated<string>;
  enrollment_id: string;
  try: number;
  score: number;
  recorded_by: string;
  recorded_at: ServerTimestamp;
  superseded_at: Date | null;
  superseded_by: string | null;
}

/** Whether a SOL student read the book (decision 0501, point 18; owner, 2026-11-26). */
export interface EquippingBooksTable {
  id: Generated<string>;
  enrollment_id: string;
  read: boolean;
  recorded_by: string;
  recorded_at: ServerTimestamp;
  superseded_at: Date | null;
  superseded_by: string | null;
}

/** A class marked checked by its Coordinator, or by the Admin (decision 0508). */
export interface EquippingClassChecksTable {
  id: Generated<string>;
  class_id: string;
  checked_by: string;
  checker_person_id: string | null;
  by_admin: boolean;
  fingerprint: string;
  checked_at: ServerTimestamp;
}

/** A class posted by the Registrar, once (decision 0508). */
export interface EquippingClassPostingsTable {
  id: Generated<string>;
  class_id: string;
  check_id: string;
  posted_by: string;
  posted_at: ServerTimestamp;
}

/** Each student's grade as posted (decision 0508). */
export interface EquippingFinalGradesTable {
  id: Generated<string>;
  posting_id: string;
  enrollment_id: string;
  grade: 'PASSED' | 'NOT_PASSED' | 'NOT_YET';
  reason: string;
  lessons_kept: number;
  lessons_made_up: number;
  /** Posted *Not passed* as joining a later class at Lesson 6 (decisions 0508 and 0512). */
  joins_at_lesson_6: Generated<boolean>;
  passed_later_at: Date | null;
  passed_later_by: string | null;
}

/** A register sign as a grade change reads it (decision 0513). */
export type GradeChangeSign = 'CAME' | 'ABSENT' | 'MADE_UP' | 'BEFORE_JOINING';

/**
 * A lesson of a posted class changed by the Admin with a reason, and the grade worked out again
 * (decision 0513). Kept as written; the posted grade is never rewritten.
 */
export type GradeChangeItem = 'ATTENDANCE' | 'VERSE' | 'DEVOTIONAL' | 'QUIZ' | 'BOOK';

export interface EquippingGradeChangesTable {
  id: Generated<string>;
  seq: Generated<string>;
  final_grade_id: string;
  /**
   * What a change reaches (decision 0514, point 12): a lesson's attendance, as a Life Class change
   * always does, or for SOL a lesson's verse or devotional, a quiz try's score or *Book read*.
   */
  item: Generated<GradeChangeItem>;
  /** The lesson; none for a quiz try or the book. */
  lesson: number | null;
  /** Attendance only. */
  sign_before: GradeChangeSign | null;
  made_up_on_before: string | null;
  sign_after: Exclude<GradeChangeSign, 'BEFORE_JOINING'> | null;
  made_up_on_after: string | null;
  /** A verse or devotional, HANDED_IN or NOT_HANDED_IN; the book, READ or NOT_READ. */
  value_before: string | null;
  value_after: string | null;
  /** The day a verse or devotional was handed in, as it happened. */
  brought_on: string | null;
  /** A quiz try and its score before (none where it was never recorded) and after. */
  quiz_try: number | null;
  score_before: number | null;
  score_after: number | null;
  why: 'MADE_UP_AFTER_POSTING' | 'RECORDED_WRONGLY';
  details: string;
  grade_before: 'PASSED' | 'NOT_PASSED' | 'NOT_YET';
  reason_before: string;
  grade_after: 'PASSED' | 'NOT_PASSED' | 'NOT_YET';
  reason_after: string;
  lessons_kept_after: number;
  lessons_made_up_after: number;
  joins_at_lesson_6_after: boolean;
  /** What the grade before read the Encounter as, and what the change worked from (point 14). */
  encounter_before: 'CAME' | 'NOT_CAME' | null;
  encounter_after: 'CAME' | 'MISSED' | 'ENROLLED' | 'NONE' | null;
  /** What the change did to the graded enrollment (point 10). */
  enrollment_effect: 'ENDS' | 'REOPENS' | null;
  /** What the school's Life Class stands filed under after the change (decisions 0509, 0513). */
  life_class_filed_at: Date | null;
  life_class_weekend: Generated<boolean>;
  changed_by: string;
  changer_person_id: string | null;
  changed_at: ServerTimestamp;
}

/** A view: each posted grade as it stands now, the latest change of it included (decision 0513). */
export interface EquippingCurrentGradesView {
  final_grade_id: string;
  posting_id: string;
  enrollment_id: string;
  grade: 'PASSED' | 'NOT_PASSED' | 'NOT_YET';
  reason: string;
  lessons_kept: number;
  lessons_made_up: number;
  joins_at_lesson_6: boolean;
  passed_later_at: Date | null;
  changed_at: Date | null;
  life_class_filed_at: Date | null;
  life_class_weekend: boolean | null;
  changes: number;
}

/** A student enrolled in one season's Encounter weekend (decision 0507). */
export interface EquippingEncounterEnrollmentsTable {
  id: Generated<string>;
  enrollment_id: string;
  person_id: string;
  encounter_season_id: string;
  network: 'MENS' | 'WOMENS';
  enrolled_by: string;
  enrolled_at: ServerTimestamp;
}

/** Whether an enrolled student came to the Encounter; a correction is a new row (decision 0507). */
export interface EquippingEncounterAttendanceTable {
  id: Generated<string>;
  encounter_enrollment_id: string;
  came: boolean;
  recorded_by: string;
  recorded_at: ServerTimestamp;
  superseded_at: Date | null;
  superseded_by: string | null;
}

/** A lesson's date changed, keeping the date it changed from (decision 0503). */
export interface EquippingLessonDateChangesTable {
  id: Generated<string>;
  lesson_id: string;
  held_on_before: DateOnly;
  held_on_after: DateOnly;
  changed_by: string;
  changed_at: ServerTimestamp;
  reason: string | null;
}

/** A class's day, time, place and first lesson corrected (decision 0510), kept as written. */
export interface EquippingClassCorrectionsTable {
  id: Generated<string>;
  class_id: string;
  day_of_week_before: number;
  day_of_week_after: number;
  time_of_day_before: string;
  time_of_day_after: string;
  place_before: string | null;
  place_after: string | null;
  first_lesson_on_before: DateOnly;
  first_lesson_on_after: DateOnly;
  corrected_by: string;
  corrected_at: ServerTimestamp;
}

export interface EncounterSeasonsTable {
  id: Generated<string>;
  mens_lc_party_on: DateOnly;
  mens_encounter_on: DateOnly;
  womens_lc_party_on: DateOnly;
  womens_encounter_on: DateOnly;
  created_by: string;
  created_at: ServerTimestamp;
  updated_by: string | null;
  updated_at: Date | null;
}

/**
 * The version of a stored month (section 20, decision 0320). Moved by migration 0022's
 * triggers, never by application code; a row exists only for a month asked to be stored.
 */
export interface ReportMonthVersionsTable {
  /** The first day of an Asia/Manila month. */
  month: DateOnly;
  /** `bigint`, which `pg` returns as a string. */
  version: ColumnType<string, never, never>;
}

/** A stored closed-month report (section 20, decision 0320). */
export interface ReportSnapshotsTable {
  id: Generated<string>;
  report_kind: 'DCC_MONTHLY' | 'CELL_MONTHLY';
  scope_type: 'CELL' | 'LEADER' | 'NETWORK' | 'WHOLE_CHURCH';
  scope_id: string | null;
  period: DateOnly;
  source_version: ColumnType<string, string, string>;
  payload: ColumnType<unknown, string, string>;
  computed_at: ServerTimestamp;
}

/**
 * The version the in-memory tree is checked against (section 24, decision 0321). One row,
 * given a new random value by migration 0023's triggers on every write to
 * `pastoral_assignments`; never written by application code.
 */
export interface HierarchyTreeVersionTable {
  only_row: ColumnType<boolean, never, never>;
  version: ColumnType<string, never, never>;
}

/** Who opened a person's page, kept a year (decision 0414). */
export interface PersonViewsTable {
  person_id: string;
  viewer_person_id: string;
  viewed_at: ColumnType<Date, Date | undefined, never>;
}

/** When the Admin was emailed about many pages opened, for the daily caps (decision 0414). */
export interface PersonViewAlertsTable {
  viewer_person_id: string;
  sent_at: ColumnType<Date, Date | undefined, never>;
}

export interface Database {
  persons: PersonsTable;
  person_lifecycle: PersonLifecycleTable;
  network_assignments: NetworkAssignmentsTable;
  pastoral_assignments: PastoralAssignmentsTable;
  accounts: AccountsTable;
  account_roles: AccountRolesTable;
  capability_grants: CapabilityGrantsTable;
  refresh_tokens: RefreshTokensTable;
  account_tokens: AccountTokensTable;
  second_steps: SecondStepsTable;
  second_step_recovery_codes: SecondStepRecoveryCodesTable;
  second_step_challenges: SecondStepChallengesTable;
  sign_in_pauses: SignInPausesTable;
  sign_in_pause_alerts: SignInPauseAlertsTable;
  second_step_pauses: SecondStepPausesTable;
  privacy_notice_acknowledgments: PrivacyNoticeAcknowledgmentsTable;
  cells: CellsTable;
  cell_categories: CellCategoriesTable;
  cell_schedules: CellSchedulesTable;
  cell_leaderships: CellLeadershipsTable;
  cell_memberships: CellMembershipsTable;
  cell_leadership_requests: CellLeadershipRequestsTable;
  cell_leadership_request_members: CellLeadershipRequestMembersTable;
  dcc_events: DccEventsTable;
  dcc_attendance: DccAttendanceTable;
  cell_meetings: CellMeetingsTable;
  cell_attendance: CellAttendanceTable;
  cell_meeting_changes: CellMeetingChangesTable;
  audit_log: AuditLogTable;
  idempotency_keys: IdempotencyKeysTable;
  settings: SettingsTable;
  suynl_lessons: SuynlLessonsTable;
  training_graduations: TrainingGraduationsTable;
  attendance_before_system: AttendanceBeforeSystemTable;
  conquest_confirmations: ConquestConfirmationsTable;
  encounter_seasons: EncounterSeasonsTable;
  equipping_classes: EquippingClassesTable;
  equipping_registrations: EquippingRegistrationsTable;
  equipping_enrollments: EquippingEnrollmentsTable;
  equipping_class_guides: EquippingClassGuidesTable;
  equipping_guide_students: EquippingGuideStudentsTable;
  equipping_lessons: EquippingLessonsTable;
  equipping_marks: EquippingMarksTable;
  equipping_make_ups: EquippingMakeUpsTable;
  equipping_items_brought: EquippingItemsBroughtTable;
  equipping_quizzes: EquippingQuizzesTable;
  equipping_quiz_tries: EquippingQuizTriesTable;
  equipping_books: EquippingBooksTable;
  equipping_encounter_enrollments: EquippingEncounterEnrollmentsTable;
  equipping_encounter_attendance: EquippingEncounterAttendanceTable;
  equipping_class_checks: EquippingClassChecksTable;
  equipping_class_postings: EquippingClassPostingsTable;
  equipping_final_grades: EquippingFinalGradesTable;
  equipping_grade_changes: EquippingGradeChangesTable;
  equipping_current_grades: EquippingCurrentGradesView;
  equipping_lesson_date_changes: EquippingLessonDateChangesTable;
  equipping_class_corrections: EquippingClassCorrectionsTable;
  hierarchy_tree_version: HierarchyTreeVersionTable;
  report_month_versions: ReportMonthVersionsTable;
  report_snapshots: ReportSnapshotsTable;
  person_views: PersonViewsTable;
  person_view_alerts: PersonViewAlertsTable;
}
