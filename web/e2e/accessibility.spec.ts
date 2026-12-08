import { AxeBuilder } from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import {
  PERSON_IN_SCOPE,
  mockAccepted,
  mockAccountsAdministrator,
  mockAdminArea,
  mockAuditLog,
  mockPrivacyNoticeUnread,
  mockSettings,
  mockAdministrator,
  mockMyPeople,
  mockCellCreator,
  mockAbsentPeople,
  mockAwaitingReassignment,
  mockCellAdministrator,
  mockCellApprover,
  mockSexCorrector,
  mockCellChoices,
  searchCells,
  mockCellCorrector,
  mockDuplicateRefusal,
  mockGrants,
  mockMembershipAdd,
  mockPeopleWithoutACell,
  mockPeople,
  mockPersonCreated,
  mockPossibleMatches,
  mockSignInRefused,
  mockScreens,
  mockSecondStep,
  SECOND_STEP_CODE,
  mockSignedIn,
  mockWholeChurchReader,
  mockCoordinator,
} from './mock-api';
import {
  mockClassGuides,
  mockCoordinatedClasses,
  mockRegistrar,
  mockEncounter,
  mockFinalGrades,
  mockEquipping,
  mockRegistrationSearch,
  mockTeacher,
  mockMyClasses,
  mockSchoolPeople,
  mockClassAttendance,
  ATTENDANCE_IDS,
} from './mock-equipping';
import {
  mockCellMeetings,
  mockMeetingsAwaiting,
  mockCells,
  mockCellsEmpty,
  mockQuietCells,
  mockDccEvents,
  mockCellMembers,
  mockPastoralPath,
  mockNetworkTree,
  mockCellMembersEmpty,
  mockCellTwelve,
  mockDccRoster,
  mockDccTwelve,
  mockMeetingRoster,
  mockClosedDccRoster,
  mockRecordedMeetingRoster,
  mockPendingCg,
  mockPendingDcc,
} from './mock-attendance';
import {
  READINESS_ARTURO_ID,
  mockConquest,
  mockEncounterSeasons,
  mockPersonGrowth,
  mockSuynl,
  mockSuynlReadiness,
  mockTraining,
} from './mock-growth';
import {
  mockBranchCounts,
  mockBranchPeople,
  mockBranchTrends,
  mockChurchCounts,
  mockTrends,
} from './mock-senior-pastor';

/** An open period's note, dated (decision 0478). */
const AS_OF_TODAY = /^As of today, \d{1,2} [A-Z][a-z]{2}$/;

/**
 * axe-core over every route, in both themes, with a violation failing the build.
 *
 * `CLAUDE.md` (Definition of Done, Accessibility) makes this one of the three
 * things that make SKILL.md section 23's WCAG 2.2 AA claim checkable rather than
 * aspirational. The other two are the palette check, which runs in lint and needs
 * no browser, and the part a pull request has to state in words because nothing
 * can automate it.
 *
 * **A green run here is the floor, not the ceiling.** Automated rules catch a
 * minority of AA — roughly a third by most counts — and none of the four criteria
 * the pull request template asks about can be seen from here: focus visible
 * (2.4.7), focus not obscured (2.4.11), target size (2.5.8), and accessible
 * authentication (3.3.8). 2.5.8 is *partly* reachable and is asserted separately
 * below, because a mis-tap on a phone is a wrong attendance record (section 23).
 *
 * **Both themes, because the palette has two and a leader does not choose which
 * one they get.** `prefers-color-scheme` is the browser's, so a contrast defect
 * that exists only in dark mode is invisible to a light-mode-only sweep.
 */

const THEMES = ['light', 'dark'] as const;

/**
 * Every read the Record screen makes, answered, so each of its four lists has rows.
 *
 * Mid-June, the month the mocks describe. In the first seven days of a month the screen
 * also asks for last month, which the meetings mock answers too, so on the real date
 * every meeting would be listed twice.
 */
async function mockDashboard(page: import('@playwright/test').Page) {
  await page.clock.setFixedTime(new Date('2026-06-20T02:00:00Z'));
  await mockSignedIn(page);
  await mockCells(page);
  await mockCellMeetings(page);
  await mockMeetingsAwaiting(page);
  await mockDccEvents(page);
  await mockDccRoster(page);
  await mockAwaitingReassignment(page);
  await mockPeopleWithoutACell(page);
  await mockPendingDcc(page);
  await mockAbsentPeople(page);
}

/**
 * Presses one of Record's four list buttons (decision 0290). Each list is rendered only
 * once chosen, so a state that is never chosen is never scanned.
 */
async function chooseRecordList(page: import('@playwright/test').Page, name: RegExp) {
  await page
    .getByRole('group', { name: 'Outstanding work' })
    .getByRole('button', { name })
    .click();
}

/** A second record of the same person, for the merge screen's comparison (decision 0408). */
const MERGE_DUPLICATE = {
  scope: 'FULL',
  id: '11111111-2222-4333-8444-999999999999',
  member_id: 'M-000899',
  title: null,
  first_name: 'Marilou',
  middle_name: null,
  last_name: 'Santos',
  full_name: 'Marilou Santos',
  birth_date: null,
  sex: 'FEMALE',
  civil_status: 'MARRIED',
  mobile_number: null,
};

/**
 * Every route, and the state worth scanning it in.
 *
 * A route's *initial* render is not the only thing a person sees. A form error
 * appears after a submission and would never be scanned by a sweep that only
 * loads pages, so the states that render new content are listed here as their
 * own entries.
 */
const SCANS = [
  { name: 'landing', route: '/' },
  { name: 'sign-in', route: '/sign-in' },
  {
    name: 'sign-in, refused',
    route: '/sign-in',
    async arrange(page: import('@playwright/test').Page) {
      await mockSignInRefused(page);
      await page.getByLabel('Email or username').fill('nobody@example.invalid');
      await page.getByLabel('Password', { exact: true }).fill('not the right password');
      await page.getByRole('button', { name: 'Sign in' }).click();
      // Scoped to the form: Next renders its own route announcer as a
      // `role="alert"` live region on every page, so an unscoped lookup matches
      // two things.
      await expect(page.locator('form').getByRole('alert')).toContainText('do not match');
    },
  },
  // The second sign-in step (decision 0302): the code, setup, and the recovery codes.
  {
    name: 'sign-in, second step',
    route: '/sign-in',
    async arrange(page: import('@playwright/test').Page) {
      await mockSecondStep(page, 'CODE');
      await page.getByLabel('Email or username').fill('admin@example.invalid');
      await page.getByLabel('Password', { exact: true }).fill('a-password-for-this-test');
      await page.getByRole('button', { name: 'Sign in' }).click();
      await page.getByLabel('Code').fill('000000');
      await page.getByRole('button', { name: 'Continue' }).click();
      await expect(page.getByText('That code did not work.')).toBeVisible();
    },
  },
  {
    name: 'sign-in, second step setup',
    route: '/sign-in',
    async arrange(page: import('@playwright/test').Page) {
      await mockSecondStep(page, 'SETUP');
      await page.getByLabel('Email or username').fill('admin@example.invalid');
      await page.getByLabel('Password', { exact: true }).fill('a-password-for-this-test');
      await page.getByRole('button', { name: 'Sign in' }).click();
      await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible();
    },
  },
  {
    name: 'sign-in, recovery codes',
    route: '/sign-in',
    async arrange(page: import('@playwright/test').Page) {
      await mockSecondStep(page, 'SETUP');
      await page.getByLabel('Email or username').fill('admin@example.invalid');
      await page.getByLabel('Password', { exact: true }).fill('a-password-for-this-test');
      await page.getByRole('button', { name: 'Sign in' }).click();
      await page.getByRole('button', { name: 'Next' }).click();
      await page.getByLabel('Code').fill(SECOND_STEP_CODE);
      await page.getByRole('button', { name: 'Confirm' }).click();
      await expect(page.getByRole('heading', { name: 'Save your recovery codes' })).toBeVisible();
    },
  },
  { name: 'forgot-password', route: '/forgot-password' },
  // The Privacy Notice, open to anyone (decision 0412).
  { name: 'privacy', route: '/privacy' },
  {
    name: 'forgot-password, sent',
    route: '/forgot-password',
    async arrange(page: import('@playwright/test').Page) {
      await mockAccepted(page, '**/api/v1/auth/forgot-password');
      await page.getByLabel('Email address').fill('someone@example.invalid');
      await page.getByRole('button', { name: 'Send Link' }).click();
      await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
    },
  },
  { name: 'activate', route: '/activate?token=example-activation-token' },
  // Decision 0496: an account that has not ticked the Privacy Notice, in place of the screen.
  {
    name: 'privacy notice, before you continue',
    route: '/session',
    async before(page: import('@playwright/test').Page) {
      await mockPrivacyNoticeUnread(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('heading', { name: 'Before you continue' })).toBeVisible();
    },
  },
  { name: 'activate, link missing its token', route: '/activate' },
  { name: 'reset-password', route: '/reset-password?token=example-reset-token' },
  // Decision 0415: the page a new address's link opens, before and after confirming.
  { name: 'confirm-email', route: '/confirm-email?token=example-email-token' },
  { name: 'confirm-email, link missing its token', route: '/confirm-email' },
  {
    name: 'confirm-email, confirmed',
    route: '/confirm-email?token=example-email-token',
    async arrange(page: import('@playwright/test').Page) {
      await page.route('**/api/v1/auth/email/confirm', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ email: 'new@example.invalid' }),
        }),
      );
      await page.getByRole('button', { name: 'Confirm Email' }).click();
      await expect(page.getByRole('heading', { name: 'Your email is changed' })).toBeVisible();
    },
  },
  {
    name: 'session',
    route: '/session',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('heading', { name: 'My Account', exact: true })).toBeVisible();
      // The greeting, asserted rather than assumed: settling on the heading alone would
      // scan and pass on a page where it never rendered, and the client's guard on it is a
      // truthiness check that fails silent. The three boxes are the page's body (decision 0421).
      await expect(page.getByText('Welcome, Marilou')).toBeVisible();
      await expect(page.getByRole('region', { name: 'Your password' })).toBeVisible();
    },
  },
  {
    name: 'people, before searching',
    route: '/people',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockPeople(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('button', { name: 'Search' })).toBeVisible();
    },
  },
  {
    // The state the whole screen exists for: one row the viewer pastors and one
    // they do not, so section 8's redaction is scanned rather than assumed.
    name: 'people, with results',
    route: '/people',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockPeople(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await page.getByLabel('Find someone to edit, by name or Member ID').fill('an');
      await page.getByRole('button', { name: 'Search' }).click();
      // The table from `sm` up and a list below it, so each name is in the page twice.
      await expect(
        page.getByText('Marilou Reyes Santos').filter({ visible: true }).first(),
      ).toBeVisible();
      await expect(
        page.getByText('Details visible to their own leaders').filter({ visible: true }).first(),
      ).toBeVisible();
    },
  },
  {
    name: 'person profile',
    route: `/people/${PERSON_IN_SCOPE.id}`,
    pattern: '/people/[id]',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      // The Growth frame renders only for a reader holding these, so without them the
      // scan would never see it. Reports at Whole Church, as the Admin holds them, since a Full
      // view leader is shown no Training half (decision 0360).
      await mockGrants(page, ['suynl.view_subtree', 'training.view_subtree', 'cell.move_members'], {
        wholeChurch: true,
      });
      await mockPeople(page);
      await mockPastoralPath(page);
      await mockPersonGrowth(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('heading', { name: 'Marilou Reyes Santos' })).toBeVisible();
      await expect(page.getByText(/^Pastored by/)).toBeVisible();
      // The Cell and DCC sections (decisions 0248 and 0247), waited for rather than
      // assumed: each loads on its own request, and a scan before both arrive would pass on
      // a profile nobody sees.
      await expect(page.getByRole('button', { name: 'Change Cell' })).toBeVisible();
      await expect(page.getByText('Service removed · not counted')).toBeVisible();
      // The Growth frame, both halves, which renders nothing at all until they arrive.
      const growth = page.getByRole('region', { name: 'Growth' });
      await expect(growth.getByRole('link', { name: 'Open SUYNL' })).toBeVisible();
      await expect(growth.getByRole('link', { name: 'Open Training' })).toBeVisible();
    },
  },
  {
    // Person Merge (decision 0408), the Admin's screen: the duplicate's search first.
    name: 'merging a duplicate',
    route: `/people/${PERSON_IN_SCOPE.id}/merge`,
    pattern: '/people/[id]/merge',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockAdministrator(page);
      await mockPeople(page);
      await mockPastoralPath(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('heading', { name: 'Merge two records of one person' })).toBeVisible();
      await expect(page.getByLabel('Search for the duplicate by name or Member ID')).toBeVisible();
    },
  },
  {
    // The two records side by side, with what will happen and the reason, once one is chosen.
    name: 'merging a duplicate, the two records side by side',
    route: `/people/${PERSON_IN_SCOPE.id}/merge?duplicate=${MERGE_DUPLICATE.id}`,
    pattern: '/people/[id]/merge',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockAdministrator(page);
      await mockPeople(page);
      await mockPastoralPath(page);
      await page.route(`**/api/v1/people/${MERGE_DUPLICATE.id}`, (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MERGE_DUPLICATE) }),
      );
      await page.route('**/api/v1/people/*/merge-preview*', (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ refusals: [] }) }),
      );
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('cell', { name: MERGE_DUPLICATE.member_id })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Swap which one is kept' })).toBeVisible();
    },
  },
  {
    // The Admin's Account view (decision 0462): the ticks, then a row per action.
    name: 'person profile, account',
    route: `/people/${PERSON_IN_SCOPE.id}?view=account`,
    pattern: '/people/[id]',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockPeople(page);
      await mockPastoralPath(page);
      await page.route('**/api/v1/auth/me', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            account_id: '4f8c1d6a-0f1e-4b2a-9c3d-5e6f7a8b9c0d',
            person_id: '9a1b2c3d-4e5f-4061-8273-8495a6b7c8d9',
            email: 'admin@example.invalid',
            first_name: 'Marilou',
            roles: ['ADMIN'],
            screens: 'FULL',
            people_i_oversee: true,
            capabilities: ['people.view_subtree', 'accounts.manage', 'roles.manage', 'people.merge'].map((capability) => ({
              capability,
              scope_type: 'WHOLE_CHURCH',
              scope_network: null,
              read_only: false,
              source: 'ROLE',
            })),
          }),
        }),
      );
      await page.route('**/api/v1/accounts/for-person/**', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            account: {
              id: '5f8c1d6a-0f1e-4b2a-9c3d-5e6f7a8b9c0d',
              email: 'marilou@example.test',
              status: 'ACTIVE',
              roles: ['LEADER'],
              created_at: '2026-09-22T02:00:00.000Z',
              second_step: { required: false, set_up_at: null },
              full_view: true,
              approves_cells: false,
              moves_people: false,
            },
          }),
        }),
      );
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('button', { name: 'Send Reset Link' })).toBeVisible();
    },
  },
  {
    // The Admin's Who opened view (decisions 0414 and 0462), with a second page to show.
    name: 'person profile, who opened this record',
    route: `/people/${PERSON_IN_SCOPE.id}?view=opened`,
    pattern: '/people/[id]',
    async before(page: import('@playwright/test').Page) {
      await page.clock.setFixedTime(new Date('2026-11-01T04:00:00Z'));
      await mockSignedIn(page);
      await mockPeople(page);
      await mockPastoralPath(page);
      // `accounts.manage` at Whole Church, the Admin's, which the section is offered to.
      await page.route('**/api/v1/auth/me', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            account_id: '4f8c1d6a-0f1e-4b2a-9c3d-5e6f7a8b9c0d',
            person_id: '9a1b2c3d-4e5f-4061-8273-8495a6b7c8d9',
            email: 'admin@example.invalid',
            first_name: 'Marilou',
            roles: ['ADMIN'],
            screens: 'FULL',
            people_i_oversee: true,
            capabilities: ['people.view_subtree', 'people.create', 'accounts.manage'].map((capability) => ({
              capability,
              scope_type: 'WHOLE_CHURCH',
              scope_network: null,
              read_only: false,
              source: 'ROLE',
            })),
          }),
        }),
      );
      await page.route('**/api/v1/accounts/for-person/**', (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ account: null }) }),
      );
      await page.route(`**/api/v1/people/${PERSON_IN_SCOPE.id}/views*`, (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: [
              {
                viewer: { person_id: '11111111-1111-4111-8111-111111111111', full_name: 'Corazon Batac' },
                relation: 'PASTORAL_LEADER',
                viewed_at: '2026-11-01T01:14:00Z',
              },
            ],
            next_cursor: 'next-page',
          }),
        }),
      );
    },
    async arrange(page: import('@playwright/test').Page) {
      const section = page.getByRole('region', { name: 'Who opened this record' });
      await expect(section.getByRole('button', { name: 'Show more' })).toBeVisible();
      await expect(page.getByText('Loading…')).toHaveCount(0);
    },
  },
  {
    // The Move dialog, the first dialog in the application: a modal `<dialog>` over the
    // profile, with its Cell choice.
    name: 'person profile, moving to another cell',
    route: `/people/${PERSON_IN_SCOPE.id}`,
    pattern: '/people/[id]',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      // Moving a member needs `cell.move_members` (decision 0357).
      await mockGrants(page, ['cell.move_members']);
      await mockPeople(page);
      await mockCellChoices(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await page.getByRole('button', { name: 'Change Cell' }).click();
      await expect(page.getByRole('dialog').getByLabel(/Search for a Cell Group|Or find another Cell Group/)).toBeVisible();
    },
  },
  {
    // Move to another leader: the leader search inside the dialog, offered to an account
    // that may move people.
    name: 'person profile, moving to another leader',
    route: `/people/${PERSON_IN_SCOPE.id}`,
    pattern: '/people/[id]',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockGrants(page, ['people.manage_pastoral_assignment']);
      await mockPeople(page);
      await mockPastoralPath(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await page.getByRole('button', { name: 'Change Leader' }).click();
      await expect(
        page.getByRole('dialog').getByLabel('Search for a leader by name'),
      ).toBeVisible();
    },
  },
  {
    // Correct sex (decision 0367), the Admin's dialog over the person page: the change stated,
    // the required reason, the leader search in the new Network and the optional earlier date.
    name: 'person profile, correcting sex',
    route: `/people/${PERSON_IN_SCOPE.id}`,
    pattern: '/people/[id]',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockSexCorrector(page);
      await mockPeople(page);
      await mockPastoralPath(page);
      await page.route('**/api/v1/leaders/*/children*', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            person: {
              id: PERSON_IN_SCOPE.id,
              member_id: PERSON_IN_SCOPE.member_id,
              full_name: PERSON_IN_SCOPE.full_name,
              leads_anyone: false,
              direct_reports: 0,
              beneath: 0,
            },
            data: [],
            next_cursor: null,
          }),
        }),
      );
    },
    async arrange(page: import('@playwright/test').Page) {
      await page.getByRole('button', { name: 'Correct sex' }).click();
      await expect(
        page.getByRole('dialog').getByLabel('Why is it being corrected? (required)'),
      ).toBeVisible();
    },
  },
  {
    // Change category (decision 0367), beside Change when it meets: the categories the Cell
    // is not, as radios.
    name: 'cell meetings, changing its category',
    route: '/cells/3f1b7c6e-0000-4000-8000-000000000101/meetings',
    pattern: '/cells/[id]/meetings',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      // Change when it meets and Change category are offered only with this capability.
      await mockGrants(page, ['cell.manage_configuration']);
      await mockCellMeetings(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await page.getByRole('button', { name: 'Change category' }).click();
      await expect(
        page.getByRole('dialog', { name: 'Change the category of CELL-000007' }).getByRole('radio', { name: 'Couple' }),
      ).toBeVisible();
    },
  },
  {
    // The person was created and the Cell chosen for them was refused: a heading, a
    // failure notice naming both Networks, and one link onward.
    name: 'add a person, cell refused',
    route: '/people/new',
    pattern: '/people/new',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockPeople(page);
      await mockCellChoices(page);
      await mockPersonCreated(page);
      await mockMembershipAdd(page, 'other-network');
    },
    async arrange(page: import('@playwright/test').Page) {
      await page.getByLabel('First name').fill('Marilou');
      await page.getByLabel('Last name').fill('Santos');
      await page.getByRole('radio', { name: 'Female' }).check();
      await page.getByRole('radio', { name: 'Married' }).check();
      await page.getByLabel('Search for a leader by name').fill('ann');
      await page.getByRole('button', { name: 'Search people' }).click();
      await page.getByRole('button', { name: 'Choose' }).first().click();
      await searchCells(page, 'CELL');
      await page.getByRole('button', { name: 'Choose CELL-000011' }).click();
      await page.getByRole('button', { name: 'Add Person' }).click();
      await expect(
        page.getByRole('heading', { name: 'Marilou Reyes Santos was added' }),
      ).toBeVisible();
    },
  },
  {
    name: 'edit a person',
    route: `/people/${PERSON_IN_SCOPE.id}/edit`,
    pattern: '/people/[id]/edit',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockPeople(page);
      await mockPastoralPath(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('button', { name: 'Save' })).toBeVisible();
      await expect(page.getByText('Teofilo Ramos', { exact: true })).toBeVisible();
    },
  },
  {
    name: 'add a person',
    route: '/people/new',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockPeople(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('heading', { name: 'Add a person' })).toBeVisible();
    },
  },
  {
    name: 'new cell',
    route: '/cells/new',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockCellApprover(page);
      await mockPeople(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('heading', { name: 'New Cell' })).toBeVisible();
    },
  },
  {
    // The pre-flight lookup (section 3, section 9 step 1) — the only surface a
    // Tier 2 candidate has, since creation can refuse on Tier 1 alone. One
    // candidate carries reasons and one is withheld by section 8.
    name: 'add a person, possible matches',
    route: '/people/new',
    pattern: '/people/new',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockPeople(page);
      await mockPossibleMatches(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await page.getByLabel('First name').fill('Marilou');
      await page.getByLabel('Last name').fill('Santos');
      await expect(
        page.getByRole('heading', { name: 'Someone similar is already recorded' }),
      ).toBeVisible();
      await expect(page.getByText('Same first and last name')).toBeVisible();
      // Two withheld candidates, and the second carries a tier and a name as well as
      // the flag. It must still read as withheld — which only `possible_match` can
      // decide, so this is what pins the client reading the flag rather than
      // inferring the same fact from an absent tier. Both are the one line naming
      // nobody (decision 0405), and only the candidate in scope is linked.
      await expect(
        page.getByText(
          'Someone with a similar name is already recorded under another leader. Ask the Admin before adding them.',
        ),
      ).toHaveCount(1);
      await expect(page.getByText('Zenaida Cruz Ocampo')).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Open this record' })).toHaveCount(1);
    },
  },
  {
    // The duplicate refusal, which is the reason the create screen has the shape
    // it has. One candidate carries reasons and one is withheld.
    name: 'add a person, duplicate candidates',
    route: '/people/new',
    pattern: '/people/new',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockDuplicateRefusal(page);
      await mockPeople(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await page.getByLabel('First name').fill('Marilou');
      await page.getByLabel('Last name').fill('Santos');
      await page.getByRole('radio', { name: 'Female' }).check();
      await page.getByRole('radio', { name: 'Married' }).check();
      await page.getByLabel('Search for a leader by name').fill('ann');
      await page.getByRole('button', { name: 'Search people' }).click();
      await page.getByRole('button', { name: 'Choose' }).first().click();
      await page.getByRole('button', { name: 'Add Person' }).click();
      await expect(
        page.getByRole('heading', { name: 'Is this someone already recorded?' }),
      ).toBeVisible();
    },
  },
  {
    // The halt: a failure notice and a control that says something different from
    // the one on any other screen. It renders new content, so it is its own entry
    // — which is the rule this list already states and which the commit that added
    // the state did not follow.
    name: 'session, halted',
    route: '/session',
    async before(page: import('@playwright/test').Page) {
      await page.addInitScript(() => {
        window.localStorage.setItem('dfc.refresh_token', 'test-refresh-token');
      });
      await page.route('**/api/v1/auth/refresh', (route) => route.abort('failed'));
    },
    async arrange(page: import('@playwright/test').Page) {
      // After the one retry section 6 serves (decision 0128), a few seconds in.
      await expect(page.getByRole('button', { name: 'Sign in again' })).toBeVisible({
        timeout: 15_000,
      });
    },
  },
  {
    // The same halt on any other screen: a banner above the page, carrying the one
    // way on. It is new content on every screen inside the shell, so it is scanned,
    // and at every width, because it sits above content sized for the page.
    name: 'people, halted',
    route: '/people',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockPeople(page);
      await page.route('**/api/v1/auth/refresh', (route) => route.abort('failed'));
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(
        page.getByRole('alert').getByRole('button', { name: 'Sign in again' }),
      ).toBeVisible({ timeout: 15_000 });
    },
  },
  {
    // Two rows, and the second is the one worth scanning: a Cell that scheduled
    // nothing reads `0 of 0` and is shown rather than dropped (decision 0225).
    name: 'cells',
    route: '/cells',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockCells(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('heading', { name: 'Cells', exact: true })).toBeVisible();
      // The table from `lg` up and cards below it, so each Cell is in the page twice and
      // only one rendering is on screen at a width.
      await expect(
        page.getByRole('link', { name: /Youth · Sat|CELL-000007/ }).filter({ visible: true }).first(),
      ).toBeVisible();
      // The `0 of 0` row, asserted rather than assumed: settling on the heading
      // alone would pass on a page where the second row never rendered.
      await expect(
        page.getByRole('link', { name: /Couple · Wed|CELL-000011/ }).filter({ visible: true }).first(),
      ).toBeVisible();
    },
  },
  {
    // Section 15's *No meeting in 3 months* (decision 0355), the administrator's *Inactive (3+
    // Months) Cells* tab (decision 0366): each month in words, and Close this Cell for an
    // account the server says may close.
    name: 'cells, no meeting in 3 months',
    route: '/cells?view=QUIET',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      // The administrator's tab (decision 0366), so its five tabs are scanned with it.
      await mockCellAdministrator(page, { approver: true });
      await mockQuietCells(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(
        page.getByRole('button', { name: /^Close Cell, Youth · Sat/ }).filter({ visible: true }).first(),
      ).toBeVisible();
    },
  },
  {
    // Closing a Cell (decision 0355), the dialog over that list: a radio group of reasons, the
    // explanation, and what happens to the members.
    name: 'cells, closing a cell',
    route: '/cells?view=QUIET',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      // The administrator's tab (decision 0366), so its five tabs are scanned with it.
      await mockCellAdministrator(page, { approver: true });
      await mockQuietCells(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await page
        .getByRole('button', { name: /^Close Cell, Youth · Sat/ })
        .filter({ visible: true })
        .first()
        .click();
      await expect(
        page.getByRole('dialog', { name: 'Close Youth · Sat' }).getByText(/Lucia Herrera, Mateo Cruz\./),
      ).toBeVisible();
    },
  },
  {
    // A leader who oversees no Cell this month. A sentence, never an error.
    name: 'cells, none in scope',
    route: '/cells',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockCellsEmpty(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByText('There are no Cells you oversee this month.')).toBeVisible();
    },
  },
  {
    // A Recording-only account's own Cells (decision 0323): two cards, each with its
    // members and this month's meetings, and asking for a new Cell.
    name: 'my cell',
    route: '/my-cell',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockScreens(page, 'RECORDING');
      await mockCells(page);
      await mockCellMembers(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('heading', { level: 3, name: 'Couple · Wed' }).first()).toBeVisible();
      // The Cells its leaders lead are scanned too (decision 0463): the mock's counts leave one
      // Cell in its care that it does not lead. One is opened, so its members are scanned as
      // well (decision 0468).
      await expect(page.getByRole('heading', { level: 2, name: 'Led by your leaders' })).toBeVisible();
      await page.locator('button[aria-expanded="false"]').first().click();
      await expect(page.getByText('Rosalinda Ocampo')).toBeVisible();
    },
  },
  {
    // Asking for a new Cell (section 10), the tab beside My Cell (decision 0457): the person
    // picker, the three members and their ⓘ, two radio groups and a time field.
    name: 'my cell, asking for a new cell',
    route: '/my-cell/new',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockScreens(page, 'RECORDING');
      await mockCells(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByLabel('Time', { exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'About the members' }).click();
      await expect(page.getByText('Someone new is added first, under Add People.')).toBeVisible();
    },
  },
  {
    // All four states in one month: met, did not meet, moved, and the one that
    // is not a status at all.
    name: 'cell meetings',
    route: '/cells/3f1b7c6e-0000-4000-8000-000000000101/meetings',
    // The route this scan stands for, since the visited one carries an
    // identifier and the app directory declares a dynamic segment.
    pattern: '/cells/[id]/meetings',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockCellMeetings(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('heading', { name: 'Youth · Saturdays 7:00 pm' })).toBeVisible();
      // Filtered to what is visible: the rows render as a table from `lg` and as cards
      // below it, so each word is in the page twice and one copy is hidden.
      await expect(
        page.getByText('Not recorded', { exact: true }).filter({ visible: true }),
      ).toBeVisible();
      await expect(
        page.getByText('Did not meet', { exact: true }).filter({ visible: true }),
      ).toBeVisible();
    },
  },
  {
    // "Change when it meets", the schedule change as a dialog over the Cell's page: seven
    // day radios, the time, and what the Cell meets on now.
    name: 'cell meetings, changing when it meets',
    route: '/cells/3f1b7c6e-0000-4000-8000-000000000101/meetings',
    pattern: '/cells/[id]/meetings',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      // Change when it meets and Change category are offered only with this capability.
      await mockGrants(page, ['cell.manage_configuration']);
      await mockCellMeetings(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('heading', { name: 'Youth · Saturdays 7:00 pm' })).toBeVisible();
      await page.getByRole('button', { name: 'Change Schedule' }).click();
      const dialog = page.getByRole('dialog', { name: 'Change when CELL-000007 meets' });
      await expect(dialog.getByRole('radio', { name: 'Wednesday' })).toBeVisible();
      await expect(dialog.getByText(/^Meets now on/)).toBeVisible();
    },
  },
  {
    // The recording form, with a member nobody has marked. That row is the state
    // worth scanning: it is a third state beside present and absent, and it must
    // reach the leader as a choice rather than as a pre-selected Absent.
    name: 'record a cell meeting',
    route: '/cells/3f1b7c6e-0000-4000-8000-000000000101/meetings/2026-06-27',
    pattern: '/cells/[id]/meetings/[date]',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockMeetingRoster(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('heading', { name: 'Saturday 27 June' })).toBeVisible();
      await expect(page.getByText('2 members still to mark.')).toBeVisible();
    },
  },
  {
    // A recorded meeting as an account that may correct it sees it: the marks locked,
    // and the edit offered (decision 0246). The locked radios are the new content.
    name: 'record a cell meeting, recorded',
    route: '/cells/3f1b7c6e-0000-4000-8000-000000000101/meetings/2026-06-27',
    pattern: '/cells/[id]/meetings/[date]',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockCellCorrector(page);
      await mockRecordedMeetingRoster(page, 'HELD');
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('button', { name: 'Edit' })).toBeVisible();
    },
  },
  {
    // The same meeting once "Edit meeting" is pressed: the reason field and the
    // pinned Save bar appear.
    name: 'record a cell meeting, editing',
    route: '/cells/3f1b7c6e-0000-4000-8000-000000000101/meetings/2026-06-27',
    pattern: '/cells/[id]/meetings/[date]',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockCellCorrector(page);
      await mockRecordedMeetingRoster(page, 'HELD');
    },
    async arrange(page: import('@playwright/test').Page) {
      await page.getByRole('button', { name: 'Edit' }).click();
      await expect(page.getByLabel('Why is this changing? (optional)')).toBeVisible();
    },
  },
  {
    // A meeting recorded as did not meet: its reason and note, read-only.
    name: 'record a cell meeting, not held',
    route: '/cells/3f1b7c6e-0000-4000-8000-000000000101/meetings/2026-06-27',
    pattern: '/cells/[id]/meetings/[date]',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockRecordedMeetingRoster(page, 'NOT_HELD');
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByText('Why: Weather or calamity')).toBeVisible();
    },
  },
  {
    // A meeting whose day has not come: no marks and no Save bar (decision 0238).
    name: 'record a cell meeting, not yet',
    route: '/cells/3f1b7c6e-0000-4000-8000-000000000101/meetings/2026-06-27',
    pattern: '/cells/[id]/meetings/[date]',
    async before(page: import('@playwright/test').Page) {
      // 10:00 on 20 June in Manila, a week before the meeting.
      await page.clock.setFixedTime(new Date('2026-06-20T02:00:00Z'));
      await mockSignedIn(page);
      await mockMeetingRoster(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByText('Not yet', { exact: true })).toBeVisible();
    },
  },
  {
    // Recorded marks unlocked for an account that may correct them, with the reason field.
    name: 'dcc checklist, changing recorded marks',
    route: '/dcc/3f1b7c6e-0000-4000-8000-000000000501',
    pattern: '/dcc/[id]',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockGrants(page, ['dcc.correct_subtree']);
      await mockDccRoster(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await page.getByRole('button', { name: 'Edit' }).click();
      await expect(page.getByLabel('Why is this changing? (optional)')).toBeVisible();
    },
  },
  {
    // A Sunday whose month has closed: the recorded mark shown in a disabled group.
    name: 'dcc checklist, closed Sunday',
    route: '/dcc/3f1b7c6e-0000-4000-8000-000000000501',
    pattern: '/dcc/[id]',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockClosedDccRoster(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByText('This Sunday takes no record')).toBeVisible();
    },
  },
  {
    // The two Senior Pastors' reports, # of cells (decisions 0326 and 0327).
    name: 'reports, # of cells',
    route: '/reports/number-of-cells',
    async before(page: import('@playwright/test').Page) {
      await page.clock.setFixedTime(new Date('2026-10-08T02:00:00Z'));
      await mockSignedIn(page);
      await mockScreens(page, 'SENIOR_PASTOR');
      await mockChurchCounts(page);
      await mockTrends(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('region', { name: 'Number of Cell Groups' }).getByRole('term').first()).toBeVisible();
    },
  },
  {
    // The two Senior Pastors' reports, # of cell leaders (decisions 0326 and 0327).
    name: 'reports, # of cell leaders',
    route: '/reports/number-of-cell-leaders',
    async before(page: import('@playwright/test').Page) {
      await page.clock.setFixedTime(new Date('2026-10-08T02:00:00Z'));
      await mockSignedIn(page);
      await mockScreens(page, 'SENIOR_PASTOR');
      await mockChurchCounts(page);
      await mockTrends(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('region', { name: 'Number of Cell Leaders' }).getByRole('term').first()).toBeVisible();
    },
  },
  {
    // The two Senior Pastors' reports, # of people (decisions 0326 and 0327).
    name: 'reports, # of people',
    route: '/reports/number-of-people',
    async before(page: import('@playwright/test').Page) {
      await page.clock.setFixedTime(new Date('2026-10-08T02:00:00Z'));
      await mockSignedIn(page);
      await mockScreens(page, 'SENIOR_PASTOR');
      await mockChurchCounts(page);
      await mockTrends(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('region', { name: 'Number of people' }).getByRole('term').first()).toBeVisible();
    },
  },
  {
    // The two Senior Pastors' trends (decisions 0326 and 0327).
    name: 'trends',
    route: '/trends',
    async before(page: import('@playwright/test').Page) {
      await page.clock.setFixedTime(new Date('2026-10-08T02:00:00Z'));
      await mockSignedIn(page);
      await mockScreens(page, 'SENIOR_PASTOR');
      await mockChurchCounts(page);
      await mockTrends(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('checkbox', { name: 'Whole Church' })).toBeVisible();
    },
  },
  {
    // Where a leader lands: outstanding work above the numbers (section 19).
    // It opens on Awaiting a record, Cell Group first (decision 0290).
    name: 'dashboard',
    route: '/dashboard',
    before: mockDashboard,
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('region', { name: 'Update Records' })).toBeVisible();
      // A Cell meeting's row, the half the screen opens on. A Sunday's row is behind
      // DCC and is scanned under "dashboard, own DCC checklist".
      await expect(
        page.getByRole('link', { name: /^Record Young Pro · Sat,/ }),
      ).toBeVisible();
      // **The heading renders before any query resolves**, so the scan waits for the buttons'
      // counts too: without them axe would scan buttons whose count boxes had not arrived.
      const lists = page.getByRole('group', { name: 'Outstanding work' });
      await expect(lists.getByRole('button', { name: /^Update Records\s*\d+$/ })).toBeVisible();
      await expect(page.getByText('Loading…')).toHaveCount(0);
    },
  },
  {
    // The queue's branch view (decision 0258): a downline leader's meeting. A whole-church
    // reader's, a Full view leader having none (decision 0382).
    name: 'dashboard, people I oversee',
    route: '/dashboard',
    async before(page: import('@playwright/test').Page) {
      await mockDashboard(page);
      await mockWholeChurchReader(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await page.getByRole('radio', { name: 'Leaders Under Me' }).check();
      // Opened, so the scan reaches a leader's rows as well as the lines (decision 0311).
      await page.getByRole('button', { name: 'Ana Lim' }).click();
      await expect(
        page.getByRole('link', { name: /^Record Young Pro · Fri,/ }),
      ).toBeVisible();
    },
  },
  {
    // The reader's own DCC checklist across the month, under DCC,
    // with the Sundays still awaiting a record above it.
    name: 'dashboard, own DCC checklist',
    route: '/dashboard',
    before: mockDashboard,
    async arrange(page: import('@playwright/test').Page) {
      await page
        .getByRole('group', { name: 'Update Records' })
        .getByRole('button', { name: /^DCC/ })
        .click();
      await expect(page.getByRole('link', { name: /^Record DCC · / }).first()).toBeVisible();
      await expect(page.getByRole('table', { name: /Your DCC checklist by Sunday/ })).toBeVisible();
    },
  },
  {
    // Record's second list (decision 0290), laid out as DCC Records Due is (decision 0368):
    // the filter bar with Late only, then a table from lg and a card per Cell below it.
    name: 'dashboard, cells behind',
    route: '/dashboard',
    async before(page: import('@playwright/test').Page) {
      await mockDashboard(page);
      await mockPendingCg(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await chooseRecordList(page, /^CG Records Due/);
      await expect(page.getByRole('heading', { name: 'CG Records Due' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Carlo Reyes' }).filter({ visible: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Late only' })).toBeVisible();
    },
  },
  {
    // Record's third list, section 20's attention list (decisions 0232 and 0290).
    name: 'people, awaiting leader assignment',
    route: '/people/awaiting-leader',
    before: mockDashboard,
    async arrange(page: import('@playwright/test').Page) {
      // A tab of People since decision 0381.
      await expect(page.getByRole('link', { name: 'Amihan Bacani' }).first()).toBeVisible();
    },
  },
  {
    // People's fourth tab (decision 0397), read-only for a Full view leader.
    name: 'people, absent three months',
    route: '/people/absent',
    before: mockDashboard,
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('link', { name: 'Dalisay Ocampo' }).first()).toBeVisible();
    },
  },
  {
    // Section 15's people-without-a-Cell list (decision 0233), a tab of Cells since decision 0381.
    name: 'cells, awaiting cg assignment',
    route: '/cells?view=NOCELL',
    before: mockDashboard,
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('link', { name: 'Bituin Carreon' }).first()).toBeVisible();
    },
  },
  {
    // The chain from the Network root down, with the root named in words.
    name: 'pastoral network',
    route: '/people/3f1b7c6e-0000-4000-8000-000000000601/network',
    pattern: '/people/[id]/network',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockPeople(page);
      await mockPastoralPath(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('heading', { name: 'Corazon Villanueva' })).toBeVisible();
      await expect(page.getByText('Network root')).toBeVisible();
    },
  },
  {
    // The DCC month page, unlinked since 23 Oct and offered to no account since decision 0379
    // (owner, 2026-10-27): its address shows the note.
    name: 'your month',
    route: '/dcc',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('heading', { name: 'This page isn’t part of your screens' })).toBeVisible();
    },
  },
  {
    // The Branch screen is replaced (decision 0364) and offered to no account (decision 0379):
    // its address shows the note naming the account's screens.
    name: 'network',
    route: '/network',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('heading', { name: 'This page isn’t part of your screens' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Go to your start screen' })).toBeVisible();
    },
  },
  {
    // # of People under Reports (decisions 0364 and 0376): the month control, the box, a named
    // row, an unnamed one, the reader's own row and the total.
    name: 'number of people',
    route: '/reports/number-of-people',
    async before(page: import('@playwright/test').Page) {
      await page.clock.setFixedTime(new Date('2026-10-08T02:00:00Z'));
      await mockSignedIn(page);
      await mockBranchPeople(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('heading', { name: 'Your Disciples' })).toBeVisible();
      // A name, not a link (decision 0380).
      await expect(page.getByRole('cell', { name: 'Consuelo Bautista' })).toBeVisible();
    },
  },
  {
    // A Full view leader's # of Cell Groups (decision 0380): the month control, the four boxes,
    // the named rows, an unnamed one, the reader's own row and the total.
    name: 'number of cell groups, own branch',
    route: '/reports/number-of-cells',
    async before(page: import('@playwright/test').Page) {
      await page.clock.setFixedTime(new Date('2026-10-08T02:00:00Z'));
      await mockSignedIn(page);
      await mockBranchCounts(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('heading', { name: 'Your Disciples' })).toBeVisible();
      await expect(page.getByRole('cell', { name: 'Consuelo Bautista' })).toBeVisible();
    },
  },
  {
    // A Full view leader's Last 12 months (decision 0380): the view switch, one line and the
    // closed figures.
    name: 'last 12 months, own branch',
    route: '/trends',
    async before(page: import('@playwright/test').Page) {
      await page.clock.setFixedTime(new Date('2026-10-08T02:00:00Z'));
      await mockSignedIn(page);
      await mockBranchTrends(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('heading', { name: 'CG Attendance · Your Disciples' })).toBeVisible();
      await expect(page.getByText('Show the figures')).toBeVisible();
    },
  },
  {
    // The address # of People had under People (decision 0364) forwards to Reports (decision
    // 0376); scanned where it lands.
    name: 'number of people, old address',
    route: '/people/number-of-people',
    async before(page: import('@playwright/test').Page) {
      await page.clock.setFixedTime(new Date('2026-10-08T02:00:00Z'));
      await mockSignedIn(page);
      await mockBranchPeople(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page).toHaveURL(/\/reports\/number-of-people$/);
      await expect(page.getByRole('cell', { name: 'Consuelo Bautista' })).toBeVisible();
    },
  },
  ...(['/growth/conquest', '/reports/conquest'] as const).map((route) => ({
    // Conquest's two old addresses forward to its own (decision 0407); scanned where they land.
    name: `conquest, old address ${route}`,
    route,
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockWholeChurchReader(page);
      await mockConquest(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page).toHaveURL(/\/conquest$/);
      await expect(page.getByRole('link', { name: 'Dalisay Soriano' }).first()).toBeVisible();
    },
  })),
  {
    // The Family Tree tab (decision 0341), the reader's line open and one disciple's opened,
    // so the nested outline and both states of the disclosure button are checked.
    name: 'family tree',
    route: '/family-tree',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockNetworkTree(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await page.getByRole('button', { name: 'Show Consuelo Bautista’s disciples' }).click();
      await expect(page.getByRole('link', { name: 'Teresita Alcantara' })).toBeVisible();
    },
  },
  {
    // Two members, each removable behind a confirmation, under the Add a member button.
    name: 'cell members',
    route: '/cells/3f1b7c6e-0000-4000-8000-000000000101/members',
    pattern: '/cells/[id]/members',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockCellMeetings(page);
      await mockCellMembers(page);
      await mockPastoralPath(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('heading', { name: 'Rosalinda Ocampo' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Add Member' })).toBeVisible();
    },
  },
  {
    // The confirmation, which renders new content and so is its own scanned state.
    name: 'cell members, confirming a removal',
    route: '/cells/3f1b7c6e-0000-4000-8000-000000000101/members',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      // Removing needs `cell.move_members` (decision 0357).
      await mockGrants(page, ['cell.move_members']);
      await mockCellMeetings(page);
      await mockCellMembers(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await page.getByRole('button', { name: 'Remove' }).first().click();
      // The row's Remove and the confirmation's share one name (decision 0416).
      await expect(page.getByRole('button', { name: 'Remove' })).toHaveCount(2);
      await expect(page.getByText(/Past months keep counting them/).filter({ visible: true })).toBeVisible();
    },
  },
  {
    name: 'cell members, none yet',
    route: '/cells/3f1b7c6e-0000-4000-8000-000000000101/members',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockCellMeetings(page);
      await mockCellMembersEmpty(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByText('This Cell has no members yet.')).toBeVisible();
    },
  },
  {
    // The Add a member dialog: the church-wide person search, searched, with a result.
    name: 'cell members, adding a member',
    route: '/cells/3f1b7c6e-0000-4000-8000-000000000101/members',
    pattern: '/cells/[id]/members',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockPeople(page);
      await mockCellMeetings(page);
      await mockCellMembers(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('heading', { name: 'Rosalinda Ocampo' })).toBeVisible();
      await page.getByRole('button', { name: 'Add Member' }).click();
      const dialog = page.getByRole('dialog', { name: 'Add a member to CELL-000007' });
      await dialog.getByLabel('Search for a person by name').fill('Marilou');
      await dialog.getByRole('button', { name: 'Search people' }).click();
      await expect(dialog.getByRole('button', { name: 'Choose' }).first()).toBeVisible();
    },
  },
  {
    // A Full view leader's CG Attendance over a month (decision 0340): the coverage line, the
    // branch's cards, then the reader's direct 12, their own Cell groups, both conditional
    // lines and the Total.
    name: 'cell attendance report',
    route: '/reports/cells',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockCellTwelve(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      // One control panel with its note and no coverage line (decision 0363), the note
      // saying As of today (decision 0451), then the disciples' table, and the tabs.
      await expect(page.getByText(AS_OF_TODAY).first()).toBeVisible();
      await expect(page.getByRole('region', { name: 'Your Disciples' })).toBeVisible();
      // One table at every width (decision 0451): the line in full, or short on a phone with
      // its full words for a screen reader.
      await expect(page.getByText(/^Counted under more than one leader/).first()).toBeAttached();
      await expect(page.getByText('Loading…')).toHaveCount(0);
      await expect(
        page.getByRole('navigation', { name: 'Which report' }).locator('a[aria-current="page"]'),
      ).toHaveText('CG Attendance');
    },
  },
  {
    // My 12 over a week (decision 0293), its period button pressed.
    name: 'cell attendance report, week',
    route: '/reports/cells?period=week',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockCellTwelve(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(
        page.getByRole('group', { name: 'Report period' }).getByRole('button', { name: 'Weekly' }),
      ).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByRole('region', { name: 'Your Disciples' })).toBeVisible();
      await expect(page.getByText('Loading…')).toHaveCount(0);
    },
  },
  {
    // A whole-church reader: the Network roots as rows, each named by the pastor with their
    // Network beside (decision 0294), and no row of their own.
    name: 'cell attendance report, whole church',
    route: '/reports/cells',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockWholeChurchReader(page);
      await mockCellTwelve(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('link', { name: "Aurora Dizon · Women's" })).toBeVisible();
      await expect(page.getByText('Loading…')).toHaveCount(0);
    },
  },
  {
    // SUYNL under Reports (decisions 0292 and 0296): the Next Encounter card with both
    // halves and its link to the seasons, three read-only cards, and a link to Growth.
    name: 'suynl report',
    route: '/reports/suynl',
    async before(page: import('@playwright/test').Page) {
      await page.clock.setFixedTime(new Date('2026-09-26T02:00:00Z'));
      await mockSignedIn(page);
      // Encounter Readiness is a whole-church reader's (decisions 0380 and 0379).
      await mockWholeChurchReader(page);
      await mockSuynl(page);
      await mockEncounterSeasons(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      // The heading line, not shown on a phone (decision 0451).
      await expect(page.getByText(/^Who is getting ready for the next Encounter/)).toBeAttached();
      await expect(page.getByRole('heading', { name: 'Next Encounter · December 2026' })).toBeVisible();
      await expect(page.getByText('11 Dec – 13 Dec 2026')).toBeVisible();
      await expect(page.getByRole('link', { name: 'Every Encounter season' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Tick lessons in Growth' })).toBeVisible();
      // The readiness table (decision 0297), a leader's: their 12, You and the Total.
      await expect(page.getByRole('table', { name: 'My 12 · SUYNL readiness' })).toBeVisible();
      await expect(page.getByRole('cell', { name: 'You', exact: true })).toBeVisible();
    },
  },
  {
    // A readiness row opened: the people behind it, grouped by column (decision 0297).
    name: 'suynl report, a row opened',
    route: '/reports/suynl',
    async before(page: import('@playwright/test').Page) {
      await page.clock.setFixedTime(new Date('2026-09-26T02:00:00Z'));
      await mockSignedIn(page);
      // Encounter Readiness is a whole-church reader's (decisions 0380 and 0379).
      await mockWholeChurchReader(page);
      await mockSuynl(page);
      await mockEncounterSeasons(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      const name = page.getByRole('button', { name: 'Arturo Buenaventura', exact: true });
      await name.click();
      await expect(name).toHaveAttribute('aria-expanded', 'true');
      await expect(page.getByText('1–6 lessons: Diosdado Cruz (3) · Epifania Reyes (1)')).toBeVisible();
    },
  },
  {
    // The whole church's readiness table: the two pastors' rows by Network, no You row, and
    // the line for anybody in neither branch (decision 0297).
    name: 'suynl report, whole church',
    route: '/reports/suynl',
    async before(page: import('@playwright/test').Page) {
      await page.clock.setFixedTime(new Date('2026-09-26T02:00:00Z'));
      await mockSignedIn(page);
      await mockWholeChurchReader(page);
      await mockSuynl(page);
      await mockSuynlReadiness(page, { view: 'church', elsewhere: true });
      await mockEncounterSeasons(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('button', { name: 'Honorio Villanueva · Men’s' })).toBeVisible();
      await expect(page.getByText('Under neither pastor')).toBeVisible();
    },
  },
  {
    // A leader opened from the readiness table: their 12, their own row by name, and the way
    // back (decision 0297).
    name: 'suynl report, one leader',
    route: `/reports/suynl?leader=${READINESS_ARTURO_ID}`,
    async before(page: import('@playwright/test').Page) {
      await page.clock.setFixedTime(new Date('2026-09-26T02:00:00Z'));
      await mockSignedIn(page);
      // Encounter Readiness is a whole-church reader's (decisions 0380 and 0379).
      await mockWholeChurchReader(page);
      await mockSuynl(page);
      await mockEncounterSeasons(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(
        page.getByRole('table', { name: 'Arturo Buenaventura’s 12 · SUYNL readiness' }),
      ).toBeVisible();
      await expect(page.getByRole('link', { name: 'Back to your report' })).toBeVisible();
    },
  },
  {
    // The card with no weekend to show: the sentence a reader in no Network is given.
    name: 'suynl report, no network',
    route: '/reports/suynl',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      // Encounter Readiness is a whole-church reader's (decisions 0380 and 0379).
      await mockWholeChurchReader(page);
      await mockSuynl(page);
      await mockEncounterSeasons(page, { shows: 'NEITHER' });
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByText('You are in no Network, so no Encounter God Weekend is shown.')).toBeVisible();
    },
  },
  // Equipping (section 29, decision 0499), as a Registrar sees it.
  {
    name: 'equipping registration',
    route: '/equipping/registration',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockRegistrar(page);
      await mockEquipping(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('table', { name: /Registered for Life Class/ })).toBeVisible();
    },
  },
  {
    // The Register dialog searched, with a Choose button on each person found (owner,
    // 2026-11-20, option B).
    name: 'equipping registration, searching',
    route: '/equipping/registration',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockRegistrar(page);
      await mockEquipping(page);
      await mockRegistrationSearch(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await page.getByRole('button', { name: 'Register for Life Class' }).click();
      const dialog = page.getByRole('dialog', { name: 'Register for Life Class' });
      await dialog.getByLabel('Person').fill('wil');
      await dialog.getByRole('button', { name: 'Search' }).click();
      await expect(dialog.getByRole('button', { name: 'Choose Wilma Santos' })).toBeVisible();
    },
  },
  {
    name: 'equipping enrollment',
    route: '/equipping/enrollment',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockRegistrar(page);
      await mockEquipping(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      // A table from `sm` and a card each on a phone (decision 0499), so the heading is what
      // every width shows.
      await expect(page.getByRole('heading', { name: /^Ready to enroll/ })).toBeVisible();
    },
  },
  {
    // The Admin's In the class from, its first lesson chosen and the reason asked (decision 0524).
    name: 'equipping enrollment, in the class from',
    route: '/equipping/enrollment',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockRegistrar(page);
      const grant = (capability: string) => ({
        capability,
        scope_type: 'WHOLE_CHURCH',
        scope_network: null,
        read_only: false,
        source: 'ROLE',
      });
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
      await mockEquipping(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      const box = page.getByRole('group', { name: /In the class from/ });
      await box.getByRole('radio', { name: /^Its first lesson/ }).check();
      await expect(box.getByLabel('Reason')).toBeVisible();
    },
  },
  // Final grades (decision 0508): the Registrar's page, its posting dialog, and a class's grades
  // as its Coordinator checks them.
  {
    name: 'equipping final grades',
    route: '/equipping/final-grades',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockRegistrar(page);
      await mockFinalGrades(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      // A table from `lg` and a card each below it, so the button is what every width shows.
      await expect(page.getByRole('button', { name: 'Post Life Class A…' })).toBeVisible();
    },
  },
  {
    name: 'equipping final grades, posting',
    route: '/equipping/final-grades',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockRegistrar(page);
      await mockFinalGrades(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await page.getByRole('button', { name: 'Post Life Class A…' }).click();
      await expect(page.getByRole('dialog', { name: 'Post Life Class A?' })).toBeVisible();
    },
  },
  {
    name: "equipping classes, a class's grades",
    route: `/equipping/classes/${ATTENDANCE_IDS.classId}/grades`,
    pattern: '/equipping/classes/[id]/grades',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockCoordinator(page);
      await mockFinalGrades(page, 'WAITING_COORDINATOR');
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('button', { name: 'Mark as checked' })).toBeVisible();
    },
  },
  // The Encounter (decision 0507): before the weekend, and from its first day.
  ...(
    [
      {
        name: 'equipping encounter',
        phase: 'ENROLLING',
        heading: /^Cleared/,
      },
      {
        name: 'equipping encounter, who came',
        phase: 'RECORDING',
        heading: /^Who came/,
      },
    ] as const
  ).map((state) => ({
    name: state.name,
    route: '/equipping/encounter',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockRegistrar(page);
      await mockEncounter(page, state.phase);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('heading', { name: state.heading })).toBeVisible();
    },
  })),
  {
    // The Coordinator's Classes (decision 0501): a table from `lg`, a card each below it.
    name: 'equipping classes',
    route: '/equipping/classes',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockCoordinator(page);
      await mockCoordinatedClasses(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.locator('text=Not named yet >> visible=true').first()).toBeVisible();
    },
  },
  ...(
    [
      // A class's Edit with its Guides, a search for one answered with a Choose button
      // (decision 0501, point 8).
      {
        name: 'equipping classes, editing a class',
        open: 'Edit',
        async then(page: import('@playwright/test').Page) {
          const guides = page.getByRole('dialog').getByRole('region', { name: 'Guides' });
          await guides.getByRole('button', { name: 'Add a Guide' }).click();
          await guides.getByLabel('Add a Guide').fill('Jose');
          await guides.getByLabel('Add a Guide').press('Enter');
          await expect(guides.getByRole('button', { name: 'Choose Josefina Uy' })).toBeVisible();
        },
      },
      // A class's students, each with their Cell leader, Guide and Swap Guide.
      {
        name: "equipping classes, a class's students",
        open: 'Students',
        async then(page: import('@playwright/test').Page) {
          await expect(page.getByRole('dialog').getByText('No Guide yet')).toBeVisible();
        },
      },
    ] as const
  ).map((state) => ({
    name: state.name,
    route: '/equipping/classes',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockCoordinator(page);
      await mockCoordinatedClasses(page);
      await mockClassGuides(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await page.locator(`button:has-text("${state.open}") >> visible=true`).first().click();
      await state.then(page);
    },
  })),
  // A Teacher's Equipping (decision 0503): their classes grouped Classes you teach and Classes
  // you guide, on the recording screens.
  {
    name: 'equipping teach',
    route: '/equipping/teach',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockTeacher(page, 'RECORDING');
      await mockMyClasses(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('region', { name: 'Classes you guide' })).toBeVisible();
    },
  },
  // A leader's people in the school, a card each with its register (decision 0504).
  {
    name: 'equipping teach, your people',
    route: '/equipping/teach',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockTeacher(page, 'RECORDING');
      await mockMyClasses(page);
      await mockSchoolPeople(page, true);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('region', { name: 'Your people in Life Class' })).toBeVisible();
    },
  },
  // A class's attendance and its make-up dialog: the lesson row, the ticks, Make-ups still owed
  // and the register (decision 0503).
  ...(
    [
      {
        name: 'equipping teach, a class',
        async then(page: import('@playwright/test').Page) {
          await expect(page.getByRole('heading', { name: /Make-ups still owed/ })).toBeVisible();
        },
      },
      {
        name: 'equipping teach, recording a make-up',
        async then(page: import('@playwright/test').Page) {
          await page.getByRole('button', { name: 'Record make-up' }).click();
          await expect(page.getByRole('dialog', { name: /Make-up for/ })).toBeVisible();
        },
      },
    ] as const
  ).map((state) => ({
    name: state.name,
    route: `/equipping/teach/${ATTENDANCE_IDS.classId}`,
    pattern: '/equipping/teach/[id]',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockTeacher(page, 'RECORDING');
      await mockMyClasses(page);
      await mockClassAttendance(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await state.then(page);
    },
  })),
  {
    // A Guide's class (decision 0505): read only, with the line naming who missed the last two
    // lessons.
    name: "equipping teach, a Guide's class",
    route: `/equipping/teach/${ATTENDANCE_IDS.classId}`,
    pattern: '/equipping/teach/[id]',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockTeacher(page, 'RECORDING');
      await mockMyClasses(page);
      await mockClassAttendance(page, { role: 'GUIDE', missedTwice: true });
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('region', { name: /Missed the last two lessons/ })).toBeVisible();
    },
  },
  {
    // The Encounter seasons list (decision 0296) as a leader reads it: their own Network's
    // half, and the sentence saying who may change it.
    name: 'encounter seasons',
    route: '/growth/training/encounters',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockEncounterSeasons(page, { shows: 'MENS' });
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('table', { name: 'Encounter seasons' })).toBeVisible();
      await expect(page.getByText('An administrator sets these dates in Admin, under Settings.')).toBeVisible();
    },
  },
  {
    // An administrator's view: every column, an Edit per season, and Add.
    name: 'encounter seasons, administrator',
    route: '/admin?tab=settings',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockAccountsAdministrator(page);
      await mockSettings(page);
      await mockEncounterSeasons(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('button', { name: 'Edit December 2026' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Add an Encounter season' })).toBeVisible();
    },
  },
  {
    // Adding a season: the Men and Women fieldsets, four date fields and their hints.
    name: 'encounter seasons, adding a season',
    route: '/admin?tab=settings',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockAccountsAdministrator(page);
      await mockSettings(page);
      await mockEncounterSeasons(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await page.getByRole('button', { name: 'Add an Encounter season' }).click();
      await page.getByLabel('Men’s Encounter starts', { exact: true }).fill('2027-04-02');
      await expect(page.getByRole('group', { name: 'Women' })).toBeVisible();
      await expect(page.getByText(/exactly 5 \(26 Feb 2027\)/)).toBeVisible();
    },
  },
  {
    // A save the API refused: its message in the form, and the form kept.
    name: 'encounter seasons, refused',
    route: '/admin?tab=settings',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockAccountsAdministrator(page);
      await mockSettings(page);
      await mockEncounterSeasons(page, { outcome: 'refused' });
    },
    async arrange(page: import('@playwright/test').Page) {
      await page.getByRole('button', { name: 'Edit December 2026' }).click();
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(
        page
          .getByRole('region', { name: 'Encounter seasons' })
          .getByRole('alert')
          .filter({ hasText: /\S/ }),
      ).toContainText('five weeks before');
    },
  },
  {
    // Training under Reports: six read-only cards and section 28's sentence.
    name: 'training report',
    route: '/reports/training',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      // A whole-church reader's: a Full view leader is shown the note (decisions 0360 and 0379).
      await mockWholeChurchReader(page);
      await mockTraining(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      // The heading line, not shown on a phone (decision 0451).
      await expect(page.getByText(/^Training for the 4 people/)).toBeAttached();
      await expect(page.getByText('A count of graduations in a period counts only the dated ones.')).toBeVisible();
    },
  },
  {
    // One leader opened from that table: the switch is gone, the table shows their branch,
    // and a link returns to the reader's own report.
    name: 'cell attendance report, one leader',
    route: '/reports/cells?month=2026-06-01&leader=3f1b7c6e-0000-4000-8000-000000000701',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockCellTwelve(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      // That leader's 12, with no Cell of their own: the row carries no numbers.
      await expect(page.getByRole('link', { name: 'Back to your report' })).toBeVisible();
      await expect(page.getByRole('region', { name: /’s Disciples$/ })).toBeVisible();
      // In full, or on a phone short with its full words for a screen reader (decision 0451).
      await expect(page.getByText(/no Cell of (your|their) own/).first()).toBeAttached();
    },
  },
  {
    // The note under the controls, its Sundays naming the removed one (section 9 requires a
    // removal to be explained rather than left as a smaller number; decision 0363), My 12 with
    // the reader alone as "You", and How often people came, Monthly's alone (decision 0294).
    name: 'dcc figures report',
    route: '/reports/dcc',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockDccTwelve(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('heading', { name: 'Reports', exact: true })).toBeVisible();
      // The note: As of today and the Sunday with no service (decision 0451).
      await expect(page.getByText(/^As of today, \d{1,2} [A-Z][a-z]{2} · Sunday 14 June not counted$/)).toBeVisible();
      await expect(page.getByRole('region', { name: 'Your Disciples' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'How often people came' })).toBeVisible();
    },
  },
  {
    // One Network chosen by a whole-church reader (decision 0294): the Network's own total by
    // membership, the Total row alone, and Figures for offering the Networks and the pastors.
    name: 'dcc figures report, one network',
    route: '/reports/dcc?network=MENS',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockWholeChurchReader(page);
      await mockDccTwelve(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('heading', { name: /^Men's Network · / })).toBeVisible();
      await expect(page.getByText('10 of 12 records filed in the month')).toBeVisible();
    },
  },
  {
    // One person already recorded and one not, which is what section 9 means by a
    // checklist whose lines mostly repeat what is already there.
    name: 'dcc checklist',
    route: '/dcc/3f1b7c6e-0000-4000-8000-000000000501',
    pattern: '/dcc/[id]',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockDccRoster(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('heading', { name: 'Sunday 7 June' })).toBeVisible();
      await expect(page.getByText('Not recorded yet')).toBeVisible();
    },
  },
  {
    // SUYNL (section 28): two count cards (decision 0386), ten boxes a person, a graduated row folded to
    // its date with Edit lessons, and a row the reader may not file for, which shows marks.
    // Everyone, because the opening view leaves the graduated row out (decision 0287); the
    // opening view is the one "withdrawing a lesson" scans below.
    name: 'growth suynl',
    route: '/growth/suynl?all=1',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockSuynl(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('button', { name: 'Edit' })).toBeVisible();
      await expect(
        page.getByRole('checkbox', { name: 'Lesson 3, Dalisay Soriano' }),
      ).toBeVisible();
      await expect(page.getByText('Another leader records these').filter({ visible: true })).toBeVisible();
      // SUYNL says nothing of those who have finished, even on everyone (decision 0386).
      await expect(
        page.getByRole('button', { name: 'Show only those still to finish' }),
      ).toHaveCount(0);
    },
  },
  {
    // An untick of a saved lesson, which renders the required reason box in the save bar.
    // On the opening view, which says nothing of those who have finished (decision 0386).
    name: 'growth suynl, withdrawing a lesson',
    route: '/growth/suynl',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockSuynl(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await page
        .getByRole('checkbox', { name: 'Lesson 2, filed 6 September 2026, Dalisay Soriano' })
        .uncheck();
      await expect(page.getByLabel('Why is this being withdrawn or changed? (required)')).toBeVisible();
      await expect(page.getByText(/finished all ten/)).toHaveCount(0);
    },
  },
  {
    // Training (section 28): six overlapping cards, a box per school with its saved date,
    // "2 of 5" and "All five", and a row the reader may not file for. Everyone, because the
    // opening view leaves the "All five" row out (decision 0287); "changing a date" below
    // scans the opening view.
    name: 'growth training',
    route: '/growth/training?all=1',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      // A whole-church reader's: a Full view leader is shown the note (decisions 0360 and 0379).
      await mockWholeChurchReader(page);
      await mockTraining(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(
        page.getByRole('checkbox', { name: 'Encounter, Ernani Pascual' }),
      ).toBeVisible();
      // Exact, because the line above the list says "finished all five" too (decision 0287).
      await expect(
        page.getByText('All five', { exact: true }).filter({ visible: true }),
      ).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'Show only those still to finish' }),
      ).toBeVisible();
    },
  },
  {
    // A saved date being changed: the date input in place of the date, and the reason box.
    name: 'growth training, changing a date',
    route: '/growth/training',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      // A whole-church reader's: a Full view leader is shown the note (decisions 0360 and 0379).
      await mockWholeChurchReader(page);
      await mockTraining(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await page
        .getByRole('button', { name: 'Change the date of Encounter, Dalisay Soriano, now 8 March 2026' })
        .click();
      await page
        .getByLabel('Date of Encounter, Dalisay Soriano, optional')
        .filter({ visible: true })
        .fill('2026-03-15');
      await expect(page.getByLabel('Why is this being withdrawn or changed? (required)')).toBeVisible();
    },
  },
  {
    // Conquest (section 27), read-only: four cards, and each goal as its month with today's
    // count beneath it, or how far it is, or "Not yet". No box and no save bar.
    name: 'growth conquest',
    // The Open a Cell tab, where a reached goal and one not yet reached are both shown (decision
    // 0489).
    route: '/conquest?goal=OPEN_A_CELL',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      // A whole-church reader's: a Full view leader is shown the note (decisions 0360 and 0379).
      await mockWholeChurchReader(page);
      await mockConquest(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByText('Reached', { exact: true }).locator('..')).toContainText('2');
      await expect(page.getByText('Reached Nov 2025').filter({ visible: true }).first()).toBeVisible();
      await expect(page.getByText('Not yet').filter({ visible: true })).toBeVisible();
    },
  },
  {
    // Decision 0422: a leader without Full view's people two levels down, a plain list.
    name: 'my people',
    route: '/people/mine',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockScreens(page, 'RECORDING');
      await mockMyPeople(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('heading', { name: '4 people in your care' })).toBeVisible();
    },
  },
  {
    // Decision 0419: what needs the administrator, as tiles and panels.
    name: 'admin',
    route: '/admin',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockAccountsAdministrator(page);
      await mockAdminArea(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(page.getByRole('link', { name: 'Review' })).toBeVisible();
      await expect(page.getByRole('region', { name: 'People and accounts' })).toContainText('1,284');
    },
  },
  {
    // Every account, searched and filtered by chips, a table from `lg` and cards below it.
    name: 'admin accounts',
    route: '/admin?tab=accounts',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockAccountsAdministrator(page);
      await mockAdminArea(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(
        page.getByRole('link', { name: 'Teofilo Ramos' }).filter({ visible: true }).first(),
      ).toBeVisible();
    },
  },
  {
    // The whole audit log in words (decision 0428), a table from `lg` and cards below it.
    name: 'admin audit log',
    route: '/admin?tab=audit',
    async before(page: import('@playwright/test').Page) {
      await mockSignedIn(page);
      await mockAccountsAdministrator(page);
      await mockAdminArea(page);
      await mockAuditLog(page);
    },
    async arrange(page: import('@playwright/test').Page) {
      await expect(
        page.getByRole('link', { name: 'Lorenzo Pascual' }).filter({ visible: true }).first(),
      ).toBeVisible();
    },
  },
] as const;

for (const theme of THEMES) {
  test.describe(`${theme} theme`, () => {
    test.use({ colorScheme: theme });

    for (const scan of SCANS) {
      test(`${scan.name} has no axe violations`, async ({ page }) => {
        if ('before' in scan && scan.before) {
          await scan.before(page);
        }

        await page.goto(scan.route);

        if ('arrange' in scan && scan.arrange) {
          await scan.arrange(page);
        }

        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze();

        expect(
          results.violations.map((violation) => ({
            id: violation.id,
            help: violation.help,
            nodes: violation.nodes.map((node) => node.target.join(' ')),
          })),
        ).toEqual([]);
      });
    }
  });
}

/**
 * WCAG 2.5.8: every interactive target is at least 24 by 24 CSS pixels.
 *
 * axe does not check this, and section 23 names it because Cell attendance is
 * recorded by tapping down a roster on a phone, often standing up. It is checked
 * here rather than left to the pull request's own statement, because it is one
 * of the four that *is* partly measurable, and this repository's standing
 * complaint about itself is rules with nothing able to fail on them.
 *
 * **One state relies on the criterion's own inline exception**, and it is named
 * in `TARGET_EXEMPT` below rather than quietly skipped. The exception is not
 * implemented as a rule — deciding whether a link is "inline" from the DOM is
 * guesswork — so a state that needs it is listed, with its reason, and the guard
 * beneath makes the list exhaustive.
 */
/**
 * Each route, the control that proves it has finished rendering, and how many
 * targets it owns.
 *
 * **The count is stated per route rather than asserted to be non-zero**, and
 * that is the whole of what makes this test non-vacuous. The skip link lives in
 * the root layout, so it matches on *every* route: a `> 0` guard is satisfied by
 * the layout alone and can never fail. Worse, `/session` renders `Loading…` with
 * no controls until `RequireSession` settles, so a sweep that measured
 * immediately would have passed on the skip link and never measured either
 * sign-out button.
 *
 * Targets are counted inside `<main>`, which excludes the skip link; it is
 * measured separately below, in the state it is offered in.
 */
const TARGET_SWEEP = [
  { name: 'sign-in', route: '/sign-in', settle: 'Sign in', minimum: 4 },
  { name: 'forgot-password', route: '/forgot-password', settle: 'Send Link', minimum: 3 },
  // The two links inside its sentences and "Back to sign in" (decision 0412).
  { name: 'privacy', route: '/privacy', settleRole: 'link' as const, settle: 'Back to sign in', minimum: 3 },
  {
    name: 'activate',
    route: '/activate?token=example-activation-token',
    settle: 'Activate account',
    minimum: 2,
  },
  {
    name: 'reset-password',
    route: '/reset-password?token=example-reset-token',
    settle: 'Save',
    minimum: 2,
  },
  {
    name: 'confirm-email',
    route: '/confirm-email?token=example-email-token',
    settle: 'Confirm Email',
    minimum: 1,
  },
  { name: 'session', route: '/session', settle: 'Sign Out Everywhere', minimum: 2 },
  // The search box and the Search button; the Add link left with decision 0526, adding being
  // the Add People tab. The nav lives in the header, outside `<main>`, and is counted on no
  // route.
  {
    name: 'people, before searching',
    route: '/people',
    settle: 'Search',
    minimum: 2,
  },
  // 5 Field inputs, 5 radios (2 sex + 3 civil status), the leader search input,
  // its Find button, and the submit button.
  { name: 'add a person', route: '/people/new', settle: 'Add Person', minimum: 13 },
  {
    name: 'person profile',
    route: `/people/${PERSON_IN_SCOPE.id}`,
    // Settled on a link: Edit details and Where they sit navigate. With the link to the
    // leader who pastors them, three; the Cell and DCC sections add more once they load.
    // No Move to another leader for this account, which may not move people.
    //
    // **Settled on the Growth frame's last link rather than on Edit details**, because the
    // frame renders nothing, not even "Loading…", until its lists answer, so the wait for
    // every pending section below cannot see it. Its one link, a Full view leader being shown
    // no Training half (decision 0360), makes four.
    settleRole: 'link' as const,
    settle: 'Open SUYNL',
    minimum: 4,
  },
  {
    name: 'edit a person',
    route: `/people/${PERSON_IN_SCOPE.id}/edit`,
    settle: 'Save',
    // Back link, 5 Field inputs, 3 civil-status radios, Save, Cancel.
    minimum: 11,
  },
  {
    // The search box and its button, the page's tabs, two month controls, a link per Cell in
    // both the table and the cards (the hidden rendering is counted too), and the pager's
    // two buttons: **twelve**, measured, since decision 0400 made the total a title rather
    // than two buttons. The month controls are icon-only and are the reason this state is
    // measured rather than exempted: an icon button is where a 24px target goes wrong.
    name: 'cells',
    route: '/cells',
    settleRole: 'link' as const,
    settle: 'Youth · Sat',
    minimum: 12,
  },
  {
    name: 'cell meetings',
    route: '/cells/3f1b7c6e-0000-4000-8000-000000000101/meetings',
    settleRole: 'heading' as const,
    settle: 'Youth · Saturdays 7:00 pm',
    // The back link, Members, Change when it meets, the two month controls, and a link
    // per meeting across the fixture's four.
    minimum: 9,
  },
  {
    // Back link, two status radios, two radios per member across two members, and
    // Save.
    //
    // **Settled on the roster heading rather than the page heading**, which renders
    // from the URL and is on screen before the roster arrives — so settling there
    // counted the controls of a page that had not loaded its members yet, and the
    // `minimum` caught it.
    name: 'record a cell meeting',
    route: '/cells/3f1b7c6e-0000-4000-8000-000000000101/meetings/2026-06-27',
    settleRole: 'heading' as const,
    settle: 'Who was there',
    minimum: 8,
  },
  {
    // Six tile links, two awaiting-a-record links, one attention link, two people
    // needing a leader, and that section's own link to the full list: **twelve**.
    //
    // **The floor is what the page owns, not what has loaded when the settle
    // resolves.** It was 8 — the six tiles plus the two rows the settle waits for —
    // which could not detect the loss of the awaiting-a-record section, the attention
    // row, or the very section the floor had just been raised for. That is this
    // file's fourth encounter with the same trap.
    name: 'dashboard',
    route: '/dashboard',
    // **Settled on a Cell meeting's Record button, not on the first heading.** The page
    // heading and the awaiting-a-record heading both render before the queries resolve,
    // so counting there counted six controls on a page that owns more.
    //
    // **Recounted for decision 0290 rather than decremented.** Record now shows one list
    // at a time and opens on Awaiting a record, Cell Group, so the attention lists'
    // names and their links are no longer on the page it opens on, and nothing is below
    // the queue but the month's cards. Measured on 2026-09-25: the four list buttons,
    // the two Cell Group / DCC buttons, the two "Whose" radios, the
    // two Cell rows' Record buttons twice over (the table and the cards are both in the
    // page, one of them hidden, and a hidden one is counted and not measured), See the
    // whole month, and the four month cards: **seventeen**. The cards went with decision 0343,
    // so **thirteen**.
    settleRole: 'link' as const,
    settle: 'Record Young Pro · Sat',
    // Two list buttons fewer since decision 0381, and the two Whose radios since decision 0382.
    minimum: 9,
  },
  {
    // Since decision 0381: the People tabs, then a name link per person. Settled on a name.
    name: 'people, awaiting leader assignment',
    route: '/people/awaiting-leader',
    settleRole: 'link' as const,
    settle: 'Amihan Bacani',
    minimum: 5,
  },
  {
    // Decision 0397: the People tabs, then a name link per person. Settled on a name.
    name: 'people, absent three months',
    route: '/people/absent',
    settleRole: 'link' as const,
    settle: 'Dalisay Ocampo',
    minimum: 6,
  },
  {
    // Since decision 0381: the Cells tabs, then a name link per person. Settled on a name.
    name: 'cells, awaiting cg assignment',
    route: '/cells?view=NOCELL',
    settleRole: 'link' as const,
    settle: 'Bituin Carreon',
    minimum: 4,
  },
  {
    // Back link and three people in the chain. The move moved to the profile.
    name: 'pastoral network',
    route: '/people/3f1b7c6e-0000-4000-8000-000000000601/network',
    settleRole: 'heading' as const,
    settle: 'Corazon Villanueva',
    minimum: 4,
  },
  {
    // The four Reports tabs (decision 0420), the two views and the month's two arrows:
    // **eight**; the names open nothing (decision 0380). Settled on the last name, which
    // renders from the data.
    name: 'number of people',
    route: '/reports/number-of-people',
    settleRole: 'cell' as const,
    settle: 'Efren Dimaculangan',
    minimum: 8,
  },
  {
    // The three People tabs, the open and closed disclosure buttons, each name link and Show
    // more. Settled on Show more, which renders only once the first generation has arrived.
    name: 'family tree',
    route: '/family-tree',
    settle: 'Show more',
    minimum: 6,
  },
  {
    // The back link, Add a member, and a name link and a Remove per member. Settled on a
    // member's own heading, which renders from the data, so the count runs after the list
    // arrived.
    name: 'cell members',
    route: '/cells/3f1b7c6e-0000-4000-8000-000000000101/members',
    settleRole: 'heading' as const,
    settle: 'Rosalinda Ocampo',
    minimum: 6,
  },
  {
    // A Full view leader's five report tabs, with no Cell Group / DCC switch (decision 0483), the
    // one switch's three, Weekly, Monthly and Last 12 months (decision 0398), and the
    // navigator's two: **ten**. No Figures
    // for, and the names of their 12 open nothing. Settled on the last name, which renders from
    // the data.
    name: 'cell attendance report',
    route: '/reports/cells',
    settleRole: 'cell' as const,
    settle: 'Teresita Alcantara',
    minimum: 10,
  },
  {
    // The same controls, and the Back link: **eleven**.
    name: 'cell attendance report, one leader',
    route: '/reports/cells?month=2026-06-01&leader=3f1b7c6e-0000-4000-8000-000000000701',
    settleRole: 'link' as const,
    settle: 'Back to your report',
    minimum: 11,
  },
  {
    // The same ten as CG Attendance (decisions 0294, 0380 and 0398).
    name: 'dcc figures report',
    route: '/reports/dcc',
    settleRole: 'cell' as const,
    settle: 'Efren Dimaculangan',
    minimum: 10,
  },
  {
    // The four report tabs (decision 0420), the switch's Monthly and Last 12 months (decision
    // 0398) and the month's two arrows: **eight** (decision 0380).
    name: 'number of cell groups, own branch',
    route: '/reports/number-of-cells',
    settleRole: 'cell' as const,
    settle: 'Efren Dimaculangan',
    minimum: 8,
  },
  {
    // The five report tabs, with no Cell Group / DCC switch (decision 0483), and the switch's
    // three (decisions 0380 and 0398): **eight**. Show the figures is a `summary`, which this
    // count does not take.
    name: 'last 12 months, own branch',
    route: '/trends',
    settleRole: 'heading' as const,
    settle: 'CG Attendance · Your Disciples',
    minimum: 8,
  },
  {
    // Back to SUYNL alone, a Full view leader's one Growth tab being drawn as no row (decisions
    // 0360 and 0420), the sweep's account being no administrator: **one**. The table holds no
    // control for it.
    name: 'encounter seasons',
    route: '/growth/training/encounters',
    settleRole: 'link' as const,
    settle: 'Back to SUYNL',
    minimum: 1,
  },
  {
    // Back link and two radios per person across two people. No Save: it appears once
    // a mark differs from what is stored, and nothing is marked here. Fewer than the
    // meeting screen: a DCC event has no held-or-not question, because section 9
    // records a person's attendance and never the event's status.
    name: 'dcc checklist',
    route: '/dcc/3f1b7c6e-0000-4000-8000-000000000501',
    settleRole: 'heading' as const,
    settle: 'Sunday 7 June',
    minimum: 5,
  },
  {
    // No tab, the one tab being drawn as no row (decisions 0360 and 0420), two cards (decision
    // 0386), the search, Search and the filter, four name links, twenty boxes across the two
    // rows the reader may file for, Edit lessons on the graduated row, and the two pager buttons. Settled on Edit lessons, which renders
    // from the data. Everyone, by address, because the opening view leaves the graduated row
    // out (decision 0287).
    name: 'growth suynl',
    route: '/growth/suynl?all=1',
    settle: 'Edit',
    minimum: 31,
  },
  {
    // The one tab (decision 0360), the link to the Encounter seasons (decision 0296), six cards, the search,
    // Search and the filter, the line's Show only those still to finish, four name links,
    // fifteen boxes, a date button per saved dated or undated graduation on the three rows
    // the reader may file for (seven), and the two pager buttons. Everyone, because the
    // opening view leaves out the row holding all five (decision 0287).
    name: 'growth training',
    route: '/growth/training?all=1',
    settleRole: 'link' as const,
    settle: 'Lualhati Dizon',
    minimum: 39,
    church: true,
  },
  {
    // Four cards, the search, Search and the filter, a name link per person in the table and
    // in the list below `lg` (six, the hidden rendering counted as on "cell attendance
    // report"), and the two pager buttons. No tab: Conquest is an item of its own (decision
    // 0407). No box: every goal is derived.
    name: 'growth conquest',
    route: '/conquest',
    settleRole: 'link' as const,
    settle: 'Dalisay Soriano',
    minimum: 15,
    church: true,
  },
  // Training and Conquest are a whole-church reader's (decision 0360; a Full view leader is
  // shown the note, decision 0379), so these are measured last, as the Admin.
  {
    // A Full view leader's three report tabs (decisions 0340 and 0360), the Next Encounter
    // card's link to the seasons and the link to Growth (decision 0296), then the readiness
    // table's three name buttons and the two "their 12" links, one per row whose leader leads
    // anybody (decision 0297): **ten**.
    // The cards are figures, not controls.
    name: 'suynl report',
    route: '/reports/suynl',
    settleRole: 'link' as const,
    settle: 'Tick lessons in Growth',
    minimum: 10,
    church: true,
  },
  {
    // The three report tabs, the card's link, Back to your report, the one row's name button
    // and its "their 12" link, and the link to Growth: **eight**. Settled on the table's own
    // way back, which renders from the address, and then on every section loading.
    name: 'suynl report, one leader',
    route: `/reports/suynl?leader=${READINESS_ARTURO_ID}`,
    settleRole: 'link' as const,
    settle: 'Back to your report',
    minimum: 8,
    church: true,
  },
  {
    // The six report tabs and the link to Growth: at least **four**.
    name: 'training report',
    route: '/reports/training',
    settleRole: 'link' as const,
    settle: 'Record graduations in Growth',
    minimum: 4,
    church: true,
  },
  // New Cell is offered to a Whole Church holder of `cell.approve_leadership` alone (decision
  // 0379), so it is measured as one, after the whole-church reader's routes.
  { name: 'new cell', route: '/cells/new', settle: 'Search people', minimum: 10, creator: true },
  // My Cell is the recording screens' (decision 0323), so it is measured as one, last.
  {
    // The two tabs, My Cell and Request New Cell (decision 0457), and Meetings and Members for
    // each of the two Cells: **six**. Your requests renders nothing here, the
    // sweep answering no sent requests.
    name: 'my cell',
    route: '/my-cell',
    settleRole: 'link' as const,
    settle: 'Request New Cell',
    minimum: 6,
    recording: true,
  },
  {
    // Asking for a new Cell (decision 0457): the two tabs, the leader's box and Search, the
    // Members ⓘ, three member boxes and their Search, four categories, seven days, the time
    // and Send for approval: **twenty-four**.
    name: 'request new cell',
    route: '/my-cell/new',
    settle: 'Send for approval',
    minimum: 24,
    recording: true,
  },
  {
    // The two People tabs, Add People and My People (decision 0422); the list holds no control.
    name: 'my people',
    route: '/people/mine',
    settleRole: 'heading' as const,
    settle: '4 people in your care',
    minimum: 2,
    recording: true,
  },
  // The Admin area is a Whole Church holder of `accounts.manage`'s (decision 0419), so it is
  // measured as one, after every other account's routes.
  {
    // Two tabs, six tiles' links and the eight links of the two panels: **sixteen**.
    name: 'admin',
    route: '/admin',
    settleRole: 'link' as const,
    settle: 'Review',
    minimum: 16,
    admin: true,
  },
  {
    // Two tabs, the search and Search, six chips, a name link per account in the table and in
    // the cards below `lg` (six), and the two pager buttons: **eighteen**.
    name: 'admin accounts',
    route: '/admin?tab=accounts',
    settleRole: 'link' as const,
    settle: 'Teofilo Ramos',
    minimum: 18,
    admin: true,
  },
  {
    // Four tabs, the search and Search, nine chips (decision 0493), the five About links of the
    // table, and the two pager buttons: **twenty-two**.
    name: 'admin audit log',
    route: '/admin?tab=audit',
    settleRole: 'link' as const,
    settle: 'Lorenzo Pascual',
    minimum: 22,
    admin: true,
  },
  {
    // A Teacher's Equipping (decision 0503): one link for the class they teach and one for the
    // class they guide: **two**. A Teacher's `/auth/me`, which the Coordinator's below replaces.
    name: 'equipping teach',
    route: '/equipping/teach',
    settleRole: 'link' as const,
    settle: 'Life Class C',
    minimum: 2,
    teacher: true,
  },
  {
    // A class's attendance: eight lesson buttons, Held on, Everyone came, a tick for each of the
    // two students, Save lesson 3 and one Record make-up: **fourteen** visible. The phone's list
    // of ticks is hidden at this width and is not measured.
    name: 'equipping teach, a class',
    route: `/equipping/teach/${ATTENDANCE_IDS.classId}`,
    settle: 'Save lesson 3',
    minimum: 14,
    teacher: true,
  },
  {
    // The Coordinator's Classes (decision 0501): the term, the status, Open a class, and Edit
    // and Students for each of the two classes: **seven**. A Coordinator's `/auth/me`, which
    // the Registrar's below replaces.
    name: 'equipping classes',
    route: '/equipping/classes',
    settle: 'Open a class',
    minimum: 7,
    coordinator: true,
  },
  {
    // The term, Register for Life Class, and one Cancel for the one row not yet in a class:
    // **three** at least, the Level chips beside them (decision 0514). A Registrar's, whose
    // `/auth/me` stays for the entries after it.
    name: 'equipping registration',
    route: '/equipping/registration',
    settle: 'Register for Life Class',
    minimum: 3,
    registrar: true,
  },
  {
    // The term, the class, one tick for the one person who can be enrolled, Enroll, and
    // Withdraw for the one enrolled: **five**. A Registrar does not open a class (decision 0501).
    name: 'equipping enrollment',
    route: '/equipping/enrollment',
    settle: 'Withdraw',
    minimum: 5,
    registrar: true,
  },
  {
    // Final Grades: the term, a button each for three classes, four filters and Post: **nine**.
    name: 'equipping final grades',
    route: '/equipping/final-grades',
    settle: 'Post Life Class A…',
    minimum: 9,
    registrar: true,
  },
  {
    // The Encounter before its weekend: Men's and Women's, the season, a tick for each of the
    // four cleared and Enroll: **eight**.
    name: 'equipping encounter',
    route: '/equipping/encounter',
    settle: 'Enroll 4 in the Men’s Encounter',
    minimum: 8,
    registrar: true,
  },
  {
    // In place of every screen until the notice is ticked (decision 0496): the box, the
    // Privacy Notice link, Continue and Sign out: **four**. Last, because its `/auth/me` stays.
    // Settled on Continue, not Sign out, which My Account has too.
    name: 'privacy notice, before you continue',
    route: '/session',
    settle: 'Continue',
    minimum: 4,
    privacyUnread: true,
  },
] as const;

/**
 * States deliberately not measured, each with the reason it is exempt.
 *
 * Nothing may leave `SCANS` without appearing in one of these two lists — the
 * guard below enforces it, so this cannot decay into "every state somebody
 * remembered", which is the failure the route walker further down was written to
 * prevent one list over.
 */
const TARGET_EXEMPT: { name: string; why: string }[] = [
  {
    name: 'equipping enrollment, in the class from',
    why:
      'The measured "equipping enrollment" with its Admin-only "In the class from" box open ' +
      '(decision 0524): two labelled radios, as on "add a person", and a Reason Field, the ' +
      'primitives measured there and on every screen.',
  },
  ...['equipping classes, editing a class', "equipping classes, a class's students"].map((name) => ({
    name,
    why:
      'Opens a dialog over the measured "equipping classes". Its controls are Buttons, a ' +
      'SearchField and SelectFields, the primitives measured on every screen.',
  })),
  {
    name: 'equipping teach, your people',
    why:
      'The same screen as the measured "equipping teach", whose level ViewSwitch and class links ' +
      'are its only controls; the cards of the reader\x27s people are read only and add none.',
  },
  {
    name: "equipping teach, a Guide's class",
    why:
      'The measured "equipping teach, a class" read as a Guide: the same lesson buttons and no ' +
      'other control, the missed-twice line and the register being read only.',
  },
  {
    name: 'equipping final grades, posting',
    why:
      'Opens the posting dialog over the measured "equipping final grades". Its controls are two ' +
      'Buttons in DialogActions, the primitives measured on every screen.',
  },
  {
    name: "equipping classes, a class's grades",
    why:
      'The grades panel of the measured "equipping final grades" for a Coordinator: the same ' +
      'filters, a text link and one Button, each measured there or on every screen.',
  },
  {
    name: 'equipping encounter, who came',
    why:
      'The measured "equipping encounter" from the weekend’s first day: the same switch and ' +
      'season select, a tick box a student and one Button, each measured there.',
  },
  {
    name: 'equipping teach, recording a make-up',
    why:
      'Opens the make-up dialog over the measured "equipping teach, a class". Its controls are a ' +
      'date Field and two Buttons in DialogActions, the primitives measured on every screen.',
  },
  {
    name: 'equipping registration, searching',
    why:
      'Opens the Register dialog over the measured "equipping registration". Its controls are a ' +
      'SearchField, its Search Button and a Choose Button per person, the primitives measured on ' +
      'every screen; equipping-registration-search.spec.ts measures the Choose buttons too.',
  },
  ...['/growth/conquest', '/reports/conquest'].map((route) => ({
    name: `conquest, old address ${route}`,
    why: 'Forwards to /conquest, measured as "growth conquest"; it renders nothing of its own.',
  })),
  {
    name: 'number of people, old address',
    why:
      'Forwards to /reports/number-of-people, measured as "number of people"; it renders nothing ' +
      'of its own.',
  },
  ...['merging a duplicate', 'merging a duplicate, the two records side by side'].map((name) => ({
    name,
    why:
      "The Admin's alone (decision 0408), and the sweep's account may not merge, so it would " +
      'measure the refusal. Built only of the Button, TextLink and PersonPicker the sweep measures ' +
      'on Add a person and the person profile.',
  })),
  {
    name: 'person profile, correcting sex',
    why:
      'Opens the Correct sex dialog over the measured "person profile". Its controls are a ' +
      'textarea as on the Growth save bar, the person picker’s search field and Find button, ' +
      'measured under "add a person", a date Field, and two Buttons, the primitive measured on ' +
      'every screen.',
  },
  {
    name: 'cell meetings, changing its category',
    why:
      'Opens the Change category dialog over the measured "cell meetings". Its controls are ' +
      'labelled radios as on "add a person" and two Buttons, the primitive measured on every ' +
      'screen.',
  },
  {
    name: 'cells, no meeting in 3 months',
    why:
      'The administrator’s Inactive tab beside the measured "cells". Its controls are the same ' +
      'search box and Button, tab buttons of the one tabClasses measured there, and the Cell ' +
      'links; Close this Cell is the same Button primitive, measured on every screen.',
  },
  {
    name: 'cells, closing a cell',
    why:
      'Opens the Close dialog over "cells, no meeting in 3 months". Its controls are labelled ' +
      'radios as on "add a person", a textarea as on the Growth save bar, the search Field and ' +
      'Button as on "new cell", and two Buttons, the primitive measured on every screen.',
  },
  {
    name: 'my cell, asking for a new cell',
    why:
      'Opens the Ask for a new Cell dialog over the measured "my cell". Its controls are the ' +
      "person picker's search field and Find button, measured under \"new cell\", which counts " +
      'that same picker, labelled radios as on "add a person", a time field, and two Buttons, ' +
      'the primitive measured on every screen.',
  },
  {
    name: 'reports, # of cells',
    why:
      'The sweep signs in one account, which is no Senior Pastor. Its targets are measured in ' +
      'senior-pastor-reports.spec.ts, on the same fixture.',
  },
  {
    name: 'reports, # of cell leaders',
    why:
      'The sweep signs in one account, which is no Senior Pastor. Its targets are measured in ' +
      'senior-pastor-reports.spec.ts, on the same fixture.',
  },
  {
    name: 'reports, # of people',
    why:
      'The sweep signs in one account, which is no Senior Pastor. Its targets are measured in ' +
      'senior-pastor-reports.spec.ts, on the same fixture.',
  },
  {
    name: 'trends',
    why:
      'The sweep signs in one account, which is no Senior Pastor. Its targets are measured in ' +
      'senior-pastor-reports.spec.ts, on the same fixture.',
  },
  {
    name: 'suynl report, a row opened',
    why:
      'The measured "suynl report" with one row opened, which adds the people behind it as ' +
      'text and no control; the name button pressed is the one measured there.',
  },
  {
    name: 'suynl report, whole church',
    why:
      'The sweep installs one readiness answer for every route, the leader\'s. The whole ' +
      "church's rows are the same name button and \"their 12\" link measured on \"suynl report\", " +
      'with a Network after the name and a line of text for anybody in neither branch.',
  },
  {
    name: 'suynl report, no network',
    why:
      'The measured "suynl report" with the Next Encounter dates replaced by one sentence, ' +
      'which holds no control. Its targets are the same ones.',
  },
  {
    name: 'encounter seasons, administrator',
    why:
      'The sweep signs in one account, which is no administrator. The Edit buttons and Add, ' +
      'offered only to a settings.manage holder, are measured in encounters.spec.ts.',
  },
  {
    name: 'encounter seasons, adding a season',
    why:
      'Reached by pressing Add as an administrator, which this sweep cannot do. The four date ' +
      'inputs, Save and Cancel are measured in encounters.spec.ts.',
  },
  {
    name: 'encounter seasons, refused',
    why:
      'Reached by a refused save as an administrator, which this sweep cannot do. It adds a ' +
      'failure notice, which holds no control, to the form measured in encounters.spec.ts.',
  },
  {
    name: 'dashboard, people I oversee',
    why:
      'Reached by choosing Leaders Under Me, which this sweep cannot do. Its controls are the ' +
      'measured "dashboard" controls plus one more row button of the same Button primitive.',
  },
  {
    name: 'dashboard, own DCC checklist',
    why:
      'Reached by pressing DCC, which this sweep cannot do. The table below ' +
      'the queue holds no control; the Sundays\' Record buttons are the same Button primitive as ' +
      'the measured "dashboard" Cell rows, and the rest are the measured "dashboard" controls.',
  },
  {
    name: 'dashboard, cells behind',
    why:
      'Reached by pressing Cells behind, which this sweep cannot do. Beyond the measured ' +
      '"dashboard" buttons and month cards its only controls are a Cell link per row, carrying ' +
      'min-h-6 as the name links measured on "cells" do.',
  },
  {
    name: 'person profile, account',
    why:
      'The Admin\u2019s Account view of the measured "person profile": the Button classes measured ' +
      'on every screen, in rows, and the ticks measured under "full view" on the same page.',
  },
  {
    name: 'person profile, who opened this record',
    why:
      'Adds the Admin’s "Who opened this record" section to the measured "person profile": ' +
      'lines of text and one Show more button, the Button classes measured on every screen.',
  },
  {
    name: 'person profile, moving to another cell',
    why:
      'Opens the Move dialog over the measured "person profile". Its controls are the Cell ' +
      "picker's search field and Search button, measured under \"add a person\", which counts " +
      'that same picker, and two Buttons, the primitive measured on every screen.',
  },
  {
    name: 'person profile, moving to another leader',
    why:
      'Opens the Move to another leader dialog over the measured "person profile". No leader ' +
      'is chosen in this state, so its controls are the person picker\'s search field and Find ' +
      'button, measured under "add a person", which counts that same picker, and two Buttons, ' +
      'the primitive measured on every screen.',
  },
  {
    name: 'dcc checklist, changing recorded marks',
    why:
      'The measured "dcc checklist" with its recorded mark unlocked: the same back link, radios ' +
      'and Save, plus Cancel, a Button, and the reason field, a two-row textarea.',
  },
  {
    name: 'add a person, cell refused',
    why:
      'Its only control is "Open their record", a link carrying the Button classes and their ' +
      'min-h-11. The form it replaces is measured under "add a person".',
  },
  {
    name: 'people, with results',
    why:
      'Adds result rows and pagination controls to the measured /people state. Each row is a ' +
      'link carrying min-h-11, and the controls are the same Button primitive; the search form ' +
      'itself is measured under "people, before searching".',
  },
  {
    name: 'add a person, possible matches',
    why:
      'Adds an advisory panel to the measured "add a person" state. Its only controls are ' +
      '"Open this record" links carrying min-h-11 explicitly; every form control on the page ' +
      'is measured there.',
  },
  {
    name: 'add a person, duplicate candidates',
    why:
      'Two Buttons, which are the measured primitive, and an "Open this record" link carrying ' +
      'min-h-11 explicitly. The form it replaces is measured under "add a person".',
  },
  {
    name: 'landing',
    why: 'It renders no interactive target at all: a heading and a status line, while it redirects.',
  },
  {
    name: 'forgot-password, sent',
    why: 'Its only target is the "Back to sign in" link, measured on /forgot-password itself.',
  },
  {
    name: 'sign-in, refused',
    why: 'Same targets as /sign-in, which is measured; the refusal adds text, not controls.',
  },
  {
    name: 'sign-in, second step',
    why: 'Reached only after a password, which this sweep cannot arrange; its controls are measured in e2e/second-step.spec.ts.',
  },
  {
    name: 'sign-in, second step setup',
    why: 'Reached only after a password, which this sweep cannot arrange; its controls are measured in e2e/second-step.spec.ts.',
  },
  {
    name: 'sign-in, recovery codes',
    why: 'Reached only after a password, which this sweep cannot arrange; its controls are measured in e2e/second-step.spec.ts.',
  },
  {
    name: 'session, halted',
    why:
      'Its three controls are the same Button primitive measured on /session and /sign-in — the ' +
      'two sign-out buttons are literally the /session entry\'s, and "Sign in again" differs ' +
      'from "Try again" only in its label. The state is still axe-scanned, which is what the ' +
      'failure notice and the changed control name are worth checking for.',
  },
  {
    name: 'people, halted',
    why:
      'Adds one control to the measured "people, before searching" state: the banner\'s "Sign in ' +
      'again", the same Button primitive measured on every screen.',
  },
  {
    name: 'confirm-email, link missing its token',
    why: 'It has no control at all: only the notice that the link is missing its token (decision 0415).',
  },
  {
    name: 'confirm-email, confirmed',
    why:
      'Its one control is "Go to sign in", a link styled by the Button primitive measured on ' +
      'every screen.',
  },
  {
    name: 'activate, link missing its token',
    why:
      'Its one control is a "request a password reset" link inside a sentence, which is exempt ' +
      'under 2.5.8\'s own inline exception. Giving it a 44px box would put a button-sized gap in ' +
      'the middle of a paragraph.',
  },
  {
    name: 'cell members, confirming a removal',
    why:
      'It renders the same controls as "cell members", which is measured, with Remove ' +
      'swapped for a confirm and a cancel of the same size. Measuring it would re-measure ' +
      'controls already covered.',
  },
  {
    name: 'cell members, none yet',
    why:
      'Its only controls are the back link and Add a member above the empty list, which ' +
      '"cell members" already measures. The state is the absence of rows.',
  },
  {
    name: 'cell meetings, changing when it meets',
    why:
      'Opens the schedule dialog over the measured "cell meetings". Its controls are the ' +
      'RadioGroup primitive measured under "record a cell meeting", a Field input measured under ' +
      '"add a person", and two Buttons, the primitive measured on every screen.',
  },
  {
    name: 'cell members, adding a member',
    why:
      'Opens the Add a member dialog over the measured "cell members". Its controls are the ' +
      'PersonPicker measured under "pastoral network" and two Buttons, the measured primitive.',
  },
  {
    name: 'cell attendance report, week',
    why:
      'The same controls as the measured "cell attendance report" -- the tabs, the period ' +
      'switch and the navigator -- with Weekly pressed rather than Monthly.',
  },
  {
    name: 'dcc figures report, one network',
    why:
      'The controls of the measured "dcc figures report" less its My 12 name links, since a ' +
      "Network's table is its Total row alone; Figures for gains two Network options inside " +
      'the one select. It needs the whole-church /auth/me mock the sweep does not install.',
  },
  {
    name: 'cell attendance report, whole church',
    why:
      'The controls of the measured "cell attendance report" with two row links rather than ' +
      'three and no own row, which holds no control. It needs a second /auth/me mock.',
  },
  {
    name: 'cells, none in scope',
    why:
      'It renders the same two month controls and the same filter button as "cells", which is ' +
      'measured, and nothing else: the state is the absence of rows. Measuring it would visit ' +
      'the route a second time to re-measure three controls already covered, and would need a ' +
      'second mock on the same URL to do it.',
  },
  {
    name: 'record a cell meeting, recorded',
    why:
      'Beyond the back link its only control is "Edit meeting", the same Button primitive ' +
      'measured on every screen, and its radios are disabled. The sweep installs one roster mock ' +
      'for the whole run, the unrecorded one measured under "record a cell meeting".',
  },
  {
    name: 'record a cell meeting, editing',
    why:
      'It re-enables the radios and the Save button measured under "record a cell meeting" and ' +
      'adds a full-width textarea. Measuring it would need a second roster mock on the same URL.',
  },
  {
    name: 'record a cell meeting, not held',
    why:
      'It renders the back link and no other control: the recorded reason is text, and no edit ' +
      'or Save bar is offered for a meeting recorded as did not meet.',
  },
  {
    name: 'record a cell meeting, not yet',
    why:
      'It renders the back link and no other control: a meeting whose day has not come offers ' +
      'no marks and no Save bar.',
  },
  {
    name: 'your month',
    why:
      'Offered to no account since decision 0379 (owner, 2026-10-27): it shows the same note ' +
      'page as "network", for the same reason.',
  },
  {
    name: 'network',
    why:
      'Offered to no account since decision 0379: it shows the note page, a heading, a sentence and ' +
      'one link styled as the Button primitive measured on every screen.',
  },
  {
    name: 'dcc checklist, closed Sunday',
    why:
      'Its radios are disabled and no Save bar renders, so it offers no control beyond the back ' +
      'link that "dcc checklist" does not. Measuring it would need a second roster mock on the ' +
      'same URL.',
  },
  {
    name: 'growth suynl, withdrawing a lesson',
    why:
      'Reached by unticking a saved lesson, which this sweep cannot do. Its controls are the ' +
      'measured "growth suynl" ones plus a full-width two-row textarea and Discard and Save, ' +
      'the Button primitive measured on every screen.',
  },
  {
    name: 'growth training, changing a date',
    why:
      'Reached by pressing a saved date, which this sweep cannot do. It swaps that min-h-6 date ' +
      'button, measured under "growth training", for a min-h-6 w-36 date input, and adds the ' +
      'reason textarea and Discard and Save, the measured Button primitive.',
  },
];

test('every interactive target meets the 24px minimum', async ({ page }) => {
  // One test visits every route in `TARGET_SWEEP`, so the per-test default, which is sized
  // for one page, does not fit it: it timed out between routes while measuring nothing
  // wrong. Each settle below keeps its own expect timeout, so a route that never renders
  // still fails on that route. 180 seconds since the Admin area's two routes (decision 0419):
  // at 120 the full suite under load ran out on a route before them.
  test.setTimeout(180_000);

  // The month the mocks describe, for the reason `mockDashboard` gives, and after the
  // 27 June meeting the sweep opens for recording.
  await page.clock.setFixedTime(new Date('2026-06-28T02:00:00Z'));
  await mockSignedIn(page);
  await mockPeople(page);
  await mockAbsentPeople(page);
  // The attendance screens too, because the sweep counts the targets a route
  // renders and a route showing a failure notice renders fewer of them. The
  // `minimum` on each entry is what would catch that, but only if the data is
  // there to be counted.
  await mockCells(page);
  await mockCellMeetings(page);
  await mockMeetingsAwaiting(page);
  await mockDccEvents(page);
  await mockMeetingRoster(page);
  await mockDccRoster(page);
  // Before the Network screen's mock, whose own children route must win for its leaders.
  await mockCellTwelve(page);
  await mockDccTwelve(page);
  await mockCellMembers(page);
  await mockPastoralPath(page);
  await mockNetworkTree(page);
  await mockAwaitingReassignment(page);
  await mockPeopleWithoutACell(page);
  await mockPendingDcc(page);
  await mockSuynl(page);
  await mockEncounterSeasons(page, { shows: 'MENS' });
  await mockTraining(page);
  await mockConquest(page);
  // The person page's Growth frame, which asks the same two lists by Member ID and falls
  // through to the two above for anything else. It renders only for a reader holding the
  // two view capabilities, and no other screen reads them.
  await mockGrants(page, ['suynl.view_subtree', 'training.view_subtree', 'cell.move_members', 'cell.manage_configuration']);
  await mockPersonGrowth(page);
  await mockMyPeople(page);
  await mockBranchPeople(page);
  await mockBranchCounts(page);
  await mockBranchTrends(page);

  let church = false;
  for (const entry of TARGET_SWEEP) {
    const { route, settle, minimum } = entry;
    const settleRole = 'settleRole' in entry ? entry.settleRole : 'button';
    // The whole-church reader's routes come last, because the mock stays once it is set.
    if ('church' in entry && entry.church && !church) {
      await mockWholeChurchReader(page);
      church = true;
    }
    if ('creator' in entry && entry.creator) {
      await mockCellCreator(page);
    }
    if ('recording' in entry && entry.recording) {
      await mockScreens(page, 'RECORDING');
    }
    if ('admin' in entry && entry.admin) {
      await mockAccountsAdministrator(page);
      await mockAdminArea(page);
      await mockAuditLog(page);
    }
    if ('teacher' in entry && entry.teacher) {
      await mockTeacher(page, 'RECORDING');
      await mockMyClasses(page);
      await mockClassAttendance(page);
    }
    if ('coordinator' in entry && entry.coordinator) {
      await mockCoordinator(page);
      await mockCoordinatedClasses(page);
    }
    if ('registrar' in entry && entry.registrar) {
      await mockRegistrar(page);
      await mockEquipping(page);
      await mockEncounter(page);
      await mockFinalGrades(page);
    }
    if ('privacyUnread' in entry && entry.privacyUnread) {
      await mockPrivacyNoticeUnread(page);
    }

    await page.goto(route);
    await expect(page.getByRole(settleRole, { name: settle })).toBeVisible();

    // **Then wait for every section, not just the one the settle names.** A settle
    // resolves on one element, so on a page whose sections load independently it says
    // nothing about the others, and the count below runs against whatever happened to
    // have arrived. That is green on a fast machine and red in CI, and it cost two
    // rounds on the dashboard: once counting 13 of 15, then 14 of 15 after the settle
    // was moved to a later section — which fixed one racing section and left another.
    //
    // Every pending section renders the same marker, so this waits for all of them and
    // stops the question "which section is last" from having to be answered again each
    // time one is added.
    await expect(page.locator('main').getByText('Loading…')).toHaveCount(0);

    const targets = page.locator('main button, main a[href], main input, main select, main textarea');
    const count = await targets.count();
    expect(count, `${route} renders fewer targets than it owns`).toBeGreaterThanOrEqual(minimum);

    for (let index = 0; index < count; index += 1) {
      const target = targets.nth(index);
      if (!(await target.isVisible())) {
        continue;
      }

      // **A link inside a sentence is exempt** under 2.5.8's own inline exception, which is
      // what `TextLink inline` is for: an `<a>` laid out inline inside a paragraph. Anything
      // else, a standalone link included, is still measured (decision 0412).
      const inSentence = await target.evaluate(
        (node) => node.tagName === 'A' && getComputedStyle(node).display === 'inline' && node.parentElement?.tagName === 'P',
      );
      if (inSentence) {
        continue;
      }

      // Measured focused, because a target is only required to meet 2.5.8 in the
      // state it is actually offered in. A skip link is one pixel until focus
      // reaches it and 44px once it has, and measuring it hidden would report a
      // failure for the state in which nobody can activate it. For every other
      // control focus changes nothing about its box.
      await target.focus().catch(() => {});

      // **The target is what you can hit, not what you can see.** A checkbox or
      // radio wrapped in a `<label>` is activated by clicking anywhere in that
      // label, so the label is the target 2.5.8 measures. Measuring the input
      // instead reported a failure for a control that is already conformant, and
      // the obvious way to satisfy it — growing the visible dot to 24px — makes
      // the form worse to look at while changing nothing you can actually tap.
      const measured = await target.evaluate((node) => {
        const label = node.closest('label');
        const box = (label ?? node).getBoundingClientRect();
        return { width: box.width, height: box.height };
      });

      const box = measured.width > 0 || measured.height > 0 ? measured : await target.boundingBox();
      const description = await target.evaluate(
        (node) => `${node.tagName.toLowerCase()}: ${(node.textContent ?? '').trim().slice(0, 40)}`,
      );

      expect(box, `${route} — ${description} has no box`).not.toBeNull();
      expect(box!.width, `${route} — ${description} is ${box!.width}px wide`).toBeGreaterThanOrEqual(24);
      expect(box!.height, `${route} — ${description} is ${box!.height}px tall`).toBeGreaterThanOrEqual(24);
    }
  }
});

/**
 * Nothing scrolls sideways on any screen these leaders actually use.
 *
 * SKILL.md section 23 makes mobile web a **current** surface rather than
 * preparation for one. A page that scrolls horizontally is the ordinary way that
 * goes wrong, and it is invisible at desktop width — the people search shipped
 * with its search box squeezed to 107px beside two buttons, on the one control
 * the screen exists for, and every desktop check passed.
 *
 * **Five widths, chosen because each is a different state rather than a
 * different device.** Listing twenty phones would run the same layout twenty
 * times; what matters is a breakpoint, a content cap first binding, or an
 * extreme. The device names below say which real screen lands on each — they are
 * not the reason it is in the list.
 *
 * `sm` at 640 is the only breakpoint this application uses. There is no `md:`,
 * `lg:` or `xl:` utility anywhere in `web/`, so above 640 nothing rearranges and
 * the remaining widths differ only in which content cap binds.
 *
 * - **320** — the narrowest in real use, and the only width below `sm` here.
 *   Overflow is hardest at the narrowest width, so every phone from 344 (a
 *   folded Z Fold) through 360, 375, 393, 412 and 430 inherits it.
 * - **690** — the first width *above* `sm`, where stacked layouts become rows. A
 *   row that fits at 1280 can still overflow here, and no narrow test sees it.
 * - **768** — `PAGE_WIDTH.READING` exactly: the width at which a form stops
 *   growing, still filling the viewport edge to edge. An iPad mini portrait.
 * - **820** — the first width at which `READING` is capped *and centred, with
 *   margin on both sides*, which is a layout 768 does not produce. A standard
 *   iPad portrait lands here.
 * - **1024** — `PAGE_WIDTH.INDEX` exactly, so the list screens stop growing too:
 *   the narrowest laptop, an iPad landscape, an iPad Pro 12.9 portrait. **The
 *   width the sidebar first appears at**, and 1440 is where the content column
 *   beside it stops growing for every page but one.
 * - **1920** — a person's page sets its boxes three across from Tailwind's `2xl`,
 *   1536px, and runs to 1600px (decision 0426), so the widest laptop in use is
 *   scanned too; a 4K panel renders what it renders, with more margin.
 */
const VIEWPORT_WIDTHS = [
  { name: '320px, the narrowest phone in use', width: 320, height: 568, crossBrowser: true },
  { name: '690px, a foldable opened out', width: 690, height: 829 },
  { name: '768px, where READING stops growing', width: 768, height: 1024 },
  { name: '820px, where READING first centres', width: 820, height: 1180 },
  // **The narrowest laptop, an iPad landscape, an iPad Pro 12.9 portrait — and
  // the width the sidebar first appears at.** Tailwind's `lg` is 1024px, so this
  // is the *narrowest* width of the two-column layout rather than the last width
  // at which anything can break. It was the latter until the sidebar landed, and
  // `scripts/check-breakpoints.mjs` is what refused to let that sentence stand
  // unexamined.
  { name: '1024px, a laptop or an iPad landscape', width: 1024, height: 768, crossBrowser: true },
  // **Where the content column stops growing beside the sidebar, and therefore
  // the last width at which anything can break on every page but a person's.**
  // At 1024 the sidebar takes 240px and the content is squeezed below
  // `PAGE_WIDTH.INDEX`; by 1440 it has reached that constraint. Scanning only 1024
  // would have left every real laptop and desktop covered by an argument that had
  // stopped being true.
  {
    name: '1440px, the sidebar with the content column at full width',
    width: 1440,
    height: 900,
    crossBrowser: true,
  },
  // **A person's page in three columns** (decision 0426), which begins at `2xl`,
  // 1536px, and stops growing at 1600px beside the sidebar: the widest laptop in
  // the owner's list, and now the last width at which anything changes.
  {
    name: '1920px, a person’s page in three columns',
    width: 1920,
    height: 1080,
    crossBrowser: true,
  },
];

/**
 * **`crossBrowser` is what the `webkit` project selects on.**
 *
 * The widths above are an argument about layout, and layout is only half of what
 * a browser decides. iOS forces WebKit on every browser it hosts, so Chrome on an
 * iPhone is WebKit and a Chromium-only suite says nothing about any iPhone --
 * which is most of the device list this application is sized for. Edge needs no
 * project of its own, being Chromium.
 *
 * Two widths rather than five, because a second engine over every width roughly
 * doubles a job the harness comment says must stay fast enough that nobody skips
 * it. These two are the ones that bind: overflow is hardest at the narrowest
 * width, and 1024 is the last width at which anything changes. The gap is an
 * engine difference appearing at neither end, which is possible and is accepted.
 *
 * The flag lives here rather than as a title match in the config, so rewording a
 * viewport's name cannot silently leave WebKit scanning nothing.
 */
const CROSS_BROWSER_TAG = '@cross-browser';

/**
 * The tag is the whole of what the `webkit` project selects on, so it needs
 * something that fails when it goes missing.
 *
 * Removing it from every width no longer compiles, because nothing then declares
 * the property. Removing it from *one* does compile, and leaves WebKit quietly
 * scanning the other -- a browser project that scans half of what it claims
 * reports the same green as one that scanned all of it. This case carries the tag
 * itself, so it is among the tests WebKit still runs, and it goes red.
 *
 * It asserts the property rather than a count: the narrowest width, where
 * overflow is hardest, and the widest at which anything changes. A width added in
 * between leaves it green, which is correct -- widening the cross-browser set is a
 * decision, and only the two ends are load-bearing.
 *
 * **It went red when the sidebar landed, which is the case it was written for.**
 * 1440 was added as the new widest and the tag stayed on 1024, so WebKit would
 * have gone on scanning a width that had stopped being the end of anything.
 *
 * **1024 keeps the tag as well, and that is the decision this comment means.**
 * It is an iPad in landscape, iOS permits no engine but WebKit, and it is now the
 * width the sidebar first appears at -- a layout transition on a device whose only
 * engine is the one Chromium cannot speak for. Three tagged widths rather than
 * two, argued rather than inherited.
 */
test('the cross-browser widths are the narrowest and the widest', { tag: [CROSS_BROWSER_TAG] }, () => {
  const widths = VIEWPORT_WIDTHS.map((viewport) => viewport.width);
  const tagged = VIEWPORT_WIDTHS.filter((viewport) => viewport.crossBrowser).map(
    (viewport) => viewport.width,
  );

  expect(
    tagged,
    'the narrowest width is not tagged, so WebKit never scans the width where overflow is hardest',
  ).toContain(Math.min(...widths));

  expect(
    tagged,
    'the widest width is not tagged, so WebKit never scans the last width at which anything changes',
  ).toContain(Math.max(...widths));
});

for (const viewport of VIEWPORT_WIDTHS) {
  const tag = viewport.crossBrowser ? [CROSS_BROWSER_TAG] : [];

  test.describe(`at ${viewport.name}`, { tag }, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    for (const scan of SCANS) {
      test(`${scan.name} does not scroll sideways`, async ({ page }) => {
        if ('before' in scan && scan.before) {
          await scan.before(page);
        }

        await page.goto(scan.route);

        if ('arrange' in scan && scan.arrange) {
          await scan.arrange(page);
        }

        const { scrollWidth, clientWidth, widest } = await page.evaluate(() => {
          const root = document.documentElement;
          // Name the widest offender, so a failure says which element to fix
          // rather than only that something overflows.
          let widest = '';
          let max = 0;
          for (const node of Array.from(document.querySelectorAll('body *'))) {
            const right = node.getBoundingClientRect().right;
            if (right > max) {
              max = right;
              widest = `${node.tagName.toLowerCase()}.${String(node.className).slice(0, 40)}`;
            }
          }
          return { scrollWidth: root.scrollWidth, clientWidth: root.clientWidth, widest };
        });

        expect(
          scrollWidth,
          `${scan.name} overflows ${scrollWidth - clientWidth}px past ${viewport.width}px; widest element is ${widest}`,
        ).toBeLessThanOrEqual(clientWidth);

        // **No table heading is cut off** (decision 0465): a heading wider than its column is
        // clipped at its edge without the page scrolling, so the check above cannot see it.
        // Spaced capitals cut "Members" off on a sideways iPad, which is what this caught.
        const clipped = await page.evaluate(() =>
          Array.from(document.querySelectorAll<HTMLElement>('main thead th'))
            .filter((th) => th.offsetParent !== null && th.scrollWidth > th.clientWidth + 1)
            .map((th) => `"${th.textContent?.trim() ?? ''}" (${th.scrollWidth}px in ${th.clientWidth}px)`),
        );
        expect(clipped, `${scan.name} cuts off a table heading at ${viewport.width}px`).toEqual([]);
      });
    }
  });
}

/**
 * The skip link, measured on its own because it is the one target that lives
 * outside `<main>` and the one whose size depends on being focused.
 *
 * It is `sr-only` until focus reaches it. Every visual class sits behind
 * `focus:` deliberately: a padding utility written outside the variant overrides
 * `sr-only`'s `padding: 0` while the clip stays, which left an 18px box in the
 * layout rather than a hidden one. That is what this pins.
 */
/**
 * Exactly one navigation entry is the current page.
 *
 * **axe cannot see this, and that is why it is a test of its own.** Two links each
 * carrying `aria-current="page"` is valid markup — the attribute is not required to
 * be unique — so every automated rule passes while a screen reader announces two
 * current pages and the eye sees two highlighted entries.
 *
 * The state that produced it: Network was `/people/{id}/network` and People is
 * `/people`, so a prefix test marked both. It is asserted by *count* rather than by
 * naming People, so a third entry nested under an existing one fails here rather
 * than being noticed by eye.
 *
 * **That collision is gone and this case is kept anyway.** Network moved to `/network`
 * on 2026-09-17 and nests under nothing, so what it guards now is the count itself,
 * on the entry most likely to be given a nested address again. The live nesting is
 * `/cells/{id}/meetings`, which the case below owns.
 *
 * *The docblock said the link is clicked rather than typed "because Network is the one
 * entry whose href depends on who is signed in". It no longer does — the entry is a
 * constant — so the click is kept for a different and smaller reason: it asserts the
 * sidebar sends you where this case then measures.*
 *
 * *The entry was labelled My Network until decision 0245 renamed it.*
 */
test('only the most specific navigation entry is marked as the current page', async ({ page }) => {
  await mockSignedIn(page);
  await mockPeople(page);
  await mockPastoralPath(page);
  await mockNetworkTree(page);

  await page.goto('/people');

  // Family Tree is a tab of People (decision 0341): the tab is followed, and People stays the
  // one current entry of the main navigation while the tab marks Family Tree.
  const navigation = page.getByRole('navigation', { name: 'Main' });
  const tabs = page.getByRole('navigation', { name: 'People' });
  await tabs.getByRole('link', { name: 'Family Tree', exact: true }).click();

  await expect(page).toHaveURL(/\/family-tree$/);

  const current = navigation.locator('a[aria-current="page"]');

  await expect(current, 'more than one navigation entry claims to be the current page').toHaveCount(
    1,
  );
  await expect(current).toHaveText('People');
  await expect(tabs.locator('a[aria-current="page"]')).toHaveText('Family Tree');
});

/**
 * People carries People and, on Full view screens, Family Tree (decision 0341), each marked on
 * its own screen. # of People is under Reports (decision 0376).
 */
test('the People item carries People, No Leader Yet and Family Tree tabs', async ({ page }) => {
  await mockSignedIn(page);
  await mockPeople(page);
  await mockNetworkTree(page);

  await page.goto('/people');
  const tabs = page.getByRole('navigation', { name: 'People' });
  // No Leader Yet between them since decision 0381.
  await expect(tabs.getByRole('link')).toHaveText([
      'Add People',
      'Edit People',
      /^No Leader Yet/,
      'Family Tree',
      'Absent 3+ Months',
    ]);
  // The search is Edit People, and Add People is the form (decision 0526).
  await expect(tabs.locator('a[aria-current="page"]')).toHaveText('Edit People');
  await expect(tabs.getByRole('link', { name: 'Number of People', exact: true })).toHaveCount(0);
  await expect(tabs.getByRole('link', { name: 'Branch', exact: true })).toHaveCount(0);

  await tabs.getByRole('link', { name: 'Add People', exact: true }).focus();
  await page.keyboard.press('Tab');
  await expect(tabs.getByRole('link', { name: 'Edit People', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(tabs.getByRole('link', { name: /^No Leader Yet/ })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(tabs.getByRole('link', { name: 'Family Tree', exact: true })).toBeFocused();
});

/**
 * One person's pastoral path marks People, not Network.
 *
 * **The deliberate half of moving Network to its own address.** `/people/{id}/network`
 * is a page about one person and keeps living under `/people`, so the entry that owns
 * that address claims it — which is a behaviour change rather than a consequence
 * anybody would infer, and is therefore pinned rather than described. Asserted by count
 * as well, because the risk it inherits is two entries claiming one page.
 */
test('one person’s pastoral path marks People as the current page', async ({ page }) => {
  await mockSignedIn(page);
  await mockPeople(page);
  await mockPastoralPath(page);

  await page.goto('/people/3f1b7c6e-0000-4000-8000-000000000601/network');
  await expect(page.getByRole('heading', { name: 'Corazon Villanueva' })).toBeVisible();

  const navigation = page.getByRole('navigation', { name: 'Main' });
  const current = navigation.locator('a[aria-current="page"]');

  await expect(current, 'more than one navigation entry claims to be the current page').toHaveCount(
    1,
  );
  await expect(current).toHaveText('People');
});

/**
 * The sidebar shows each item's icon before its words (decision 0444): the tab bar's icon,
 * 20px, in the words' colour, hidden from a screen reader, which reads the words alone.
 */
test('the sidebar shows each item’s icon before its words, and names it by its words', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await mockSignedIn(page);
  await mockPeople(page);

  await page.goto('/people');
  const navigation = page.getByRole('navigation', { name: 'Main' });
  const links = navigation.getByRole('link');
  await expect(links.first()).toBeVisible();

  for (const link of await links.all()) {
    const name = (await link.getAttribute('aria-label')) ?? (await link.innerText()).trim();
    const icon = link.locator('[aria-hidden="true"] svg');
    await expect(icon, `${name} has its icon`).toBeVisible();
    const [box, words] = await Promise.all([
      icon.boundingBox(),
      link.locator('[data-tab-label]').boundingBox(),
    ]);
    expect(Math.round(box!.width), `${name}'s icon is 20px`).toBe(20);
    expect(box!.x + box!.width, `${name}'s icon is before its words`).toBeLessThanOrEqual(words!.x);
    const colours = await link.evaluate((element) => ({
      icon: getComputedStyle(element.querySelector('svg')!).color,
      words: getComputedStyle(element.querySelector('[data-tab-label]')!).color,
    }));
    expect(colours.icon, `${name}'s icon is in its words' colour`).toBe(colours.words);
  }
  // The accessible name is the words alone.
  await expect(navigation.getByRole('link', { name: 'People', exact: true })).toBeVisible();
});

/**
 * The account at the foot of the sidebar is one row, the whole of it the link (decision 0445):
 * the first initial in a circle, the first name, and *My Account*.
 */
test('the sidebar’s account row is one link with the initial, the name and My Account', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await mockSignedIn(page);
  await mockPeople(page);

  await page.goto('/people');
  const row = page.getByRole('link', { name: /My Account$/ }).filter({ visible: true });
  await expect(row).toHaveCount(1);
  await expect(row).toHaveAttribute('href', '/session');
  const name = (await row.locator('span > span').first().innerText()).trim();
  await expect(row.locator('[aria-hidden="true"]')).toHaveText(name.charAt(0).toUpperCase());
  await expect(row).toContainText(name);
  await expect(row).toContainText('My Account');
  // A full target: the whole row, at least 44px tall (2.5.8).
  expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
});

/**
 * A Cell's meeting screens mark Cells, and only Cells (decision 0467, replacing decision
 * 0245's Record for every account but the Senior Pastors, whose case is in
 * screen-guard.spec.ts). Exactly one entry may claim the page.
 */
test('a Cell meeting screen marks Cells as the current page, and nothing else', async ({ page }) => {
  await mockSignedIn(page);
  await mockCellMeetings(page);

  await page.goto('/cells/3f1b7c6e-0000-4000-8000-000000000101/meetings');
  await expect(page.getByRole('heading', { name: 'Youth · Saturdays 7:00 pm' })).toBeVisible();

  const navigation = page.getByRole('navigation', { name: 'Main' });
  const current = navigation.locator('a[aria-current="page"]');

  await expect(current, 'more than one navigation entry claims to be the current page').toHaveCount(
    1,
  );
  await expect(current).toHaveText('Cells');
});

/** A reader without a whole-church reporting grant sees Record first (decision 0277). */
test('a reader without a whole-church grant sees Record first', async ({ page }) => {
  await mockSignedIn(page);
  await mockPeople(page);

  await page.goto('/people');

  const navigation = page.getByRole('navigation', { name: 'Main' });

  await expect(navigation.getByRole('link')).toHaveText([
    'Record',
    'Reports',
    'People',
    'Cells',
    // A Full view leader's Growth holds SUYNL alone, and is named for it (decision 0383).
    'SUYNL',
  ]);
});

/**
 * At 320px the phone's tab bar holds all its items, each label whole and each a full target:
 * six for a whole-church reader since Conquest became an item of its own (decision 0407).
 *
 * **The sideways-scroll sweep cannot see this.** The bar is `position: fixed`, and a fixed
 * element's overflow does not reach the document's scroll width, so a label pushed past its
 * tab reads green there. Worse, each label is `truncate`d, so a label that no longer fits is
 * clipped to an ellipsis rather than overflowing anything: the failure is silent by design.
 * Growth made it six items in 320px, and decision 0288 five; this pins it on both engines,
 * for a whole-church reader's `Growth` and a Full view leader's `SUYNL` (decision 0383).
 */
for (const [reader, last, items] of [
  ['a whole-church reader', 'Growth', ['Record', 'Reports', 'People', 'Cells', 'Growth', 'Conquest']],
  ['a Full view leader', 'SUYNL', ['Record', 'Reports', 'People', 'Cells', 'SUYNL']],
] as const) {
test(`at 320px the tab bar fits all ${items.length} items, none of them clipped, for ${reader}`, {
  tag: [CROSS_BROWSER_TAG],
}, async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await mockSignedIn(page);
  if (last === 'Growth') await mockWholeChurchReader(page);
  await mockSuynl(page);

  await page.goto('/growth/suynl');
  // Measured in the application's own font: a fallback shown while it loads is wider.
  await page.evaluate(() => document.fonts.ready);

  const navigation = page.getByRole('navigation', { name: 'Main' });
  await expect(navigation.getByRole('link')).toHaveText([...items]);

  const tabs = await navigation.getByRole('link').evaluateAll((links) =>
    links.map((link) => {
      const box = link.getBoundingClientRect();
      // The word, not the icon's pill beside it (decision 0439).
      const label = link.querySelector('[data-tab-label]') as HTMLElement;
      return {
        text: label.textContent,
        left: box.left,
        right: box.right,
        width: box.width,
        height: box.height,
        labelScroll: label.scrollWidth,
        labelClient: label.clientWidth,
      };
    }),
  );

  for (const tab of tabs) {
    expect(tab.left, `${tab.text} starts off screen`).toBeGreaterThanOrEqual(0);
    // Half a pixel for sub-pixel layout: tabs sized by their labels have fractional widths,
    // and WebKit places the last edge at 320.016.
    expect(tab.right, `${tab.text} ends past 320px`).toBeLessThanOrEqual(320.5);
    expect(tab.width, `${tab.text} is ${tab.width}px wide`).toBeGreaterThanOrEqual(24);
    expect(tab.height, `${tab.text} is ${tab.height}px tall`).toBeGreaterThanOrEqual(44);
  }

  // Every clipped label at once, so a failure names all of them rather than the first.
  expect(
    tabs
      .filter((tab) => tab.labelScroll > tab.labelClient)
      .map((tab) => `${tab.text}: ${tab.labelScroll}px of label in ${tab.labelClient}px`),
    'a tab label is truncated to an ellipsis',
  ).toEqual([]);
});
}

/**
 * A whole-church reader sees the same order (decision 0277), and Reports opens on the DCC
 * figures. Where they *land* is a separate question with its own cases below.
 */
test('a whole-church reader sees the same order, Reports opening on the DCC figures', async ({
  page,
}) => {
  await mockSignedIn(page);
  await mockWholeChurchReader(page);
  await mockPeople(page);

  await page.goto('/people');

  const navigation = page.getByRole('navigation', { name: 'Main' });

  await expect(navigation.getByRole('link')).toHaveText([
    'Record',
    'Reports',
    'People',
    'Cells',
    'Growth',
    'Conquest',
  ]);
  await expect(navigation.getByRole('link', { name: 'Reports', exact: true })).toHaveAttribute(
    'href',
    '/reports/dcc',
  );
});

/**
 * The home page lands the Senior Pastors' screens on Reports, which opens on the DCC figures
 * (decision 0372).
 *
 * **Asserted on the address, not on the navigation.** The navigation reads the Reports
 * path directly and never asks where to land, so a case on its links cannot notice the
 * landing rule going wrong. The home page and sign-in both ask `resolveLanding`, and
 * this is the one of the two that needs no credentials typed.
 */
test('the home page lands the Senior Pastors on Reports', async ({ page }) => {
  await mockSignedIn(page);
  await mockScreens(page, 'SENIOR_PASTOR');

  await page.goto('/');

  await expect(page).toHaveURL(/\/reports\/dcc$/);
});

/**
 * A whole-church reader lands on Record (decision 0372): reading the whole church does not decide
 * it. The Admin lands on the Admin area, which `accounts.manage` decides (decision 0419), and that
 * is pinned in `admin.spec.ts`; this account holds every Admin capability but that one.
 */
test('the home page lands a whole-church reader without accounts.manage on Record', async ({ page }) => {
  await mockSignedIn(page);
  await mockAdministrator(page);

  await page.goto('/');

  await expect(page).toHaveURL(/\/dashboard$/);
});

/**
 * The home page lands everyone else on Record, which is the Dashboard.
 *
 * The pair to the Senior Pastors' case, so that a landing rule answering the same thing for
 * everybody fails one of the two whichever way it errs.
 */
test('the home page lands a reader without a whole-church grant on Record', async ({ page }) => {
  await mockSignedIn(page);

  await page.goto('/');

  await expect(page).toHaveURL(/\/dashboard$/);
});

test('the skip link is hidden until focused, and a full target once it is', async ({ page }) => {
  await page.goto('/sign-in');

  const skipLink = page.getByRole('link', { name: 'Skip to main content' });

  const hidden = await skipLink.boundingBox();
  expect(hidden, 'the skip link has no box').not.toBeNull();
  expect(hidden!.height, 'the skip link is not visually hidden before focus').toBeLessThanOrEqual(2);

  await skipLink.focus();

  const shown = await skipLink.boundingBox();
  expect(shown!.height, 'the focused skip link is below the 24px minimum').toBeGreaterThanOrEqual(24);
  expect(shown!.width, 'the focused skip link is below the 24px minimum').toBeGreaterThanOrEqual(24);
});

/**
 * The guard that keeps the 2.5.8 sweep honest.
 *
 * `SCANS` has a route walker holding it to the router's own directory. Without
 * an equivalent here, `TARGET_SWEEP` degrades into whichever states somebody
 * remembered — and a state added to `SCANS` would be scanned by axe, which
 * cannot see target size, and measured by nothing.
 */
test('every scanned state is either measured for target size or exempt with a reason', () => {
  // Keyed by the scan's name, not its route: two states share `/sign-in`, and
  // `/activate` differs from `/activate?token=…` in exactly the way that matters
  // here. A route comparison would call one of each pair covered by the other.
  const measured = new Set<string>(TARGET_SWEEP.map((entry) => entry.name));
  const exempt = new Set(TARGET_EXEMPT.map((entry) => entry.name));

  for (const scan of SCANS) {
    const covered = measured.has(scan.name) || exempt.has(scan.name);
    expect(
      covered,
      `"${scan.name}" (${scan.route}) is scanned by axe but neither measured for WCAG 2.5.8 ` +
        `nor listed in TARGET_EXEMPT with a reason.`,
    ).toBe(true);
  }

  // An exemption for a state that no longer exists is a reason nobody can check.
  for (const entry of TARGET_EXEMPT) {
    expect(
      SCANS.some((scan) => scan.name === entry.name),
      `TARGET_EXEMPT lists "${entry.name}", which is not a scanned state.`,
    ).toBe(true);
  }
});

/**
 * The guard that keeps "every route" true.
 *
 * Without it, adding a route adds a screen nothing scans, and the commitment
 * quietly becomes "every route somebody remembered". This reads the router's own
 * directory rather than a list, so the two cannot disagree.
 */
test('every route in the app directory is scanned', async () => {
  // `__dirname` rather than `import.meta.url`: Playwright transpiles a spec to
  // CommonJS, where `import.meta` is a syntax error and the whole file silently
  // fails to load as "no tests found".
  const appDirectory = resolve(__dirname, '..', 'app');

  async function routesUnder(directory: string, prefix: string): Promise<string[]> {
    const entries = await readdir(directory, { withFileTypes: true });
    const found: string[] = [];

    for (const entry of entries) {
      if (entry.isDirectory()) {
        // A route group `(name)` organises files without appearing in the URL.
        const segment = /^\(.*\)$/.test(entry.name) ? prefix : `${prefix}/${entry.name}`;
        found.push(...(await routesUnder(join(directory, entry.name), segment)));
        // Every extension Next resolves, not only the two this repository
        // happens to use. A `page.js` added later would otherwise emit no route,
        // fail no assertion, and never be scanned — the one way this walker can
        // fail *open*.
      } else if (/^page\.(tsx|ts|jsx|js|mjs)$/.test(entry.name)) {
        found.push(prefix === '' ? '/' : prefix);
      }
    }

    return found;
  }

  // A scan visits a concrete URL; the walker emits the router's own path, which
  // for a dynamic segment is the literal `[id]`. An entry says which pattern it
  // stands for — otherwise every dynamic route reads as unscanned and the guard
  // cries wolf until somebody silences it.
  //
  // **The pattern is checked against the route rather than believed.** Free text
  // compared against nothing reintroduces the hole this walker exists to close,
  // one indirection out: an entry claiming `pattern: '/people/[id]'` while
  // visiting `/people` would mark the dynamic route covered by a scan that never
  // loads it. A pattern must match its own route segment for segment, with
  // `[…]` matching any single segment.
  const declared = new Set<string>();
  for (const scan of SCANS) {
    const path = scan.route.split('?')[0];
    const pattern = 'pattern' in scan && scan.pattern ? scan.pattern : path;

    const patternSegments = pattern.split('/');
    const pathSegments = path.split('/');

    expect(
      patternSegments.length,
      `"${scan.name}" declares pattern ${pattern}, which has a different number of segments from the route it visits (${path}).`,
    ).toBe(pathSegments.length);

    patternSegments.forEach((segment, index) => {
      if (/^\[.+\]$/.test(segment)) {
        expect(
          pathSegments[index].length,
          `"${scan.name}" declares a dynamic segment ${segment} but visits an empty one.`,
        ).toBeGreaterThan(0);
        return;
      }

      expect(
        pathSegments[index],
        `"${scan.name}" declares pattern ${pattern}, which does not match the route it visits (${path}).`,
      ).toBe(segment);
    });

    declared.add(pattern);
  }

  const actual = await routesUnder(appDirectory, '');

  expect(actual.length).toBeGreaterThan(0);
  for (const route of actual) {
    expect(
      declared.has(route),
      `${route} is a route and is not in SCANS, so axe never sees it. ` +
        `CLAUDE.md commits to axe-core over every route.`,
    ).toBe(true);
  }
});
