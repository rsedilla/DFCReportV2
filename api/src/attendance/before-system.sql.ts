import { sql, type RawBuilder } from 'kysely';

/** Which of the two counts a stage reads: DCC Sundays or Cell Group meetings. */
export type BeforeSystemDomain = 'DCC' | 'CELL';

/**
 * A `before_system` CTE: for each person of a `records` CTE, how many times they attended
 * before the system, as a month reads it (SKILL.md sections 9 and 12, decision 0521).
 *
 * **The row a month reads is the latest one whose effective month is that month or earlier.**
 * A count's effective month is the earliest month open when it was saved, so a closed month
 * never reads a count saved after it closed, and every open month and later reads the newest.
 *
 * **A merged pair takes the larger count** (owner, 2026-12-01): each record's own count, read
 * as above, and the largest of them. Both describe one person's attendance before the system,
 * so adding them would count it twice. `records` must carry `person_id`, the record kept, and
 * `record_id`, each record of theirs, as every figures query here already builds it.
 *
 * A person with no count has no row, and a caller adds `coalesce(before_count, 0)`. `name`
 * names the CTE, for a statement reading both counts.
 */
export function beforeSystemCte(
  domain: BeforeSystemDomain,
  throughMonth: RawBuilder<unknown>,
  name = 'before_system',
): RawBuilder<unknown> {
  const column = domain === 'DCC' ? sql.ref('b.dcc_count') : sql.ref('b.cell_count');

  return sql`${sql.id(name)} AS (
    SELECT r.person_id, max(${column})::int AS before_count
      FROM (SELECT DISTINCT person_id, record_id FROM records) r
      CROSS JOIN LATERAL (
        SELECT x.dcc_count, x.cell_count
          FROM attendance_before_system x
         WHERE x.person_id = r.record_id
           AND x.effective_month <= ${throughMonth}
         ORDER BY x.set_at DESC, x.id DESC
         LIMIT 1
      ) b
     GROUP BY r.person_id
  )`;
}
