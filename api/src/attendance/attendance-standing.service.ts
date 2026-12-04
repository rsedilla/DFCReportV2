import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';

import { canonicalId, sameId } from '../common/identifiers';
import { DATABASE, type Db } from '../database/database.module';
import { PeopleReadService } from '../people/people.read.service';
import { beforeSystemCte } from './before-system.sql';

/** One person's attendance so far, for section 29's registration requirements. */
export interface AttendanceStanding {
  /** DCC Sundays attended: present, live, and not on a removed Sunday (section 9). */
  dccAttended: number;
  /** Cell meetings attended: present, live, at a meeting held or rescheduled (section 12). */
  cellAttended: number;
  /** The day of the last Cell meeting attended, its actual day where it moved. */
  lastCellMeetingOn: string | null;
  /** DCC Sundays attended before the system, 0 to 5 (decisions 0521 and 0522). */
  dccBefore: number;
  /** Cell meetings attended before the system, 0 to 5 (decisions 0521 and 0522). */
  cellBefore: number;
}

/**
 * How much each person has attended so far, DCC and Cell, for the requirements a Life Class
 * registration reads (SKILL.md section 29, decision 0499).
 *
 * **The counts are the lifetime counts sections 9 and 12 classify by**, taken over the records
 * standing now: the same rules `DccPersonAttendanceService` and `CellFiguresService` apply, so a
 * person reads as Regular here exactly when their page and their monthly figures say so. No
 * record can exist for a day that has not begun, so counting every live record is the count so
 * far.
 *
 * **A record kept counts the records merged into it** (decision 0408): one count per person,
 * and a Sunday or a meeting attended on both records counts once.
 *
 * Here rather than in `equipping`, because these are `attendance`'s tables (section 2).
 */
@Injectable()
export class AttendanceStandingService {
  constructor(
    @Inject(DATABASE) private readonly db: Db,
    private readonly people: PeopleReadService,
  ) {}

  async standingOf(personIds: readonly string[]): Promise<Map<string, AttendanceStanding>> {
    const standing = new Map<string, AttendanceStanding>();
    if (personIds.length === 0) {
      return standing;
    }

    const pairs = await this.people.mergedPairsWithin(this.db);
    const owners: string[] = [];
    const records: string[] = [];
    for (const id of new Set(personIds.map((each) => canonicalId(each)))) {
      owners.push(id);
      records.push(id);
      pairs.absorbed.forEach((absorbed, index) => {
        if (sameId(pairs.kept[index], id)) {
          owners.push(id);
          records.push(absorbed);
        }
      });
      standing.set(id, {
        dccAttended: 0,
        cellAttended: 0,
        lastCellMeetingOn: null,
        dccBefore: 0,
        cellBefore: 0,
      });
    }

    const dcc = await sql<{ owner: string; attended: number }>`
      WITH records AS (
        SELECT * FROM unnest(${owners}::uuid[], ${records}::uuid[]) AS r(owner, record)
      )
      SELECT r.owner, count(DISTINCT a.dcc_event_id)::int AS attended
        FROM records r
        JOIN dcc_attendance a ON a.person_id = r.record
        JOIN dcc_events e ON e.id = a.dcc_event_id
       WHERE a.present
         AND a.superseded_at IS NULL
         AND e.removed_at IS NULL
       GROUP BY r.owner
    `.execute(this.db);

    const cell = await sql<{ owner: string; attended: number; last_on: string | null }>`
      WITH records AS (
        SELECT * FROM unnest(${owners}::uuid[], ${records}::uuid[]) AS r(owner, record)
      )
      SELECT r.owner,
             count(DISTINCT a.cell_meeting_id)::int AS attended,
             to_char(max(coalesce(m.actual_date, m.scheduled_date)), 'YYYY-MM-DD') AS last_on
        FROM records r
        JOIN cell_attendance a ON a.person_id = r.record
        JOIN cell_meetings m ON m.id = a.cell_meeting_id
       WHERE a.present
         AND a.superseded_at IS NULL
         AND m.status IN ('HELD', 'RESCHEDULED')
       GROUP BY r.owner
    `.execute(this.db);

    // Attendance before the system counts toward a stage here too (decision 0521): section 29
    // counts Regular "as the person's own page counts them", and the page counts it. Kept
    // apart from what is recorded here, so a requirement can say which is which.
    const before = await sql<{ person_id: string; dcc: number; cell: number }>`
      WITH records AS (
        SELECT * FROM unnest(${owners}::uuid[], ${records}::uuid[]) AS r(person_id, record_id)
      ),
      ${beforeSystemCte('DCC', sql`'infinity'::date`, 'dcc_before')},
      ${beforeSystemCte('CELL', sql`'infinity'::date`, 'cell_before')}
      SELECT coalesce(d.person_id, c.person_id) AS person_id,
             coalesce(d.before_count, 0)::int AS dcc,
             coalesce(c.before_count, 0)::int AS cell
        FROM dcc_before d
        FULL JOIN cell_before c ON c.person_id = d.person_id
    `.execute(this.db);

    for (const row of dcc.rows) {
      standing.get(canonicalId(row.owner))!.dccAttended = row.attended;
    }
    for (const row of cell.rows) {
      const entry = standing.get(canonicalId(row.owner))!;
      entry.cellAttended = row.attended;
      entry.lastCellMeetingOn = row.last_on;
    }
    for (const row of before.rows) {
      const entry = standing.get(canonicalId(row.person_id))!;
      entry.dccBefore = row.dcc;
      entry.cellBefore = row.cell;
    }
    return standing;
  }
}
