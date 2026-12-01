import { sql, type RawBuilder } from 'kysely';

/** Which of the two counts a stage reads: DCC Sundays or Cell Group meetings. */
export type BeforeSystemDomain = 'DCC' | 'CELL';

/**
 * The counts of attendance before the system that a period ending on `throughDay` reads, one
 * row per record of each person of a `records` CTE (SKILL.md sections 9 and 12, decision
 * 0521). `records` must carry `person_id`, the record kept, and `record_id`, each record of
 * theirs, as every figures query here already builds it. Each row carries the record's
 * `dcc_count`, `cell_count`, `set_by`, `set_at` and `reason`.
 *
 * **Each record's latest count whose effective week begins on or before the period's last
 * day.** A count's effective week is the earliest week still open when it was saved, so a
 * closed week, and so a closed month, never reads a count saved after it closed (owner,
 * 2026-12-02). A month passes its last day; a week range passes its own last day; a read of
 * now passes `'infinity'`.
 *
 * **Less any a count on the record kept has replaced** (owner, 2026-12-02): a count saved on
 * the record kept names, in `replaces_records`, the records merged into it at that moment, and
 * their counts are not read beside it. A record merged in later is not named, so its count is
 * still read.
 */
export function beforeSystemRowsCte(
  throughDay: RawBuilder<unknown>,
  name: string,
): RawBuilder<unknown> {
  return sql`${sql.id(name)} AS (${inForce(throughDay)})`;
}

/** The query {@link beforeSystemRowsCte} names, shared with {@link beforeSystemCte}. */
function inForce(throughDay: RawBuilder<unknown>): RawBuilder<unknown> {
  return sql`
    WITH latest AS (
      SELECT r.person_id, r.record_id, r.record_id = r.person_id AS own, b.*
        FROM (SELECT DISTINCT person_id, record_id FROM records) r
        CROSS JOIN LATERAL (
          SELECT x.id, x.dcc_count, x.cell_count, x.replaces_records, x.set_by, x.set_at,
                 x.reason
            FROM attendance_before_system x
           WHERE x.person_id = r.record_id
             AND x.effective_week <= ${throughDay}
           ORDER BY x.set_at DESC, x.id DESC
           LIMIT 1
        ) b
    )
    SELECT d.*
      FROM latest d
      LEFT JOIN latest k ON k.person_id = d.person_id AND k.own
     WHERE d.own OR k.id IS NULL OR NOT (d.record_id = ANY (k.replaces_records))
  `;
}

/**
 * A CTE giving, for each person of a `records` CTE, how many times they attended before the
 * system as a period ending on `throughDay` reads it: the larger of the counts
 * {@link beforeSystemRowsCte} reads for their records (owner, 2026-12-01), since a merged pair's
 * counts describe one person's attendance before the system and adding them would count it
 * twice.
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
      FROM (${inForce(throughDay)}) d
     GROUP BY d.person_id
  )`;
}
