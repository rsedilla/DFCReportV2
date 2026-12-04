import { expect, test, type Page } from '@playwright/test';

import {
  mockAccountsAdministrator,
  mockAdminArea,
  mockAdministrator,
  mockBeforeSystem,
  mockPeople,
  mockSettings,
  mockSignedIn,
  PERSON_IN_SCOPE,
} from './mock-api';
import { mockEncounterSeasons } from './mock-growth';

/**
 * Attendance before the system (SKILL.md sections 9 and 12, decision 0521): the Admin and a
 * Network Admin record a person's DCC Sundays and Cell Group meetings from before the system,
 * with a reason, on the person's page; the Admin closes, reopens and chooses who changes a
 * saved count on Settings. Every name and figure is invented.
 */

const PROFILE = `/people/${PERSON_IN_SCOPE.id}`;

const json = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

async function openProfile(page: Page): Promise<void> {
  await page.goto(PROFILE);
  await expect(page.getByRole('heading', { name: PERSON_IN_SCOPE.full_name })).toBeVisible();
}

test.describe('on a person’s page', () => {
  test('the Admin sets both counts with a reason, and each stage shows what it will be', async ({
    page,
  }) => {
    await mockSignedIn(page);
    await mockPeople(page);
    await mockAdministrator(page);
    const { saves } = await mockBeforeSystem(page);
    await openProfile(page);

    // One link on each stage card; the DCC card's opens the dialog.
    await page.getByRole('button', { name: 'Change before the system' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Before the system' });
    await expect(dialog).toBeVisible();

    // Each choice is named for the stage it gives on its own (decision 0522), and Regular is
    // enough for Regular by itself.
    const cellGroup = dialog.getByRole('group', { name: 'Cell Group meetings before the system' });
    await expect(cellGroup.getByRole('radio')).toHaveCount(6);
    for (const label of ['None', 'VIP', '2nd Timer', '3rd Timer', '4th Timer', 'Regular']) {
      await expect(cellGroup.getByRole('radio', { name: label, exact: true })).toBeVisible();
    }
    await expect(cellGroup.getByText('4 or more')).toHaveCount(0);

    await dialog
      .getByRole('group', { name: 'DCC Sundays before the system' })
      .getByText('2nd Timer', { exact: true })
      .click();
    await cellGroup.getByText('Regular', { exact: true }).click();
    // Six Sundays recorded and two before is a Regular; two meetings and Regular before too.
    await expect(dialog.getByText('DCC stage: Regular')).toBeVisible();
    await expect(dialog.getByText('CG stage: Regular')).toBeVisible();

    const save = dialog.getByRole('button', { name: 'Save' });
    await expect(save).toBeDisabled();
    await dialog.getByLabel('Reason (required)').fill('In DCC and her Cell Group since 2019.');
    await save.click();

    await expect(dialog).toBeHidden();
    expect(saves).toEqual([
      { dcc_count: 2, cell_count: 5, reason: 'In DCC and her Cell Group since 2019.', version: 0 },
    ]);
    await expect(page.getByText('Set by Nora Cruz on 1 December 2026').first()).toBeVisible();
  });

  test('the Cell Group card shows the CG stage', async ({ page }) => {
    await mockSignedIn(page);
    await mockPeople(page);
    await openProfile(page);

    await expect(page.getByText('CG stage', { exact: true })).toBeVisible();
    await expect(page.getByText('2 meetings attended', { exact: true })).toBeVisible();
  });

  test('a Leader is offered no change and asks for no count', async ({ page }) => {
    await mockSignedIn(page);
    await mockPeople(page);
    let asked = false;
    await page.route('**/api/v1/people/*/before-the-system', (route) => {
      asked = true;
      return route.fulfill(json({ error: { code: 'CAPABILITY_DENIED', message: 'No.' } }, 403));
    });
    await openProfile(page);

    await expect(page.getByText('CG stage', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Change before the system' })).toHaveCount(0);
    expect(asked).toBe(false);
  });

  test('a Network Admin reads a count only the Admin may change now', async ({ page }) => {
    await mockSignedIn(page);
    await mockPeople(page);
    await page.route('**/api/v1/auth/me', (route) =>
      route.fulfill(
        json({
          account_id: '3f1b7c6e-0000-4000-8000-000000000e01',
          person_id: '3f1b7c6e-0000-4000-8000-000000000e02',
          email: 'nora@example.test',
          username: null,
          first_name: 'Nora',
          roles: ['NETWORK_ADMIN'],
          screens: 'FULL',
          people_i_oversee: true,
          capabilities: ['people.view_subtree', 'dcc.view_subtree', 'cell.view_subtree'].map(
            (capability) => ({
              capability,
              scope_type: 'NETWORK',
              scope_network: 'WOMENS',
              read_only: null,
              source: 'role',
            }),
          ),
        }),
      ),
    );
    await mockBeforeSystem(page, {
      dcc_count: 4,
      set: {
        by: { person_id: null, name: 'Ada Ramos' },
        at: '2026-11-30T02:00:00Z',
        reason: 'In DCC since 2019.',
      },
      version: 1,
      may_change: false,
    });
    await openProfile(page);

    await expect(
      page
        .getByText('Set by Ada Ramos on 30 November 2026. Only the Admin can change it now.')
        .first(),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Change before the system' })).toHaveCount(0);
  });
});

test.describe('on Settings', () => {
  async function openSettings(page: Page) {
    await page.clock.setFixedTime(new Date('2026-12-01T02:00:00Z'));
    await mockSignedIn(page);
    await mockAccountsAdministrator(page);
    await mockAdminArea(page);
    const settings = await mockSettings(page);
    await mockEncounterSeasons(page);
    await page.goto('/admin?tab=settings');
    const section = page.getByRole('region', { name: 'Before the system' });
    await expect(section).toBeVisible();
    return { section, writes: settings.writes };
  }

  test('the switch saves who may change a saved count', async ({ page }) => {
    const { section, writes } = await openSettings(page);

    await section.getByText('Admin only', { exact: true }).click();

    await expect.poll(() => writes.map((write) => write.path)).toContain(
      '/api/v1/settings/before-the-system/changes-by',
    );
    expect(writes.at(-1)?.body).toEqual({ changes_by: 'ADMIN' });
    await expect(section.getByRole('radio', { name: 'Admin only' })).toBeChecked();
  });

  test('closes after confirming, and reopens only with a reason', async ({ page }) => {
    const { section, writes } = await openSettings(page);

    await section.getByRole('button', { name: 'Close Before the System' }).click();
    await page
      .getByRole('dialog', { name: 'Close Before the System?' })
      .getByRole('button', { name: 'Close Before the System' })
      .click();
    await expect(section.getByText('Closed', { exact: true })).toBeVisible();

    await section.getByRole('button', { name: 'Reopen Before the System' }).click();
    const reopen = page.getByRole('dialog', { name: 'Reopen Before the System?' });
    await expect(reopen.getByRole('button', { name: 'Reopen' })).toBeDisabled();
    await reopen.getByLabel('Why are you reopening it? (required)').fill('Three people were missed.');
    await reopen.getByRole('button', { name: 'Reopen' }).click();

    await expect(section.getByText('Open', { exact: true })).toBeVisible();
    expect(writes.map((write) => write.path)).toEqual([
      '/api/v1/settings/before-the-system/close',
      '/api/v1/settings/before-the-system/reopen',
    ]);
    expect(writes[1].body).toEqual({ reason: 'Three people were missed.' });
  });
});
