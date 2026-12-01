import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';

import { DATABASE, type Db } from '../database/database.module';
import { monthClosesAt } from '../common/time/submission-window';
import { assertReportingMonth } from '../common/time/reporting-period';
import { mergedCte, type MergedPairs } from '../common/merged-identity';
import { beforeSystemCte } from './before-system.sql';

/**
 * One person's DCC attendance, reduced to the two numbers a monthly report needs.
 *
 * `timesInMonth` drives the monthly-attendance bucket; `lifetimeThroughMonth` drives
 * classification, and is a lifetime count truncated at the end of the reporting month
 * rather than a count of the month (SKILL.md sections 9 and 12).
 */
export interface DccPersonFigures {
  personId: string;
  timesInMonth: number;
  lifetimeThroughMonth: number;
}

/**
 * Everything a DCC monthly report is composed from, taken in one read.
 *
 * **One statement rather than several, and that is a correctness requirement rather than
 * a tidiness one.** Section 20 asserts that both views cover the same population; the
 * bucket identity depends on no person having attended more applicable events than the
 * month holds. Read `n` and the population in two statements and they are two snapshots —
 * the pool hands out two connections, and at READ COMMITTED (section 24) each statement
 * takes its own snapshot even inside one transaction. A Sunday removed between them yields
 * a person whose `timesInMonth` exceeds `n`, who then falls outside every emitted bucket,
 * and section 20's identity fails on live data. Section 20 names the calendar on its
 * invalidation list for the same underlying reason — a calendar change moves every bucket
 * without touching an attendance row — though that clause is about a *stored* figure going
 * stale rather than about a torn read inside a live one. *An earlier version said "for
 * exactly this reason", which claimed section 20 addressed a case it does not.*
 */
/**
 * How a caller narrows and where it reads from.
 *
 * **`executor` exists so a report can be one snapshot** (decision 0210). `reporting` opens a
 * `READ ONLY REPEATABLE READ` transaction and passes it here, so the tree walk that chose
 * the population and the figures counted over it cannot describe two states of the database.
 * Omitted, this reads on the pool, which is right for a caller taking one figure and wrong
 * for a report composing several.
 *
 * **`personIds` narrows the population and nothing else.** N, the removed Sundays and the
 * open flag are properties of the month rather than of the people, so a leader-scoped report
 * measures its own people against the same N a whole-church one does — which is what makes
 * a bucket mean the same thing at every scope, and what lets the drill-down sum.
 */
export interface DccMonthFiguresOptions {
  executor?: Db;
  personIds?: readonly string[];
  /**
   * Every Person merge, read by the caller in the same transaction (`people`'s
   * `mergedPairsWithin`), so a merged pair counts once (section 3, decision 0408). Required, so
   * that no caller counts the two records of one person twice by forgetting it.
   */
  merges: MergedPairs;
}

export interface DccMonthFigures {
  /** N — the applicable events the month holds (section 9). */
  n: number;
  /**
   * The removed Sundays of the month, as Manila dates.
   *
   * Section 9 requires a removal to be "visible on any report covering that month, so that
   * a month showing four events where the calendar shows five is explained rather than
   * merely odd". `n` alone cannot explain itself.
   */
  removed: string[];
  /** Whether the month is still open for submission (sections 13 and 17). */
  open: boolean;
  people: DccPersonFigures[];
}

/**
 * The DCC figures a report is composed from, computed over `attendance`'s own tables.
 *
 * **Here rather than in `reporting`, and that is decision 0206 rather than a preference.**
 * Section 2 permits one cross-module read — a join rooted in a table the reading module
 * owns — and `reporting` owns `report_snapshots` and `notifications` and nothing else. So
 * it may not root a query in `dcc_attendance` or `dcc_events`, and a whole-church monthly
 * report cannot be a join. The owning module computes its own aggregates and `reporting`
 * composes them.
 *
 * The cost is stated rather than hidden: some logic a reader would call reporting lives
 * here. That is the price of section 2's ownership rule, and the alternative puts SQL over
 * a table in a module that cannot be trusted to know its invariants.
 */
@Injectable()
export class DccFiguresService {
  constructor(@Inject(DATABASE) private readonly db: Db) {}

  /**
   * Every figure a DCC monthly report needs, from one snapshot.
   *
   * **N is a count of calendar rows, never a count of Sundays** (section 9): "a month with
   * five Sundays where one carried no service has N = 4". It counts rows the calendar
   * holds whether or not their day has passed, which is section 9's rule rather than an
   * oversight — an applicable event is a row, and the exclusions it draws are removal and
   * a row the calendar has not reached. That is readable only alongside `open`, which is
   * why section 17 requires it and why both are returned together.
   *
   * **The population is attendees** (section 12, section 20). Somebody marked absent is not
   * in it — that is a recorded fact about them rather than an attendance — and neither is
   * somebody whose only record falls on a removed Sunday.
   *
   * **Only live rows count.** A correction supersedes rather than overwrites (section 9),
   * so `superseded_at IS NULL` is what stops one corrected record counting twice. Without
   * it the unique-people total still reconciles — both views over-count together — which is
   * exactly the failure a reconciliation test cannot catch on its own.
   *
   * **`lifetimeThroughMonth` is truncated at the month's end rather than taken as of now**
   * (sections 9 and 12): a person who was a VIP in October and attended again in November
   * is a VIP on October's report forever. Any other reading moves a closed month's figures,
   * which section 20 forbids.
   *
   * **Attendance before the system counts toward the stage** (sections 9 and 12, decision
   * 0521): `lifetimeThroughMonth` adds the count this month reads, so a person who attended
   * before their attendance was recorded here is not a VIP again. Only the stage moves; who
   * attended this month, and how often, are the records alone.
   *
   * **A merged pair is one person** (section 3, decision 0408). Each record resolves to the
   * record kept through `options.merges`, one step because a merge never chains (migration
   * 0033), and a person's history is read across every record of theirs; Sundays are counted
   * as distinct services, so a Sunday marked Present on both records counts once. An Absent
   * mark is never counted, so Present wins with no rule of its own. `personIds` names records
   * kept. The merges come from `people`, read in the caller's transaction, so they and the
   * figures are one snapshot (decision 0210) and this module reads no table it does not own.
   */
  async monthFigures(
    reportingMonth: string,
    options: DccMonthFiguresOptions,
  ): Promise<DccMonthFigures> {
    assertReportingMonth(reportingMonth);

    // `null` means every attendee, which is what Whole Church asks for. An empty array is a
    // different question with a different answer — a leader whose subtree holds nobody — and
    // `= ANY('{}')` is false for every row, so it answers it correctly without a branch.
    const population = options.personIds === undefined ? null : [...options.personIds];

    // **The month is a date range, and the history is read for the month's attendees only.**
    // Matching `to_char(event_date, 'YYYY-MM')` and reading every live record before narrowing
    // made each report read the church's whole history, whatever its scope; a range lets
    // `dcc_events_by_date` find the month, and the lifetime count then reaches each attendee
    // through `dcc_attendance_by_person`.
    const rows = await sql<{
      n: string;
      removed: string[] | null;
      open: boolean;
      person_id: string | null;
      times_in_month: string | null;
      lifetime_through_month: string | null;
    }>`
      WITH ${mergedCte(options.merges)},
      calendar AS (
        SELECT id, event_date, removed_at
          FROM dcc_events
         WHERE event_date >= ${reportingMonth}::date
           AND event_date < (${reportingMonth}::date + interval '1 month')
      ),
      attended_this_month AS (
        SELECT DISTINCT coalesce(mg.kept_id, a.person_id) AS person_id
          FROM calendar c
          JOIN dcc_attendance a ON a.dcc_event_id = c.id
          LEFT JOIN merged mg ON mg.absorbed_id = a.person_id
         WHERE c.removed_at IS NULL
           AND a.present = true
           AND a.superseded_at IS NULL
           AND (
             ${population}::uuid[] IS NULL
             OR coalesce(mg.kept_id, a.person_id) = ANY (${population}::uuid[])
           )
      ),
      -- Every record of each attendee: their own, and any merged into it.
      records AS (
        SELECT person_id, person_id AS record_id FROM attended_this_month
        UNION ALL
        SELECT m.person_id, mg.absorbed_id
          FROM attended_this_month m
          JOIN merged mg ON mg.kept_id = m.person_id
      ),
      figures AS (
        SELECT r.person_id,
               count(DISTINCT e.id) FILTER (
                 WHERE e.event_date >= ${reportingMonth}::date
               ) AS times_in_month,
               count(DISTINCT e.id) AS lifetime_through_month
          FROM records r
          JOIN dcc_attendance a ON a.person_id = r.record_id
          JOIN dcc_events e ON e.id = a.dcc_event_id
         WHERE a.present = true
           AND a.superseded_at IS NULL
           AND e.removed_at IS NULL
           AND e.event_date < (${reportingMonth}::date + interval '1 month')
         GROUP BY r.person_id
      ),
      ${beforeSystemCte('DCC', sql`(${reportingMonth}::date + interval '1 month' - interval '1 day')::date`)},
      month_meta AS (
        SELECT count(*) FILTER (WHERE removed_at IS NULL)::text AS n,
               array_remove(
                 array_agg(to_char(event_date, 'YYYY-MM-DD')
                   ORDER BY event_date) FILTER (WHERE removed_at IS NOT NULL),
                 NULL
               ) AS removed,
               (now() < ${monthClosesAt(reportingMonth)}) AS open
          FROM calendar
      )
      SELECT month_meta.n,
             month_meta.removed,
             month_meta.open,
             figures.person_id,
             figures.times_in_month::text AS times_in_month,
             (figures.lifetime_through_month + coalesce(bs.before_count, 0))::text
               AS lifetime_through_month
        FROM month_meta
        LEFT JOIN figures ON true
        LEFT JOIN before_system bs ON bs.person_id = figures.person_id
    `.execute(options.executor ?? this.db);

    // `month_meta` aggregates without `GROUP BY`, so it is exactly one row and the left
    // join guarantees at least one row back even where nobody attended. Reading the month's
    // own figures off `[0]` is therefore safe rather than optimistic.
    const first = rows.rows[0];

    return {
      n: Number(first?.n ?? '0'),
      removed: first?.removed ?? [],
      open: first?.open ?? false,
      people: rows.rows
        .filter((row) => row.person_id !== null)
        .map((row) => ({
          personId: row.person_id as string,
          timesInMonth: Number(row.times_in_month),
          lifetimeThroughMonth: Number(row.lifetime_through_month),
        })),
    };
  }

  /**
   * Who attended DCC between two calendar dates, and the stage each had reached by the last
   * of them (decision 0294, SKILL.md sections 9 and 20).
   *
   * **`monthFigures`' rule on another length, in one statement for the reason it gives.** The
   * population is the people present at a service dated in the range; the stage is their
   * lifetime DCC attendance through its last day; `n` and `removed` are the range's services
   * and removed Sundays. A range that is exactly a month answers what `monthFigures` answers.
   *
   * `personIds` narrows the population exactly as it does there, and `undefined` is Whole
   * Church; `merges` resolves a merged pair to one person, as there.
   */
  async rangeFigures(
    executor: Db,
    from: string,
    to: string,
    personIds: readonly string[] | undefined,
    merges: MergedPairs,
  ): Promise<{ n: number; removed: string[]; people: DccPersonFigures[] }> {
    const population = personIds === undefined ? null : [...personIds];

    const rows = await sql<{
      n: string;
      removed: string[] | null;
      person_id: string | null;
      times_in_range: string | null;
      lifetime: string | null;
    }>`
      WITH ${mergedCte(merges)},
      calendar AS (
        SELECT id, event_date, removed_at
          FROM dcc_events
         WHERE event_date BETWEEN ${from}::date AND ${to}::date
      ),
      attended AS (
        SELECT DISTINCT coalesce(mg.kept_id, a.person_id) AS person_id
          FROM calendar c
          JOIN dcc_attendance a ON a.dcc_event_id = c.id
          LEFT JOIN merged mg ON mg.absorbed_id = a.person_id
         WHERE c.removed_at IS NULL
           AND a.present = true
           AND a.superseded_at IS NULL
           AND (
             ${population}::uuid[] IS NULL
             OR coalesce(mg.kept_id, a.person_id) = ANY (${population}::uuid[])
           )
      ),
      records AS (
        SELECT person_id, person_id AS record_id FROM attended
        UNION ALL
        SELECT m.person_id, mg.absorbed_id
          FROM attended m
          JOIN merged mg ON mg.kept_id = m.person_id
      ),
      figures AS (
        SELECT r.person_id,
               count(DISTINCT e.id) FILTER (WHERE e.event_date >= ${from}::date) AS times_in_range,
               count(DISTINCT e.id) AS lifetime
          FROM records r
          JOIN dcc_attendance a ON a.person_id = r.record_id
          JOIN dcc_events e ON e.id = a.dcc_event_id
         WHERE a.present = true
           AND a.superseded_at IS NULL
           AND e.removed_at IS NULL
           AND e.event_date <= ${to}::date
         GROUP BY r.person_id
      ),
      ${beforeSystemCte('DCC', sql`${to}::date`)},
      range_meta AS (
        SELECT count(*) FILTER (WHERE removed_at IS NULL)::text AS n,
               array_remove(
                 array_agg(to_char(event_date, 'YYYY-MM-DD')
                   ORDER BY event_date) FILTER (WHERE removed_at IS NOT NULL),
                 NULL
               ) AS removed
          FROM calendar
      )
      SELECT range_meta.n,
             range_meta.removed,
             figures.person_id,
             figures.times_in_range::text AS times_in_range,
             (figures.lifetime + coalesce(bs.before_count, 0))::text AS lifetime
        FROM range_meta
        LEFT JOIN figures ON true
        LEFT JOIN before_system bs ON bs.person_id = figures.person_id
    `.execute(executor);

    // `range_meta` aggregates without `GROUP BY`, so it is exactly one row, as in
    // `monthFigures`.
    const first = rows.rows[0];

    return {
      n: Number(first?.n ?? '0'),
      removed: first?.removed ?? [],
      people: rows.rows
        .filter((row) => row.person_id !== null)
        .map((row) => ({
          personId: row.person_id as string,
          timesInMonth: Number(row.times_in_range),
          lifetimeThroughMonth: Number(row.lifetime),
        })),
    };
  }
}
