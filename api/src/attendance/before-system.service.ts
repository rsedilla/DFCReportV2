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
import { databaseNow, recordClosesAt, weekStartOf } from '../common/time/submission-window';
import { manilaDayOf } from '../common/time/manila';
import { DATABASE, type Db } from '../database/database.module';
import { lockPersonsWithin } from '../database/person-lock';
import { PeopleReadService } from '../people/people.read.service';

import { beforeSystemCte, beforeSystemRowsCte } from './before-system.sql';
import { dccClassificationFor, type DccClassification } from './dcc-person-attendance.service';

import type { CurrentClaim } from '../common/idempotency/current-idempotency.decorator';
import type { Database } from '../database/schema';
import type { Transaction } from 'kysely';

/** The two counts, each 0 to 5, where 4 is "4th Timer" and 5 is "Regular" (decision 0522). */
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

/**
 * A person's count as their stage reads it now, across the record kept and every record
 * merged into it (decision 0521), with the save that gives it.
 */
interface Latest {
  dcc_count: number;
  cell_count: number;
  reason: string;
  set_by: string;
  set_at: Date;
  /** How many counts have been saved across the pair, which a change sends back. */
  version: number;
  /** The records merged into this one now, whose counts a save replaces. */
  absorbed: string[];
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
 *
 * **A merged pair is one count** (owner, 2026-12-02): what is read, versioned and compared
 * here is the count the stage uses, the larger of the records' own, and a save on the record
 * kept replaces them all. So a count a duplicate carried in by mistake can be corrected, and
 * the switch reaches a pair whose count came from the duplicate.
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
   * **The row takes effect from the earliest week still open** (owner, "open months only",
   * and on closed weeks, 2026-12-02), so a closed week and a closed month keep the stages they
   * were reported with.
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
        const effectiveWeek = await this.earliestOpenWeekWithin(trx);

        await trx
          .insertInto('attendance_before_system')
          .values({
            person_id: personId,
            dcc_count: body.dcc_count,
            cell_count: body.cell_count,
            effective_week: effectiveWeek,
            replaces_records: latest?.absorbed ?? [],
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
            effective_week: effectiveWeek,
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

  /**
   * The count a person's stage reads now, across the record kept and every record merged into
   * it, by the rule every figure applies ({@link beforeSystemCte}); how many counts have been
   * saved across them; and who set it, when and why, from the save the DCC count comes from,
   * then the Cell count, then the newest, so the line under the stage names the count it shows.
   */
  private async latestWithin(trx: Transaction<Database>, personId: string): Promise<Latest | null> {
    const pairs = await this.people.mergedPairsWithin(trx);
    const absorbed = pairs.absorbed.filter((_, index) => sameId(pairs.kept[index], personId));
    const records = [personId, ...absorbed];

    const result = await sql<{
      dcc_count: number;
      cell_count: number;
      reason: string;
      set_by: string;
      set_at: Date;
      version: number;
    }>`
      WITH records AS (
        SELECT ${personId}::uuid AS person_id, record_id
          FROM unnest(${records}::uuid[]) AS record_id
      ),
      ${beforeSystemRowsCte(sql`'infinity'::date`, 'in_force')}
      SELECT max(f.dcc_count) OVER ()::int AS dcc_count,
             max(f.cell_count) OVER ()::int AS cell_count,
             f.reason,
             f.set_by,
             f.set_at,
             (
               SELECT count(*)
                 FROM attendance_before_system x
                WHERE x.person_id = ANY (${records}::uuid[])
             )::int AS version
        FROM in_force f
       ORDER BY f.dcc_count DESC, f.cell_count DESC, f.set_at DESC, f.id DESC
       LIMIT 1
    `.execute(trx);

    const row = result.rows[0];
    return row === undefined ? null : { ...row, absorbed };
  }

  /**
   * The Monday of the earliest week still open (owner, 2026-12-02): a week is open until 35
   * days after its Monday at noon, and weeks close in order, so this steps back from this
   * week while the week before is open. It never reaches a week that has closed.
   */
  private async earliestOpenWeekWithin(trx: Transaction<Database>): Promise<string> {
    const now = await databaseNow(trx);
    let week = weekStartOf(manilaDayOf(now));
    for (;;) {
      const before = shiftDay(week, -7);
      if (now.getTime() >= recordClosesAt(before).getTime()) {
        return week;
      }
      week = before;
    }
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

/** A day moved by a number of days, both `YYYY-MM-DD`. */
function shiftDay(day: string, days: number): string {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date + days)).toISOString().slice(0, 10);
}
