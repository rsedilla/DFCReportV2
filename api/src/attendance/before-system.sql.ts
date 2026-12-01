import { sql, type RawBuilder } from 'kysely';

/** Which of the two counts a stage reads: DCC Sundays or Cell Group meetings. */
export type BeforeSystemDomain = 'DCC' | 'CELL';

/**
 * A CTE giving, for each person of a `records` CTE, how many times they attended before the
 * system as a period ending on `throughDay` reads it (SKILL.md sections 9 and 12, decision
 * 0521). `records` must carry `person_id`, the record kept, and `record_id`, each record of
 * theirs, as every figures query here already builds it.
 *
 * **A period reads each record's latest count whose effective week begins on or before the
 * period's last day.** A count's effective week is the earliest week still open when it was
 * saved, so a closed week, and so a closed month, never reads a count saved after it closed
 * (owner, 2026-12-02). A month passes its last day; a week range passes its own last day; a
 * read of now passes `'infinity'`.
 *
 * **A merged pair takes the larger of its records' counts** (owner, 2026-12-01), since both
 * describe one person's attendance before the system and adding them would count it twice,
 * **until the record kept saves one with `replaces_merged`**, which replaces every count read
 * here that was saved before it (owner, 2026-12-02). That is what lets a count carried in by a
 * duplicate be corrected down.
 *
 * A person with no count has no row, and a caller adds `coalesce(before_count, 0)`. `name`
 * names the CTE, for a statement reading both counts.
 */
export function beforeSystemCte(
  domain: BeforeSystemDomain,
  throughDay: RawBuilder<unknown>,
  name = 'before_system',
): RawBuilder<unknown> {
  const column = domain === 'DCC' ? sql.ref('d.dcc_count') : sql.ref('d.cell_count');

  return sql`${sql.id(name)} AS (
    SELECT d.person_id, max(${column})::int AS before_count
      FROM (
        SELECT c.*,
               max(c.set_at) FILTER (WHERE c.own AND c.replaces_merged)
                 OVER (PARTITION BY c.person_id) AS replaced_at
          FROM (
            SELECT r.person_id, r.record_id = r.person_id AS own, b.*
              FROM (SELECT DISTINCT person_id, record_id FROM records) r
              CROSS JOIN LATERAL (
                SELECT x.dcc_count, x.cell_count, x.replaces_merged, x.set_at
                  FROM attendance_before_system x
                 WHERE x.person_id = r.record_id
                   AND x.effective_week <= ${throughDay}
                 ORDER BY x.set_at DESC, x.id DESC
                 LIMIT 1
              ) b
          ) c
      ) d
     WHERE d.replaced_at IS NULL OR d.set_at >= d.replaced_at
     GROUP BY d.person_id
  )`;
}
