import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';

import { SettingsService } from '../admin/settings/settings.service';
import { AuditService } from '../audit/audit.service';
import { AccountsRepository } from '../auth/accounts.repository';
import { AuthorizationService, type Actor } from '../auth/authorization/authorization.service';
import { Capability } from '../auth/authorization/capabilities';
import {
  CapabilityDeniedError,
  InvariantViolationError,
  NotFoundError,
  ScopeDeniedError,
} from '../common/errors/api-error';
import { VersionConflictError } from '../common/errors/version-conflict';
import { IdempotencyService } from '../common/idempotency/idempotency.service';
import { sameId } from '../common/identifiers';
import { currentReportingMonth, isMonthOpen } from '../common/time/submission-window';
import { DATABASE, type Db } from '../database/database.module';
import { lockPersonsWithin } from '../database/person-lock';
import { PeopleReadService } from '../people/people.read.service';

import { beforeSystemCte } from './before-system.sql';
import { dccClassificationFor, type DccClassification } from './dcc-person-attendance.service';

import type { CurrentClaim } from '../common/idempotency/current-idempotency.decorator';
import type { Database } from '../database/schema';
import type { Transaction } from 'kysely';

/** The two counts, each 0 to 4, where 4 is "4 or more". */
export interface BeforeSystemCounts {
  dcc_count: number;
  cell_count: number;
}

/**
 * What the Admin or a Network Admin sees of one person's count (decision 0521). A type, so it
 * is assignable to `Json` for the idempotency store.
 */
export type BeforeSystemView = {
  person_id: string;
  dcc_count: number;
  cell_count: number;
  /** Who set the count in force, when, and why; null before anybody has. */
  set: { by: { person_id: string | null; name: string }; at: string; reason: string } | null;
  /** How many times a count has been saved for this record, which a change sends back. */
  version: number;
  /** Whether counts may be set at all now (the Settings switch). */
  open: boolean;
  /** Whether this reader may save a count now. */
  may_change: boolean;
};

interface Latest {
  dcc_count: number;
  cell_count: number;
  reason: string;
  set_by: string;
  set_at: Date;
  version: number;
}

interface Reader {
  isAdmin: boolean;
}

/**
 * Attendance before the system (SKILL.md sections 9 and 12, decision 0521): the Admin and a
 * Network Admin record how many DCC Sundays and Cell Group meetings a person attended before
 * their attendance was recorded here, so their stage is right.
 *
 * **Set by role, and a Network Admin within their own Network** (owner, 2026-11-30): the route
 * declares `dcc.take_attendance` against the person, which both hold over the people they
 * record for; the role is then required here, as decision 0492 requires it for a Cell created
 * directly, because a Leader or a Senior Pastor holding the capability is not who sets a count.
 * A Network Admin must also cover the person under `cell.take_attendance`, and is refused a
 * Network root, a Senior Pastor and an administrator, whose records are the Admin's (section 7).
 *
 * **A count already set is changed by the Admin, and by a Network Admin only while the
 * Settings switch says so** (owner, 2026-12-01). Nobody sets or changes one while the Admin
 * has closed it.
 */
@Injectable()
export class BeforeSystemService {
  constructor(
    @Inject(DATABASE) private readonly db: Db,
    private readonly people: PeopleReadService,
    private readonly authorization: AuthorizationService,
    private readonly settings: SettingsService,
    private readonly accounts: AccountsRepository,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
  ) {}

  /** `GET /api/v1/people/{id}/before-the-system`. */
  async read(actor: Actor, personId: string): Promise<BeforeSystemView> {
    return this.db.transaction().execute(async (trx) => {
      const reader = await this.assertMaySet(trx, actor, personId);
      const person = await this.people.forDecisionWithin(trx, personId);
      if (person === null) {
        throw new NotFoundError('No such person.');
      }
      return this.viewWithin(trx, reader, personId);
    });
  }

  /**
   * `PUT /api/v1/people/{id}/before-the-system`. Saves a new row, never changes one. A save
   * that changes neither count writes nothing (decision 0442).
   *
   * **The row takes effect from the earliest month still open** (owner, "open months only"):
   * last month while its last week is open, otherwise this month. A closed month keeps the
   * stages it was reported with.
   */
  async set(
    actor: Actor,
    personId: string,
    body: BeforeSystemCounts & { reason: string; version: number },
    claim: CurrentClaim,
  ): Promise<BeforeSystemView> {
    return this.db.transaction().execute(async (trx) => {
      await lockPersonsWithin(trx, [personId]);
      const reader = await this.assertMaySet(trx, actor, personId);

      const person = await this.people.forDecisionWithin(trx, personId);
      if (person === null) {
        throw new NotFoundError('No such person.');
      }
      if (person.mergedIntoId !== null) {
        throw new InvariantViolationError(
          'This record was merged into another. Set the count on the record that was kept.',
        );
      }
      if (person.isArchived) {
        throw new InvariantViolationError(
          'An archived person’s count is not set. Restore them first.',
        );
      }

      if (!(await this.settings.beforeSystemOpenSharedWithin(trx))) {
        throw new InvariantViolationError(
          'Before the system is closed. The Admin reopens it on Settings.',
        );
      }

      const latest = await this.latestWithin(trx, personId);
      const version = latest?.version ?? 0;
      if (body.version !== version) {
        throw await this.conflictWithin(trx, actor, body, latest);
      }

      if (latest !== null && !reader.isAdmin) {
        if ((await this.settings.beforeSystemChangesByWithin(trx)) === 'ADMIN') {
          throw new CapabilityDeniedError('Only the Admin can change a saved count now.', {
            required_role: 'ADMIN',
          });
        }
      }

      const unchanged =
        latest !== null &&
        latest.dcc_count === body.dcc_count &&
        latest.cell_count === body.cell_count;

      if (!unchanged) {
        const thisMonth = await currentReportingMonth(trx);
        const lastMonth = monthBefore(thisMonth);
        const effectiveMonth = (await isMonthOpen(trx, lastMonth)) ? lastMonth : thisMonth;

        await trx
          .insertInto('attendance_before_system')
          .values({
            person_id: personId,
            dcc_count: body.dcc_count,
            cell_count: body.cell_count,
            effective_month: effectiveMonth,
            reason: body.reason,
            set_by: actor.accountId,
          })
          .execute();

        await this.audit.writeWithin(trx, {
          actorId: actor.accountId,
          action: 'attendance_before_system.recorded',
          targetType: 'person',
          targetId: personId,
          before:
            latest === null ? null : { dcc_count: latest.dcc_count, cell_count: latest.cell_count },
          after: {
            dcc_count: body.dcc_count,
            cell_count: body.cell_count,
            effective_month: effectiveMonth,
          },
          reason: body.reason,
        });
      }

      const response = await this.viewWithin(trx, reader, personId);
      // Last statement in the transaction, and inside it (CLAUDE.md, *Write endpoints*).
      await this.idempotency.completeWithin(trx, { ...claim, status: 200, body: response });
      return response;
    });
  }

  /**
   * `GET /api/v1/cells/people/{id}/attendance`: one person's Cell stage (decision 0521), the
   * Cell meetings recorded here and the count before the system, across the record kept and
   * every record merged into it, by the rule the monthly figures apply: present, live, at a
   * meeting held or rescheduled. Nothing else on the page read one person's Cell attendance.
   */
  async cellStage(personId: string): Promise<{
    person_id: string;
    attended: number;
    before_system: number;
    classification: DccClassification | null;
  }> {
    const person = await this.people.findById(personId);
    if (!person) {
      throw new NotFoundError('No such person.');
    }

    const pairs = await this.people.mergedPairsWithin(this.db);
    const records = [
      person.id,
      ...pairs.absorbed.filter((_, index) => sameId(pairs.kept[index], person.id)),
    ];

    const row = await sql<{ attended: number; before_system: number }>`
      WITH records AS (
        SELECT ${person.id}::uuid AS person_id, record_id
          FROM unnest(${records}::uuid[]) AS record_id
      ),
      ${beforeSystemCte('CELL', sql`'infinity'::date`)}
      SELECT (
               SELECT count(DISTINCT a.cell_meeting_id)
                 FROM cell_attendance a
                 JOIN cell_meetings m ON m.id = a.cell_meeting_id
                WHERE a.person_id = ANY (${records}::uuid[])
                  AND a.present
                  AND a.superseded_at IS NULL
                  AND m.status IN ('HELD', 'RESCHEDULED')
             )::int AS attended,
             coalesce((SELECT before_count FROM before_system), 0)::int AS before_system
    `.execute(this.db);

    const { attended, before_system: beforeSystem } = row.rows[0];
    return {
      person_id: person.id,
      attended,
      before_system: beforeSystem,
      classification: dccClassificationFor(attended + beforeSystem),
    };
  }

  /**
   * The Admin, or a Network Admin over this person. **The scope refusal comes before anything
   * about the person**, so somebody outside the Network, or nobody at all, is answered alike
   * (section 8, decision 0390).
   */
  private async assertMaySet(
    trx: Transaction<Database>,
    actor: Actor,
    personId: string,
  ): Promise<Reader> {
    const roles = await this.authorization.honouredRolesWithin(trx, actor.accountId);

    if (roles.includes('ADMIN')) {
      return { isAdmin: true };
    }
    if (!roles.includes('NETWORK_ADMIN')) {
      throw new CapabilityDeniedError(
        'Attendance before the system is set by the Admin or a Network Admin.',
        { required_role: 'ADMIN' },
      );
    }

    const authority = await this.authorization.authorityFor(actor.accountId);
    const target = { kind: 'person', personId } as const;
    for (const capability of [Capability.DccTakeAttendance, Capability.CellTakeAttendance]) {
      if (!(await this.authorization.coversWith(trx, actor, authority, capability, target))) {
        throw new ScopeDeniedError('That person is not in your Network.');
      }
    }

    const adminOnly = await this.authorization.adminOnlyRefusalWithin(trx, personId);
    if (adminOnly !== null) {
      throw new ScopeDeniedError(adminOnly);
    }

    return { isAdmin: false };
  }

  /** The count in force on this record now, and how many have been saved for it. */
  private async latestWithin(
    executor: Db | Transaction<Database>,
    personId: string,
  ): Promise<Latest | null> {
    const row = await executor
      .selectFrom('attendance_before_system')
      .select(['dcc_count', 'cell_count', 'reason', 'set_by', 'set_at'])
      .select(sql<number>`(count(*) OVER ())::int`.as('version'))
      .where('person_id', '=', personId)
      .orderBy('set_at', 'desc')
      .orderBy('id', 'desc')
      .limit(1)
      .executeTakeFirst();

    return row ?? null;
  }

  private async viewWithin(
    trx: Transaction<Database>,
    reader: Reader,
    personId: string,
  ): Promise<BeforeSystemView> {
    const latest = await this.latestWithin(trx, personId);
    const open = await this.settings.beforeSystemOpenWithin(trx);
    const networkAdminsChange =
      (await this.settings.beforeSystemChangesByWithin(trx)) === 'ADMIN_AND_NETWORK_ADMINS';

    return {
      person_id: personId,
      dcc_count: latest?.dcc_count ?? 0,
      cell_count: latest?.cell_count ?? 0,
      set:
        latest === null
          ? null
          : {
              by: await this.accountNameWithin(trx, latest.set_by),
              at: latest.set_at.toISOString(),
              reason: latest.reason,
            },
      version: latest?.version ?? 0,
      open,
      may_change: open && (reader.isAdmin || latest === null || networkAdminsChange),
    };
  }

  private async conflictWithin(
    trx: Transaction<Database>,
    actor: Actor,
    body: BeforeSystemCounts & { version: number },
    latest: Latest | null,
  ): Promise<VersionConflictError> {
    const name = await this.people.displayNameWithin(trx, actor.personId);
    return new VersionConflictError({
      submittedVersion: body.version,
      currentVersion: latest?.version ?? 0,
      message: 'Somebody saved this count after you opened it.',
      submitted: {
        values: { dcc_count: body.dcc_count, cell_count: body.cell_count },
        recordedAt: new Date().toISOString(),
        actor: { id: actor.personId, name: name ?? 'you' },
      },
      current: {
        values: { dcc_count: latest?.dcc_count ?? 0, cell_count: latest?.cell_count ?? 0 },
        recordedAt: (latest?.set_at ?? new Date()).toISOString(),
        actor:
          latest === null
            ? { id: '', name: 'nobody' }
            : await this.accountNameWithin(trx, latest.set_by).then((by) => ({
                id: by.person_id ?? '',
                name: by.name,
              })),
      },
    });
  }

  /** The Person behind an account, by name; `auth` owns `accounts`, so this asks. */
  private async accountNameWithin(
    trx: Transaction<Database>,
    accountId: string,
  ): Promise<{ person_id: string | null; name: string }> {
    const personId = await this.accounts.personBehindWithin(trx, accountId);
    if (personId === null) {
      return { person_id: null, name: 'an account since removed' };
    }
    const name = await this.people.displayNameWithin(trx, personId);
    return { person_id: personId, name: name ?? 'somebody no longer recorded' };
  }
}

/** The reporting month before `month`, both `YYYY-MM-01`. */
function monthBefore(month: string): string {
  const [year, number] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year, number - 2, 1));
  return date.toISOString().slice(0, 10);
}
