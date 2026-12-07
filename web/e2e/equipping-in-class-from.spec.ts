import { expect, test, type Page } from '@playwright/test';

import { mockSignedIn } from './mock-api';
import { mockEquipping, mockRegistrar, mockRegistrationSearch } from './mock-equipping';

/**
 * In the class from its first lesson (SKILL.md section 29, decision 0524): on Enrollment, the
 * Admin alone may enroll somebody into a class that has already met as having been in it from
 * its first lesson, with a reason. The Registrar is never offered it. Every name is invented.
 */
const grant = (capability: string) => ({
  capability,
  scope_type: 'WHOLE_CHURCH',
  scope_network: null,
  read_only: false,
  source: 'ROLE',
});

async function open(page: Page, admin: boolean) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockSignedIn(page);
  await mockRegistrar(page);
  if (admin) {
    await page.route('**/api/v1/auth/me', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          account_id: '4f8c1d6a-0f1e-4b2a-9c3d-5e6f7a8b9c0e',
          person_id: '9a1b2c3d-4e5f-4061-8273-8495a6b7c8da',
          email: 'admin@example.invalid',
          first_name: 'Amparo',
          roles: ['ADMIN'],
          screens: 'EQUIPPING',
          people_i_oversee: false,
          privacy_notice: { version: '2026-11-16', acknowledged_at: '2026-11-16T01:00:00.000Z' },
          capabilities: [grant('equipping.manage'), grant('records.backdate_effective_date')],
        }),
      }),
    );
  }
  await mockEquipping(page);
  await mockRegistrationSearch(page);
  await page.goto('/equipping/enrollment');
  await page.getByRole('button', { name: /^Enroll \d+ in/ }).waitFor();
}

test('the Registrar is not offered In the class from', async ({ page }) => {
  await open(page, false);
  await expect(page.getByRole('group', { name: /In the class from/ })).toHaveCount(0);
});

test('the Admin enrolls from the first lesson, with a reason', async ({ page }) => {
  await open(page, true);
  const sent: unknown[] = [];
  await page.route('**/api/v1/equipping/classes/*/enrollments', (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: '{"class_id":"x","in_class_from":"2026-12-01","enrolled":[]}',
    });
  });
  const box = page.getByRole('group', { name: /In the class from/ });
  await expect(box.getByRole('radio', { name: /^Today/ })).toBeChecked();

  await page.getByRole('checkbox', { name: /^Enroll / }).first().check();
  await box.getByRole('radio', { name: /^Its first lesson/ }).check();
  const enrollButton = page.getByRole('button', { name: /^Enroll 1 in/ });
  // The reason is asked for before it enrolls.
  await expect(enrollButton).toBeDisabled();
  await box.getByLabel('Reason').fill('Class began before it was encoded');
  await enrollButton.click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({
    in_class_from: 'FIRST_LESSON',
    reason: 'Class began before it was encoded',
  });
});

test('left on Today, nothing about the first lesson is sent', async ({ page }) => {
  await open(page, true);
  const sent: Record<string, unknown>[] = [];
  await page.route('**/api/v1/equipping/classes/*/enrollments', (route) => {
    sent.push(route.request().postDataJSON() as Record<string, unknown>);
    return route.fulfill({ status: 201, contentType: 'application/json', body: '{"class_id":"x","enrolled":[]}' });
  });
  await page.getByRole('checkbox', { name: /^Enroll / }).first().check();
  await page.getByRole('button', { name: /^Enroll 1 in/ }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).not.toHaveProperty('in_class_from');
  expect(sent[0]).not.toHaveProperty('reason');
});
