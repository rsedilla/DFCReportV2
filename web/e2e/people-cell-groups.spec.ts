import { expect, test, type Page } from '@playwright/test';

import { mockSignedIn, mockWholeChurchReader } from './mock-api';
import {
  SP_PRIMARIES,
  SP_WOMENS_ROOT,
  SP_MENS_ROOT,
  mockChurchCounts,
  networkCounts,
} from './mock-senior-pastor';

/**
 * *Cell Groups* beside *# of People* on the Admin's and a Network Admin's *Counts* (SKILL.md
 * section 19, decision 0520). The Senior Pastors' *People* is pinned in
 * `senior-pastor-reports.spec.ts`. Names and figures are invented (CLAUDE.md, Secrets).
 */

const OCTOBER_8 = new Date('2026-10-08T02:00:00Z');

const people = (page: Page) => page.getByRole('region', { name: 'Number of people' });
const tile = (page: Page, label: string) =>
  people(page)
    .locator('dl > div')
    .filter({ hasText: new RegExp(`^${label}`) })
    .getByRole('definition')
    .first();
const tableOf = (page: Page, root: { full_name: string }) =>
  page.getByRole('table', { name: `${root.full_name}’s leaders` });

test.describe('the Admin’s Counts › People (decision 0520)', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('carries Cell Groups after Total, in the box, each row and Others', async ({ page }) => {
    await page.clock.setFixedTime(OCTOBER_8);
    await mockSignedIn(page);
    await mockWholeChurchReader(page);
    await mockChurchCounts(page);

    await page.goto('/reports/number-of-people');

    await expect(tile(page, 'Cell Groups')).toHaveText('5');
    await expect(tableOf(page, SP_MENS_ROOT).getByRole('columnheader')).toHaveText([
      'Primaries',
      'Cell Members',
      'Cell Leaders',
      'Not in a Cell',
      'Total',
      'Cell Groups',
    ]);
    await expect(
      tableOf(page, SP_MENS_ROOT).getByRole('row', { name: SP_PRIMARIES.abad.full_name }).getByRole('cell'),
    ).toHaveText([SP_PRIMARIES.abad.full_name, '3', '2', '1', '6', '2']);
    await expect(
      tableOf(page, SP_WOMENS_ROOT)
        .getByRole('row', { name: SP_PRIMARIES.bautista.full_name })
        .getByRole('cell'),
    ).toHaveText([SP_PRIMARIES.bautista.full_name, '0', '2', '14', '16', '2']);
    // The Admin's Others holds the two roots, so their one Cell Group: 2 + 0 + 2 + 1 = 5.
    await expect(
      page.getByText('Cell Members 0 · Cell Leaders 1 · Not in a Cell 2 · Total 3 · Cell Groups 1', {
        exact: true,
      }),
    ).toBeVisible();
  });
});

test.describe('at 320px (decision 0520)', () => {
  test.use({ viewport: { width: 320, height: 800 } });

  test('every figure heading fits its cell, Cell Groups said as CGs, and the table does not scroll', async ({
    page,
  }) => {
    await page.clock.setFixedTime(OCTOBER_8);
    await mockSignedIn(page);
    await mockWholeChurchReader(page);
    await mockChurchCounts(page);

    await page.goto('/reports/number-of-people');

    const table = tableOf(page, SP_MENS_ROOT);
    // Short on a phone, said in full to a screen reader, with its key under the table.
    await expect(table.getByRole('columnheader').last()).toHaveAccessibleName('Cell Groups');
    await expect(page.getByText('CGs = Cell Groups').first()).toBeVisible();
    // The names' heading, Primaries, is set by the four-figure tables and is not measured here.
    const spilled = await table.evaluate((element) =>
      Array.from(element.querySelectorAll('th:not(:first-child), td:not(:first-child)'))
        .filter((cell) => cell.scrollWidth > cell.clientWidth)
        .map((cell) => cell.textContent),
    );
    expect(spilled).toEqual([]);
    const overflow = await table.evaluate((element) => {
      const frame = element.parentElement!;
      return frame.scrollWidth - frame.clientWidth;
    });
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

const read = (capability: string) => ({
  capability,
  scope_type: 'NETWORK',
  scope_network: 'WOMENS',
  read_only: null,
  source: 'role',
});

test.describe('a Network Admin’s Counts › People (decision 0520)', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('carries their own Network’s Cell Groups and nothing of the other', async ({ page }) => {
    await page.clock.setFixedTime(OCTOBER_8);
    await mockSignedIn(page);
    await page.route('**/api/v1/auth/me', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          account_id: '3f1b7c6e-0000-4000-8000-000000000e01',
          person_id: '3f1b7c6e-0000-4000-8000-000000000e02',
          email: 'nora@example.test',
          username: null,
          first_name: 'Nora',
          roles: ['NETWORK_ADMIN'],
          screens: 'FULL',
          people_i_oversee: true,
          capabilities: ['people.view_subtree', 'cell.view_subtree', 'reports.view_subtree'].map(read),
        }),
      }),
    );
    await page.route('**/api/v1/reports/church-counts?*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(networkCounts('2026-10-01', true, 'WOMENS')),
      }),
    );

    await page.goto('/reports/number-of-people');

    await expect(people(page).getByRole('heading', { name: 'Women’s Network' })).toBeVisible();
    await expect(tile(page, 'Cell Groups')).toHaveText('2');
    await expect(
      tableOf(page, SP_WOMENS_ROOT)
        .getByRole('row', { name: SP_PRIMARIES.bautista.full_name })
        .getByRole('cell'),
    ).toHaveText([SP_PRIMARIES.bautista.full_name, '0', '2', '14', '16', '2']);
    await expect(tableOf(page, SP_MENS_ROOT)).toHaveCount(0);
    await expect(
      page.getByText('Cell Members 0 · Cell Leaders 0 · Not in a Cell 1 · Total 1 · Cell Groups 0', {
        exact: true,
      }),
    ).toBeVisible();
  });
});
