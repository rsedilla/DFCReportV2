import { expect, test, type Page } from '@playwright/test';

import { mockAdministrator, mockPeople, mockScreens, mockSignedIn } from './mock-api';
import { mockBranchPeople, mockChurchCounts } from './mock-senior-pastor';

/**
 * Reports › *# of People* (SKILL.md section 19, decisions 0364 and 0376), moved from People.
 *
 * A Full view leader reads their own branch, its names plain text (decision 0380); the Admin reads the
 * Senior Pastors' whole-church figure; People keeps no such tab, and the old address forwards.
 * Names are invented (CLAUDE.md, Secrets).
 */

/** 10:00 on 8 October 2026 in Manila. */
const OCTOBER_8 = new Date('2026-10-08T02:00:00Z');
const CONSUELO = '3f1b7c6e-0000-4000-8000-000000000701';

function table(page: Page) {
  return page.getByRole('table', { name: 'Your 12' });
}

test.describe('a Full view leader’s # of People', () => {
  test('counts their own branch: the box, a row per disciple, their own row, and the total', async ({
    page,
  }) => {
    await page.clock.setFixedTime(OCTOBER_8);
    await mockSignedIn(page);
    const asked = await mockBranchPeople(page);
    await page.goto('/reports/number-of-people');

    await expect(page.getByRole('heading', { name: 'Your Disciples' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Number of People' }).locator('dl')).toHaveText(
      // Four boxes since decision 0498, Total last; each carries its own as-of line.
      /Cell Members\s*20.*Cell Leaders\s*8.*Not in a Cell\s*14.*Total\s*42/,
    );
    const rows = table(page).locator('tbody tr');
    await expect(rows).toHaveText([
      // Cell Members, Cell Leaders, Not in a Cell, then Total (decision 0498).
      /^Consuelo Bautista\s*8\s*2\s*4\s*14$/,
      /^Efren Dimaculangan\s*5\s*3\s*2\s*10$/,
      // A leader the reader may not open is counted and named nobody.
      /^A leader not named here\s*7\s*3\s*7\s*17$/,
      /^You\s*0\s*0\s*1\s*1$/,
      /^Total\s*20\s*8\s*14\s*42$/,
    ]);
    expect(asked[0]).toMatchObject({ period: '2026-10-01' });

    const tabs = page.getByRole('navigation', { name: 'Which report' });
    // CG and DCC Attendance as two tabs (decision 0483).
    await expect(tabs.getByRole('link')).toHaveText([
      'CG Attendance',
      'DCC Attendance',
      '# of Cell Groups',
      '# of Cell Leaders',
      '# of People',
    ]);
    await expect(tabs.locator('a[aria-current="page"]')).toHaveText('# of People');
  });

  test('a name is plain text and opens nothing (decision 0380)', async ({ page }) => {
    await page.clock.setFixedTime(OCTOBER_8);
    await mockSignedIn(page);
    await mockBranchPeople(page);
    await page.goto('/reports/number-of-people');

    await expect(table(page).getByText('Consuelo Bautista')).toBeVisible();
    await expect(table(page).getByRole('link')).toHaveCount(0);
  });

  test('a leader in the address still reads their count, with a way back', async ({ page }) => {
    await page.clock.setFixedTime(OCTOBER_8);
    await mockSignedIn(page);
    const asked = await mockBranchPeople(page);
    await page.goto(`/reports/number-of-people?leader=${CONSUELO}`);

    await expect.poll(() => asked.some((each) => each.leader === CONSUELO)).toBe(true);
    await expect(page.getByRole('link', { name: 'Back to your disciples' })).toHaveAttribute(
      'href',
      '/reports/number-of-people',
    );
  });

  test('the month arrows read the month before', async ({ page }) => {
    await page.clock.setFixedTime(OCTOBER_8);
    await mockSignedIn(page);
    const asked = await mockBranchPeople(page);
    await page.goto('/reports/number-of-people');

    await page.getByRole('button', { name: 'The period before' }).click();
    await expect.poll(() => asked.some((each) => each.period === '2026-09-01')).toBe(true);
    // Every box names the day it counts to (decision 0478), so the first one is checked.
    await expect(page.getByText('As of 30 September 2026', { exact: true }).first()).toBeVisible();
  });
});

test('the Admin’s # of People is the whole church, as the Senior Pastors read it', async ({ page }) => {
  await page.clock.setFixedTime(OCTOBER_8);
  await mockSignedIn(page);
  await mockAdministrator(page);
  await mockChurchCounts(page);
  await page.goto('/reports/number-of-people');

  await expect(page.getByRole('heading', { name: 'Whole Church' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your Disciples' })).toHaveCount(0);
});

test('the old address under People forwards to Reports, keeping the month and leader', async ({ page }) => {
  await page.clock.setFixedTime(OCTOBER_8);
  await mockSignedIn(page);
  await mockBranchPeople(page);
  await page.goto(`/people/number-of-people?month=2026-09-01&leader=${CONSUELO}`);

  await expect(page).toHaveURL(
    new RegExp(`/reports/number-of-people\\?month=2026-09-01&leader=${CONSUELO}$`),
  );
});

test('People carries no # of People tab', async ({ page }) => {
  await mockSignedIn(page);
  await mockPeople(page);
  await page.goto('/people');

  await expect(page.getByRole('navigation', { name: 'People' }).getByRole('link')).toHaveText([
    'Add People',
    'Edit People',
    /^No Leader Yet/,
    'Family Tree',
    'Absent 3+ Months',
  ]);
});

test('a Recording-only account is offered no # of People', async ({ page }) => {
  await mockSignedIn(page);
  await mockScreens(page, 'RECORDING');
  await mockPeople(page);
  await page.goto('/people');

  await expect(page.getByRole('link', { name: 'Number of People' })).toHaveCount(0);
});
