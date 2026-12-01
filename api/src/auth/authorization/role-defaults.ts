/**
 * The role catalog of SKILL.md section 7, transcribed for the capabilities this
 * application declares. The nine Conquest, SUYNL and Training rows arrived with
 * those modules (sections 27 and 28), where section 7 gives all three roles the
 * same scopes it gives the DCC and Cell capabilities they are modelled on.
 *
 * Role defaults are specification, not data. This table is not editable at
 * runtime, and `roles.manage` governs which roles an account holds, never what a
 * role means. Changing a default is a change to SKILL.md and a deploy, which is
 * what keeps the catalog and the running system from diverging.
 *
 * A capability absent from a role is a dash in the specification's table, and the
 * four deliberate absences are worth naming here because each looks like an
 * oversight and is not:
 *
 *   - Senior Pastors hold neither `roles.manage` nor `accounts.manage`, so the
 *     church's two highest-visibility accounts cannot escalate their own authority
 *   - Senior Pastors do not hold `records.backdate_effective_date`; backdating is
 *     data correction, not a pastoral act
 *   - Senior Pastors do not hold `people.merge`; a merge is irreversible and can
 *     lower totals for periods already reported
 *   - Leaders do not hold `people.manage_lifecycle`; archiving reduces a leader's
 *     own People count, which is the incentive Person Lifecycle guards against
 *   - Leaders and Senior Pastors hold none of `dcc.submit_on_behalf`,
 *     `cell.submit_on_behalf` and `suynl.confirm_on_behalf`: reporting is done on the
 *     ground by the leader who owes it, and only Admin steps in (decision 0322)
 */
import { Capability } from './capabilities';
import { ScopeType } from './scopes';

import type { AccountRole } from '../../database/schema';

export type RoleDefaults = Partial<Record<Capability, ScopeType>>;

/**
 * The nine Growth capabilities at one scope, written once for Admin and Leader; a
 * Senior Pastor holds only the three views (decision 0326).
 *
 * Section 7 gives them the same scope as the role's other subtree capabilities —
 * Whole Church for an Admin, own subtree for a Leader — except
 * `suynl.confirm_on_behalf`, which only Admin holds (decision 0322). So the scope and
 * that one flag are what vary between the two roles.
 */
function growthAt(scope: ScopeType, suynlOnBehalf: boolean): RoleDefaults {
  return {
    [Capability.ConquestViewSubtree]: scope,
    [Capability.ConquestConfirm]: scope,
    [Capability.ConquestConfirmOnBehalf]: scope,
    [Capability.SuynlViewSubtree]: scope,
    [Capability.SuynlConfirm]: scope,
    // Admin's alone (decision 0322); Training and Conquest keep theirs.
    ...(suynlOnBehalf ? { [Capability.SuynlConfirmOnBehalf]: scope } : {}),
    [Capability.TrainingViewSubtree]: scope,
    [Capability.TrainingConfirm]: scope,
    [Capability.TrainingConfirmOnBehalf]: scope,
  };
}

// **The Senior Pastors read the church, record what they owe and reassign, and change
// nothing else** (section 7, decision 0326): adding, editing and archiving people,
// correcting attendance, managing Cells and filing Growth records are an administrator's.
const SENIOR_PASTOR: RoleDefaults = {
  [Capability.PeopleViewSubtree]: ScopeType.WholeChurch,
  [Capability.PeopleManagePastoralAssignment]: ScopeType.WholeChurch,
  [Capability.DccTakeAttendance]: ScopeType.WholeChurch,
  [Capability.DccViewSubtree]: ScopeType.WholeChurch,
  [Capability.CellTakeAttendance]: ScopeType.WholeChurch,
  [Capability.CellViewSubtree]: ScopeType.WholeChurch,
  // Held at subtree scope by every role, because section 10 prohibits naming oneself
  // for everyone. **The default carries the prohibition; it does not enforce it** — a
  // wider grant is an ordinary row section 7 does not refuse, and `scopeCovers` returns
  // before the target is read at Whole Church. `CellsLeadershipRequestService.request`
  // is what makes section 10's "at any scope" true.
  [Capability.CellRequestLeadership]: ScopeType.SubtreeExclSelf,
  [Capability.ReportsViewSubtree]: ScopeType.WholeChurch,
  // `audit.view` is the Admin's alone since decision 0419: the Audit Log is the Admin area's.
  [Capability.ConquestViewSubtree]: ScopeType.WholeChurch,
  [Capability.SuynlViewSubtree]: ScopeType.WholeChurch,
  [Capability.TrainingViewSubtree]: ScopeType.WholeChurch,
  // A Network root may be named a class's Teacher, and records it as any Teacher does: over
  // themselves alone, narrowed by the school to the class they teach or guide (decision 0503,
  // owner ruling of 2026-11-20).
  [Capability.EquippingClass]: ScopeType.OwnSubtree,
};

const ADMIN: RoleDefaults = {
  [Capability.PeopleViewSubtree]: ScopeType.WholeChurch,
  [Capability.PeopleCreate]: ScopeType.WholeChurch,
  [Capability.PeopleEditBasic]: ScopeType.WholeChurch,
  [Capability.PeopleManageLifecycle]: ScopeType.WholeChurch,
  [Capability.PeopleManagePastoralAssignment]: ScopeType.WholeChurch,
  // Admin alone. Section 7: correcting sex moves a Person between Networks and
  // can change totals for periods already reported, which is the same reason
  // records.backdate_effective_date is Admin-only. people.merge shares the reason, and since
  // decision 0519 a Network Admin holds it too, inside one Network.
  [Capability.PeopleCorrectSex]: ScopeType.WholeChurch,
  // Admin alone (decision 0374): a title is the church's recognition of an office, given by
  // the Admin rather than by the leader encoding the person.
  [Capability.PeopleSetTitle]: ScopeType.WholeChurch,
  [Capability.DccTakeAttendance]: ScopeType.WholeChurch,
  [Capability.DccViewSubtree]: ScopeType.WholeChurch,
  [Capability.DccSubmitOnBehalf]: ScopeType.WholeChurch,
  [Capability.DccCorrectSubtree]: ScopeType.WholeChurch,
  [Capability.CellTakeAttendance]: ScopeType.WholeChurch,
  [Capability.CellViewSubtree]: ScopeType.WholeChurch,
  [Capability.CellSubmitOnBehalf]: ScopeType.WholeChurch,
  [Capability.CellCorrectSubtree]: ScopeType.WholeChurch,
  [Capability.CellManageMembership]: ScopeType.WholeChurch,
  // Moves a member between Cells of any branch (decision 0357); a Leader holds it only
  // with Moves people, and a Senior Pastor not at all.
  [Capability.CellMoveMembers]: ScopeType.WholeChurch,
  [Capability.CellManageLeadership]: ScopeType.WholeChurch,
  [Capability.CellManageConfiguration]: ScopeType.WholeChurch,
  [Capability.CellRequestLeadership]: ScopeType.SubtreeExclSelf,
  [Capability.CellApproveLeadership]: ScopeType.WholeChurch,
  [Capability.CellManageLifecycle]: ScopeType.WholeChurch,
  [Capability.ReportsViewSubtree]: ScopeType.WholeChurch,
  [Capability.AuditView]: ScopeType.WholeChurch,
  [Capability.RecordsBackdateEffectiveDate]: ScopeType.WholeChurch,
  [Capability.SettingsManage]: ScopeType.WholeChurch,
  [Capability.AccountsManage]: ScopeType.WholeChurch,
  [Capability.RolesManage]: ScopeType.WholeChurch,
  [Capability.PeopleMerge]: ScopeType.WholeChurch,
  ...growthAt(ScopeType.WholeChurch, true),
  // The Admin sees and does everything, Equipping included (decision 0499, point 3).
  [Capability.EquippingManage]: ScopeType.WholeChurch,
  // And every Coordinator's step (decision 0501, point 2).
  [Capability.EquippingCoordinate]: ScopeType.WholeChurch,
  // Any class's attendance, and a week the Teacher can no longer change (decision 0501, point 11).
  [Capability.EquippingClass]: ScopeType.WholeChurch,
};

const LEADER: RoleDefaults = {
  [Capability.PeopleViewSubtree]: ScopeType.OwnSubtree,
  [Capability.PeopleCreate]: ScopeType.OwnSubtree,
  [Capability.PeopleEditBasic]: ScopeType.OwnSubtree,
  [Capability.DccTakeAttendance]: ScopeType.OwnSubtree,
  [Capability.DccViewSubtree]: ScopeType.OwnSubtree,
  [Capability.DccCorrectSubtree]: ScopeType.OwnSubtree,
  [Capability.CellTakeAttendance]: ScopeType.OwnSubtree,
  [Capability.CellViewSubtree]: ScopeType.OwnSubtree,
  [Capability.CellCorrectSubtree]: ScopeType.OwnSubtree,
  [Capability.CellManageMembership]: ScopeType.OwnSubtree,
  [Capability.CellManageLeadership]: ScopeType.OwnSubtree,
  [Capability.CellManageConfiguration]: ScopeType.OwnSubtree,
  [Capability.CellRequestLeadership]: ScopeType.SubtreeExclSelf,
  [Capability.CellManageLifecycle]: ScopeType.OwnSubtree,
  [Capability.ReportsViewSubtree]: ScopeType.OwnSubtree,
  ...growthAt(ScopeType.OwnSubtree, false),
  // Over themselves alone in effect: every route of it takes the actor as its target, and the
  // school narrows it to the class the actor teaches or guides (decision 0503). Held with or
  // without Full view, since a Teacher records whatever their screens.
  [Capability.EquippingClass]: ScopeType.OwnSubtree,
};

/**
 * What a Leader account holds only with Full view (section 7, decision 0323): reports and
 * the Training and Conquest capabilities. An account that also holds `SENIOR_PASTOR` or
 * `ADMIN` keeps those roles' defaults whatever Full view says, because only the Leader
 * role's defaults are withheld.
 */
export const LEADER_FULL_VIEW_ONLY: ReadonlySet<Capability> = new Set([
  Capability.ReportsViewSubtree,
  Capability.TrainingViewSubtree,
  Capability.TrainingConfirm,
  Capability.TrainingConfirmOnBehalf,
  Capability.ConquestViewSubtree,
  Capability.ConquestConfirm,
  Capability.ConquestConfirmOnBehalf,
]);

/**
 * What a Leader account holds only with Approves Cells (section 7, decision 0352): the
 * approval of the Cell leadership requests of its own branch, excluding itself. Section
 * 10's further refusals are domain checks in `cells`; the scope value carries the
 * prohibition on naming oneself and does not enforce it. Like Full view, it adds only to
 * what the Leader role gives.
 */
export const LEADER_APPROVES_CELLS: RoleDefaults = {
  [Capability.CellApproveLeadership]: ScopeType.SubtreeExclSelf,
};

/**
 * What a Leader account holds as a Coordinator of any level (sections 7 and 29, decisions 0501
 * and 0514): opening that level's classes and naming their Teachers and Guides, for the whole
 * church, the school being split by no Network. **One capability for every level, the level
 * carried on the tick**: `AuthorizationService.coordinatedLevels` says which levels the account's
 * ticks name, and the school refuses a class of any other. Like Approves Cells, it adds only to
 * what the Leader role gives, and only with Full view.
 */
export const LEADER_COORDINATES: RoleDefaults = {
  [Capability.EquippingCoordinate]: ScopeType.WholeChurch,
};

/**
 * What a Leader account holds only with Moves people (sections 5, 7 and 10, decisions 0356
 * and 0357): moving a person in its own subtree to another pastoral leader, and moving or
 * removing a member of a Cell there. Without it a Leader moves nobody. Like Approves Cells,
 * it adds only to what the Leader role gives.
 */
export const LEADER_MOVES_PEOPLE: RoleDefaults = {
  [Capability.PeopleManagePastoralAssignment]: ScopeType.OwnSubtree,
  [Capability.CellMoveMembers]: ScopeType.OwnSubtree,
};

/**
 * A Network Admin (section 7, decision 0469), each scope naming their own Network.
 *
 * **Reads, the two account capabilities and the people capabilities.** Section 7's column
 * gives more, and each write capability arrives with the domain checks that narrow it, so
 * that no write is ever held without its limits. `accounts.manage` and `roles.manage` are
 * narrowed by `AccountReachService`: Leader accounts only, and Full view only. Editing,
 * archiving and moving are narrowed by `AuthorizationService.assertMayChange`: an
 * administrator's, a Senior Pastor's and a Network root's record is read and never changed.
 * Recording DCC is narrowed by `DccAttendanceService`: a Network root's own line stays with
 * the root and a Whole Church holder.
 */
const NETWORK_ADMIN: RoleDefaults = {
  [Capability.AccountsManage]: ScopeType.Network,
  [Capability.RolesManage]: ScopeType.Network,
  [Capability.PeopleViewSubtree]: ScopeType.Network,
  [Capability.PeopleCreate]: ScopeType.Network,
  [Capability.PeopleEditBasic]: ScopeType.Network,
  [Capability.PeopleManageLifecycle]: ScopeType.Network,
  [Capability.PeopleManagePastoralAssignment]: ScopeType.Network,
  // Merging, narrowed by `PeopleMergeService`'s refusals for a Network-scoped actor (decision
  // 0519): the duplicate in their scope, holding no account but a Leader's, and neither record
  // a Network Admin's, nor a record kept that is an Admin's or a Senior Pastor's.
  [Capability.PeopleMerge]: ScopeType.Network,
  [Capability.DccViewSubtree]: ScopeType.Network,
  // Recording on a leader's behalf (decision 0469, point 5). No
  // `records.backdate_effective_date`, so a closed week stays the Admin's, and a Network
  // root's own DCC line is refused where it is written.
  [Capability.DccTakeAttendance]: ScopeType.Network,
  [Capability.DccSubmitOnBehalf]: ScopeType.Network,
  [Capability.DccCorrectSubtree]: ScopeType.Network,
  [Capability.CellTakeAttendance]: ScopeType.Network,
  [Capability.CellSubmitOnBehalf]: ScopeType.Network,
  [Capability.CellCorrectSubtree]: ScopeType.Network,
  [Capability.CellViewSubtree]: ScopeType.Network,
  // The Cell powers (decision 0469, point 4). No `cell.request_leadership`: a new Cell or a
  // new leader reaches them only as a request to decide. Direct creation and the reason
  // `CREATED_IN_ERROR` ask for Whole Church or the `ADMIN` role and stay the Admin's.
  [Capability.CellManageMembership]: ScopeType.Network,
  [Capability.CellMoveMembers]: ScopeType.Network,
  [Capability.CellManageLeadership]: ScopeType.Network,
  [Capability.CellManageConfiguration]: ScopeType.Network,
  [Capability.CellApproveLeadership]: ScopeType.Network,
  [Capability.CellManageLifecycle]: ScopeType.Network,
  [Capability.ReportsViewSubtree]: ScopeType.Network,
  [Capability.ConquestViewSubtree]: ScopeType.Network,
  [Capability.SuynlViewSubtree]: ScopeType.Network,
  [Capability.TrainingViewSubtree]: ScopeType.Network,
  // Filing Growth records for a leader (decision 0469, point 5). They are in nobody's tree,
  // so every row they file is somebody else's statement, recorded as on behalf; a Network
  // root's own records ask for the confirming capability at Whole Church and stay the
  // Admin's (`growth-filing.ts`).
  [Capability.ConquestConfirm]: ScopeType.Network,
  [Capability.ConquestConfirmOnBehalf]: ScopeType.Network,
  [Capability.SuynlConfirm]: ScopeType.Network,
  [Capability.SuynlConfirmOnBehalf]: ScopeType.Network,
  [Capability.TrainingConfirm]: ScopeType.Network,
  [Capability.TrainingConfirmOnBehalf]: ScopeType.Network,
};

/**
 * The Registrar (SKILL.md section 7, decision 0499): runs the church's school, Whole Church,
 * and nothing else. The checks a registration reads are made by the equipping module through
 * each owning module's service, so the role needs no read capability of its own to make them.
 */
const REGISTRAR: RoleDefaults = {
  [Capability.EquippingManage]: ScopeType.WholeChurch,
};

export const ROLE_DEFAULTS: Record<AccountRole, RoleDefaults> = {
  SENIOR_PASTOR: SENIOR_PASTOR,
  ADMIN: ADMIN,
  NETWORK_ADMIN: NETWORK_ADMIN,
  LEADER: LEADER,
  REGISTRAR: REGISTRAR,
};
