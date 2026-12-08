/**
 * Staging for the recording-queue specs: a month, a weekday the Cell meets on, and the
 * meeting dates of that weekday the queue must list for that month — every one a day that
 * has begun in Manila and whose week is still open to a leader.
 *
 * **The week, not the month, decides what is open** (SKILL.md section 13, decisions 0335,
 * 0387 and 0434): "Every week is due at 12 noon, Asia/Manila, on the second Monday after
 * it ends, eight days after its Sunday, and closes three Mondays after that at 12 noon" —
 * so a week running Monday to Sunday closes at 12:00 Manila 29 days after its Sunday.
 * These helpers first staged last month whole during a month's first seven days, on the
 * ground that last month stayed open through the 7th. That was the rule while closing was
 * by month, and since the weekly rule the early weeks of last month are already closed on
 * those days. The queue rightly left them out and three cases failed on days 1 to 7 of
 * every month (CI on 2026-12-07).
 *
 * The closing instant is transcribed here from section 13 rather than imported from
 * `submission-window.ts`, so a disagreement between the two is a failing case rather
 * than a shared mistake.
 *
 * Pure in `now`, the database's clock read by the caller, so it can be exercised for any
 * day of the year without moving that clock.
 */

export interface StagedMeetings {
  /** The reporting month, `YYYY-MM-01`. */
  month: string;
  /** ISO 8601 weekday, 1 for Monday to 7 for Sunday. */
  dayOfWeek: number;
  /** The meeting dates in that month the queue lists, oldest first. */
  dates: string[];
  /** When the Cell is created: the start of the year before, so its schedule covers the month. */
  created: Date;
}

const pad = (value: number): string => String(value).padStart(2, '0');

const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;

/** The Manila calendar date of an instant, as `YYYY-MM-DD`. */
export const manilaDateOf = (at: Date): string =>
  new Date(at.getTime() + MANILA_OFFSET_MS).toISOString().slice(0, 10);

/** A calendar date shifted by whole days. */
const plusDays = (date: string, days: number): string => {
  const [y, m, d] = date.split('-').map(Number);

  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

/**
 * When the week holding `date` closes to leaders: 12:00 Manila, 29 days after that
 * week's Sunday (section 13). The week is Monday to Sunday (decision 0054).
 */
export const weekClosesAt = (date: string): Date => {
  const [y, m, d] = date.split('-').map(Number);
  // getUTCDay is 0 for Sunday, so this is the number of days to the week's Sunday.
  const toSunday = (7 - new Date(Date.UTC(y, m - 1, d)).getUTCDay()) % 7;

  return new Date(`${plusDays(date, toSunday + 29)}T12:00:00+08:00`);
};

/** Every day of one month falling on `dayOfWeek`, up to and including day `through`. */
const daysFalling = (year: number, month: number, through: number, dayOfWeek: number): string[] => {
  const dates: string[] = [];

  for (let d = 1; d <= through; d += 1) {
    // Date.UTC, so the weekday is not the runner's local one; ISO 7 is getUTCDay's 0.
    if (new Date(Date.UTC(year, month - 1, d)).getUTCDay() === dayOfWeek % 7) {
      dates.push(`${year}-${pad(month)}-${pad(d)}`);
    }
  }

  return dates;
};

/**
 * A month and weekday carrying `count` or more meetings the queue lists at `now`.
 *
 * **The current month is preferred.** In a month's first seven days no weekday has come
 * round twice, so a case needing two meetings is staged in an earlier month instead —
 * last month, or the one before, since section 13 says two earlier months can be open
 * on a month's first days. Only the dates whose week is still open are returned: an
 * earlier date of the same weekday sits in a closed week and the queue leaves it out.
 */
export const stageMeetings = (count: number, now: Date): StagedMeetings => {
  const today = manilaDateOf(now);
  const [year, month, day] = today.split('-').map(Number);

  const candidates = [0, 1, 2].map((back) => {
    const first = new Date(Date.UTC(year, month - 1 - back, 1));
    const y = first.getUTCFullYear();
    const m = first.getUTCMonth() + 1;
    // Day 0 of the next month is the last day of this one.
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();

    return { year: y, month: m, through: back === 0 ? day : last };
  });

  for (const candidate of candidates) {
    for (let dayOfWeek = 1; dayOfWeek <= 7; dayOfWeek += 1) {
      const dates = daysFalling(
        candidate.year,
        candidate.month,
        candidate.through,
        dayOfWeek,
      ).filter((date) => now.getTime() < weekClosesAt(date).getTime());

      if (dates.length >= count) {
        return {
          month: `${candidate.year}-${pad(candidate.month)}-01`,
          dayOfWeek,
          dates,
          created: new Date(Date.UTC(candidate.year - 1, 0, 1, 2)),
        };
      }
    }
  }

  throw new Error(`no open week carries ${count} elapsed meetings falling on one weekday`);
};
