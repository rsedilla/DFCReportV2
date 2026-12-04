import { randomUUID } from 'node:crypto';

import request from 'supertest';

import { DccFiguresService } from '../../src/attendance/dcc-figures.service';
import { recordClosesAt } from '../../src/common/time/submission-window';
import { createTestDb, truncateAll } from '../setup/database';
import {
  addCellMember,
  assignTo,
  createAccount,
  createCell,
  createPerson,
  createTestApp,
} from '../setup/fixtures';

import type { INestApplication } from '@nestjs/common';
import type { Kysely } from 'kysely';
import type { Database } from '../../src/database/schema';
import type { TestAccount, TestPerson } from '../setup/fixtures';

/**
 * Attendance before the system (SKILL.md sections 9, 12 and 20, decision 0521): the Admin and
 * a Network Admin record how many DCC Sundays and Cell Group meetings a person attended before
 * their attendance was recorded here, with a reason, and each stage counts it.
 *
 * The tree: Wilma (Women's root) -> Wanda (Leader account) -> Winnie. Mario (Men's root) ->
 * Milo. Nora is the Women's Network Admin and Ada the Admin, both outside the tree. Every name
 * is invented (CLAUDE.md, Secrets).
 */
describe('attendance before the system (decision 0521)', () => {
  let app: INestApplication;
  let db: Kysely<Database>;

  let admin: TestAccount;
  let networkAdmin: TestAccount;
  let wandaAccount: TestAccount;
  let womensRoot: TestPerson;
  let wanda: TestPerson;
  let winnie: TestPerson;
  let milo: TestPerson;

  beforeAll(async () => {
    db = createTestDb();
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
    await db.destroy();
  });

  beforeEach(async () => {
    await truncateAll(db);

    admin = await createAccount(app, db, {
      person: await createPerson(db, { firstName: 'Ada', network: 'WOMENS' }),
      roles: ['ADMIN'],
    });

    womensRoot = await createPerson(db, { firstName: 'Wilma', network: 'WOMENS' });
    await assignTo(db, womensRoot.id, null);
    const mensRoot = await createPerson(db, { firstName: 'Mario', network: 'MENS' });
    await assignTo(db, mensRoot.id, null);

    wanda = await createPerson(db, { firstName: 'Wanda', network: 'WOMENS' });
    await assignTo(db, wanda.id, womensRoot.id);
    winnie = await createPerson(db, { firstName: 'Winnie', network: 'WOMENS' });
    await assignTo(db, winnie.id, wanda.id);
    milo = await createPerson(db, { firstName: 'Milo', network: 'MENS' });
    await assignTo(db, milo.id, mensRoot.id);

    wandaAccount = await createAccount(app, db, { person: wanda, roles: ['LEADER'] });
    networkAdmin = await createAccount(app, db, {
      person: await createPerson(db, { firstName: 'Nora', network: 'WOMENS' }),
      roles: ['NETWORK_ADMIN'],
    });
  });

  const server = () => app.getHttpServer();

  const read = (account: TestAccount, person: TestPerson) =>
    request(server())
      .get(`/api/v1/people/${person.id}/before-the-system`)
      .set('Authorization', `Bearer ${account.accessToken}`);

  const save = (
    account: TestAccount,
    person: TestPerson,
    body: { dcc_count: number; cell_count: number; reason?: string; version?: number },
  ) =>
    request(server())
      .put(`/api/v1/people/${person.id}/before-the-system`)
      .set('Authorization', `Bearer ${account.accessToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({ reason: 'In DCC and her Cell Group since 2019.', version: 0, ...body });

  const settings = (path: string, body: Record<string, unknown> = {}, method = 'post') =>
    (method === 'patch' ? request(server()).patch(path) : request(server()).post(path))
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .set('Idempotency-Key', randomUUID())
      .send(body);

  const code = (response: request.Response) => response.body.error?.code as string;

  const rowsOf = (person: TestPerson) =>
    db
      .selectFrom('attendance_before_system')
      .selectAll()
      .where('person_id', '=', person.id)
      .execute();

  const audits = (person: TestPerson) =>
    db
      .selectFrom('audit_log')
      .selectAll()
      .where('action', '=', 'attendance_before_system.recorded')
      .where('target_id', '=', person.id)
      .execute();

  describe('who sets a count', () => {
    it('the Admin sets one with a reason, audited, and reads it back', async () => {
      const saved = await save(admin, winnie, { dcc_count: 2, cell_count: 4 }).expect(200);

      expect(saved.body).toMatchObject({
        person_id: winnie.id,
        dcc_count: 2,
        cell_count: 4,
        version: 1,
        open: true,
        may_change: true,
      });
      expect(saved.body.set.reason).toBe('In DCC and her Cell Group since 2019.');
      expect(saved.body.set.by.name).toContain('Ada');

      const [entry] = await audits(winnie);
      expect(entry.reason).toBe('In DCC and her Cell Group since 2019.');
      expect(entry.before).toBeNull();
      expect(entry.after).toMatchObject({ dcc_count: 2, cell_count: 4 });

      expect((await read(admin, winnie).expect(200)).body.dcc_count).toBe(2);
    });

    it('a Network Admin sets one in their own Network', async () => {
      await save(networkAdmin, winnie, { dcc_count: 1, cell_count: 0 }).expect(200);
      expect(await rowsOf(winnie)).toHaveLength(1);
    });

    it('refuses a Network Admin the other Network, a Network root, and changes nothing', async () => {
      expect(code(await save(networkAdmin, milo, { dcc_count: 1, cell_count: 0 }))).toBe(
        'SCOPE_DENIED',
      );
      expect(code(await save(networkAdmin, womensRoot, { dcc_count: 1, cell_count: 0 }))).toBe(
        'SCOPE_DENIED',
      );
      expect(await rowsOf(milo)).toHaveLength(0);
      expect(await rowsOf(womensRoot)).toHaveLength(0);
    });

    it('refuses a Leader over the person, by role', async () => {
      const response = await save(wandaAccount, winnie, { dcc_count: 1, cell_count: 0 });
      expect([response.status, code(response)]).toEqual([403, 'CAPABILITY_DENIED']);
      expect(code(await read(wandaAccount, winnie))).toBe('CAPABILITY_DENIED');
    });

    it('refuses a blank reason, and a count above 5', async () => {
      expect(code(await save(admin, winnie, { dcc_count: 1, cell_count: 0, reason: '  ' }))).toBe(
        'VALIDATION_FAILED',
      );
      expect(code(await save(admin, winnie, { dcc_count: 6, cell_count: 0 }))).toBe(
        'VALIDATION_FAILED',
      );
      expect(code(await save(admin, winnie, { dcc_count: 0, cell_count: 6 }))).toBe(
        'VALIDATION_FAILED',
      );
    });

    it('the database refuses a count above 5 however it is written (decision 0522)', async () => {
      const row = (dcc: number, cell: number) =>
        db
          .insertInto('attendance_before_system')
          .values({
            person_id: winnie.id,
            dcc_count: dcc,
            cell_count: cell,
            effective_week: '2026-11-30',
            reason: 'Written around the API.',
            set_by: admin.id,
          })
          .execute();
      await expect(row(6, 0)).rejects.toThrow(/attendance_before_system_dcc_count/);
      await expect(row(0, 6)).rejects.toThrow(/attendance_before_system_cell_count/);
    });

    it('4 alone is a 4th Timer, and Regular alone is Regular (decision 0522)', async () => {
      const stage = () =>
        request(server())
          .get(`/api/v1/cells/people/${winnie.id}/attendance`)
          .set('Authorization', `Bearer ${admin.accessToken}`)
          .expect(200);

      await save(admin, winnie, { dcc_count: 0, cell_count: 4 }).expect(200);
      expect((await stage()).body).toMatchObject({
        attended: 0,
        before_system: 4,
        classification: '4TH_TIMER',
      });

      await save(admin, winnie, { dcc_count: 0, cell_count: 5, version: 1 }).expect(200);
      expect((await stage()).body).toMatchObject({
        attended: 0,
        before_system: 5,
        classification: 'REGULAR',
      });
    });

    it('refuses an archived person', async () => {
      const at = new Date();
      await db
        .updateTable('person_lifecycle')
        .set({ ended_at: at })
        .where('person_id', '=', winnie.id)
        .where('ended_at', 'is', null)
        .execute();
      await db
        .insertInto('person_lifecycle')
        .values({
          person_id: winnie.id,
          state: 'ARCHIVED',
          reason: 'WORKING_AWAY' as never,
          started_at: at,
        })
        .execute();

      expect(code(await save(admin, winnie, { dcc_count: 1, cell_count: 0 }))).toBe(
        'INVARIANT_VIOLATION',
      );
    });
  });

  describe('changing a saved count', () => {
    it('saves a new row and keeps the old one, and refuses a stale version', async () => {
      await save(admin, winnie, { dcc_count: 4, cell_count: 4 }).expect(200);

      const stale = await save(admin, winnie, { dcc_count: 2, cell_count: 4, version: 0 });
      expect([stale.status, code(stale)]).toEqual([409, 'VERSION_CONFLICT']);

      const changed = await save(admin, winnie, {
        dcc_count: 2,
        cell_count: 4,
        version: 1,
        reason: 'She started DCC in 2025, not 2019.',
      }).expect(200);
      expect(changed.body).toMatchObject({ dcc_count: 2, version: 2 });
      expect(await rowsOf(winnie)).toHaveLength(2);
      expect((await audits(winnie)).map((entry) => entry.before)).toContainEqual({
        dcc_count: 4,
        cell_count: 4,
      });
    });

    it('writes nothing when neither count changes', async () => {
      await save(admin, winnie, { dcc_count: 3, cell_count: 1 }).expect(200);
      await save(admin, winnie, { dcc_count: 3, cell_count: 1, version: 1 }).expect(200);

      expect(await rowsOf(winnie)).toHaveLength(1);
      expect(await audits(winnie)).toHaveLength(1);
    });

    it('lets a Network Admin change one only while the switch says so', async () => {
      await save(admin, winnie, { dcc_count: 4, cell_count: 4 }).expect(200);
      await settings(
        '/api/v1/settings/before-the-system/changes-by',
        { changes_by: 'ADMIN' },
        'patch',
      ).expect(200);

      const refused = await save(networkAdmin, winnie, { dcc_count: 2, cell_count: 4, version: 1 });
      expect([refused.status, code(refused)]).toEqual([403, 'CAPABILITY_DENIED']);
      expect((await read(networkAdmin, winnie).expect(200)).body.may_change).toBe(false);

      // Setting a count the first time is not governed by the switch.
      await save(networkAdmin, wanda, { dcc_count: 1, cell_count: 0 }).expect(200);

      await settings(
        '/api/v1/settings/before-the-system/changes-by',
        { changes_by: 'ADMIN_AND_NETWORK_ADMINS' },
        'patch',
      ).expect(200);
      await save(networkAdmin, winnie, { dcc_count: 2, cell_count: 4, version: 1 }).expect(200);
    });

    it('refuses an update or a delete at the database', async () => {
      await save(admin, winnie, { dcc_count: 1, cell_count: 0 }).expect(200);

      await expect(
        db.updateTable('attendance_before_system').set({ dcc_count: 4 }).execute(),
      ).rejects.toThrow(/append-only/);
      await expect(db.deleteFrom('attendance_before_system').execute()).rejects.toThrow(
        /append-only/,
      );
    });
  });

  describe('closing and reopening', () => {
    it('refuses every save while closed, and reopens with a reason, audited', async () => {
      await settings('/api/v1/settings/before-the-system/close').expect(200);
      expect(code(await settings('/api/v1/settings/before-the-system/close'))).toBe(
        'INVARIANT_VIOLATION',
      );

      expect(code(await save(admin, winnie, { dcc_count: 1, cell_count: 0 }))).toBe(
        'INVARIANT_VIOLATION',
      );
      expect((await read(admin, winnie).expect(200)).body).toMatchObject({
        open: false,
        may_change: false,
      });

      expect(code(await settings('/api/v1/settings/before-the-system/reopen'))).toBe(
        'VALIDATION_FAILED',
      );
      await settings('/api/v1/settings/before-the-system/reopen', {
        reason: 'Three people were missed.',
      }).expect(200);

      const reopened = await db
        .selectFrom('audit_log')
        .selectAll()
        .where('action', '=', 'setting.changed')
        .where('target_id', '=', 'before_system_open')
        .orderBy('occurred_at', 'desc')
        .executeTakeFirstOrThrow();
      expect(reopened.reason).toBe('Three people were missed.');
      expect(reopened.after).toEqual({ value: true });

      await save(admin, winnie, { dcc_count: 1, cell_count: 0 }).expect(200);
    });

    it('refuses a Network Admin every Settings route', async () => {
      const response = await request(server())
        .post('/api/v1/settings/before-the-system/close')
        .set('Authorization', `Bearer ${networkAdmin.accessToken}`)
        .set('Idempotency-Key', randomUUID());
      expect(code(response)).toBe('CAPABILITY_DENIED');
    });
  });

  describe('the stages count it', () => {
    /** A Sunday of a closed month, recorded Present for Winnie. */
    async function attendSunday(date: string): Promise<void> {
      const event = await db
        .insertInto('dcc_events')
        .values({ event_date: date })
        .returning('id')
        .executeTakeFirstOrThrow();
      await db
        .insertInto('dcc_attendance')
        .values({
          dcc_event_id: event.id,
          person_id: winnie.id,
          present: true,
          responsible_leader_id: wanda.id,
          recorded_by: admin.id,
        })
        .execute();
    }

    /** A count taking effect from the week beginning `monday`. */
    async function countFrom(
      person: TestPerson,
      monday: string,
      dcc: number,
      cell = 0,
      setBy = admin,
    ) {
      await db
        .insertInto('attendance_before_system')
        .values({
          person_id: person.id,
          dcc_count: dcc,
          cell_count: cell,
          effective_week: monday,
          reason: 'Set for the test.',
          set_by: setBy.id,
        })
        .execute();
    }

    const classification = async (period: string) =>
      (
        await request(server())
          .get(`/api/v1/reports/dcc/monthly?period=${period}&scope=WHOLE_CHURCH`)
          .set('Authorization', `Bearer ${admin.accessToken}`)
          .expect(200)
      ).body.classification as Record<string, number>;

    it('a month reads the latest count whose month is that month or earlier', async () => {
      await attendSunday('2026-03-08');
      await attendSunday('2026-05-10');
      // Saved first, from March's first week: one Sunday before. Then from May's: four or more.
      await countFrom(winnie, '2026-03-02', 1);
      await countFrom(winnie, '2026-05-04', 4);

      // March: one recorded and one before, a 2nd Timer. The May count does not reach back.
      expect(await classification('2026-03-01')).toMatchObject({ second_timer: 1, vip: 0 });
      // May: two recorded and four before, a Regular.
      expect(await classification('2026-05-01')).toMatchObject({ regular: 1 });

      // Section 20: both views still sum to the unique-people total. The count moves a
      // person's bucket of the classification view and adds nobody to the population.
      const may = await request(server())
        .get('/api/v1/reports/dcc/monthly?period=2026-05-01&scope=WHOLE_CHURCH')
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
      const sum = (values: Record<string, number>) =>
        Object.values(values).reduce((total, value) => total + value, 0);
      expect(may.body.unique_people).toBe(1);
      expect(sum(may.body.classification as Record<string, number>)).toBe(1);
      expect(
        (may.body.buckets as { people: number }[]).reduce((total, b) => total + b.people, 0),
      ).toBe(1);
      // The unique-people total is the records alone: nobody attended in April.
      const april = await request(server())
        .get('/api/v1/reports/dcc/monthly?period=2026-04-01&scope=WHOLE_CHURCH')
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
      expect(april.body.unique_people).toBe(0);
    });

    it('a person’s own page counts it, and keeps the Sundays recorded here apart', async () => {
      await attendSunday('2026-03-08');
      await save(admin, winnie, { dcc_count: 2, cell_count: 3 }).expect(200);

      const dcc = await request(server())
        .get(`/api/v1/dcc/people/${winnie.id}/attendance`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
      expect(dcc.body).toMatchObject({
        attended: 1,
        before_system: 2,
        classification: '3RD_TIMER',
      });

      const cell = await request(server())
        .get(`/api/v1/cells/people/${winnie.id}/attendance`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
      expect(cell.body).toEqual({
        person_id: winnie.id,
        attended: 0,
        before_system: 3,
        classification: '3RD_TIMER',
      });
    });

    it('a merged pair takes the larger count, each count on its own', async () => {
      const duplicate = await createPerson(db, { firstName: 'Winifred', network: 'WOMENS' });
      await countFrom(winnie, '2026-03-02', 1, 4);
      await countFrom(duplicate, '2026-03-02', 3, 0);
      await db
        .updateTable('persons')
        .set({ merged_into_id: winnie.id, merged_at: new Date(), merge_reason: 'Recorded twice' })
        .where('id', '=', duplicate.id)
        .execute();

      const dcc = await request(server())
        .get(`/api/v1/dcc/people/${winnie.id}/attendance`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
      expect(dcc.body.before_system).toBe(3);

      const cell = await request(server())
        .get(`/api/v1/cells/people/${winnie.id}/attendance`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
      expect(cell.body.before_system).toBe(4);
    });

    it('a closed week keeps its stage when a count takes effect later in its month', async () => {
      await attendSunday('2026-03-08');
      await attendSunday('2026-03-22');
      // Four or more, taking effect from the week of 16 March: the week of 2 March had closed.
      await countFrom(winnie, '2026-03-16', 4);

      const figures = app.get(DccFiguresService);
      const noMerges = { absorbed: [], kept: [] };
      const lifetime = async (from: string, to: string) =>
        (await figures.rangeFigures(db, from, to, undefined, noMerges)).people.find(
          (person) => person.personId === winnie.id,
        )?.lifetimeThroughMonth;

      // The week of 2 March: one Sunday, and no count yet.
      expect(await lifetime('2026-03-02', '2026-03-08')).toBe(1);
      // The week of 16 March: two Sundays and four before.
      expect(await lifetime('2026-03-16', '2026-03-22')).toBe(6);
      // The month reads the count, its last day being after the count's week began.
      expect(await classification('2026-03-01')).toMatchObject({ regular: 1 });
    });

    it('a count saved through the route takes effect from the earliest week still open', async () => {
      await save(admin, winnie, { dcc_count: 2, cell_count: 0 }).expect(200);
      const [row] = await rowsOf(winnie);
      const now = Date.now();
      const monday = row.effective_week;
      const before = new Date(`${monday}T00:00:00Z`);
      before.setUTCDate(before.getUTCDate() - 7);

      expect(new Date(`${monday}T00:00:00Z`).getUTCDay()).toBe(1);
      // Its own week is open, and the week before it has closed.
      expect(now).toBeLessThan(recordClosesAt(monday).getTime());
      expect(now).toBeGreaterThanOrEqual(
        recordClosesAt(before.toISOString().slice(0, 10)).getTime(),
      );
    });

    it('a Cell report still adds up at Cell scope and over the church', async () => {
      const leader = await createPerson(db, { firstName: 'Lorna', network: 'WOMENS' });
      await assignTo(db, leader.id, womensRoot.id);
      const cell = await createCell(db, {
        leader,
        dayOfWeek: 6,
        createdAt: new Date('2026-01-01T00:00:00+08:00'),
      });
      const tess = await addCellMember(db, cell, { firstName: 'Tess', under: leader.id });
      const vina = await addCellMember(db, cell, { firstName: 'Vina', under: leader.id });

      for (const [day, present] of [
        ['2026-03-07', [tess, vina]],
        ['2026-03-14', [tess]],
      ] as [string, TestPerson[]][]) {
        const monday = new Date(`${day}T00:00:00Z`);
        monday.setUTCDate(monday.getUTCDate() - 5);
        const meeting = await db
          .insertInto('cell_meetings')
          .values({
            cell_id: cell.id,
            scheduled_date: day,
            scheduled_time: '19:00',
            week_starting: monday.toISOString().slice(0, 10),
            reporting_month: '2026-03-01',
            status: 'HELD',
            responsible_leader_id: leader.id,
            submitted_by: admin.id,
            submitted_at: new Date(`${day}T21:00:00+08:00`),
          } as never)
          .returning('id')
          .executeTakeFirstOrThrow();
        for (const person of [tess, vina]) {
          await db
            .insertInto('cell_attendance')
            .values({
              cell_meeting_id: meeting.id,
              person_id: person.id,
              present: present.includes(person),
              recorded_by: admin.id,
            })
            .execute();
        }
      }
      // Tess attended four or more before the system; Vina none.
      await countFrom(tess, '2026-03-02', 0, 4);

      const sum = (values: Record<string, number>) =>
        Object.values(values).reduce((total, value) => total + value, 0);
      for (const scope of [`scope=CELL&cell_id=${cell.id}`, 'scope=WHOLE_CHURCH']) {
        const body = (
          await request(server())
            .get(`/api/v1/reports/cells/monthly?period=2026-03-01&${scope}`)
            .set('Authorization', `Bearer ${admin.accessToken}`)
            .expect(200)
        ).body;
        expect(body.unique_people).toBe(2);
        // Tess: two meetings and four before, a Regular. Vina: one meeting, a VIP.
        expect(body.classification).toMatchObject({ regular: 1, vip: 1 });
        expect(sum(body.classification as Record<string, number>)).toBe(2);
        if (body.buckets) {
          expect(
            (body.buckets as { people: number }[]).reduce((total, b) => total + b.people, 0),
          ).toBe(2);
        }
      }
    });

    it('a merged pair is one count: shown, changed and replaced as one', async () => {
      const duplicate = await createPerson(db, { firstName: 'Winifred', network: 'WOMENS' });
      // The duplicate carried four or more by mistake, set by Nora; the record kept, one.
      await countFrom(winnie, '2026-03-02', 1, 0);
      await countFrom(duplicate, '2026-03-02', 4, 0, networkAdmin);
      await db
        .updateTable('persons')
        .set({ merged_into_id: winnie.id, merged_at: new Date(), merge_reason: 'Recorded twice' })
        .where('id', '=', duplicate.id)
        .execute();

      const shown = (await read(admin, winnie).expect(200)).body;
      expect(shown).toMatchObject({ dcc_count: 4, version: 2 });
      // The line under the stage names the save whose count it shows.
      expect(shown.set.by.name).toContain('Nora');

      // A Network Admin is not setting it the first time: the switch reaches the pair.
      await settings(
        '/api/v1/settings/before-the-system/changes-by',
        { changes_by: 'ADMIN' },
        'patch',
      ).expect(200);
      expect((await read(networkAdmin, winnie).expect(200)).body.may_change).toBe(false);
      expect(
        code(await save(networkAdmin, winnie, { dcc_count: 1, cell_count: 0, version: 2 })),
      ).toBe('CAPABILITY_DENIED');

      // The Admin corrects it down, and the duplicate's count no longer counts.
      await save(admin, winnie, {
        dcc_count: 1,
        cell_count: 0,
        version: 2,
        reason: 'The duplicate was entered wrongly.',
      }).expect(200);
      const [replacing] = (await rowsOf(winnie)).filter((row) => row.replaces_records.length > 0);
      expect(replacing?.dcc_count).toBe(1);
      expect(replacing?.replaces_records).toEqual([duplicate.id]);

      const dcc = await request(server())
        .get(`/api/v1/dcc/people/${winnie.id}/attendance`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
      expect(dcc.body.before_system).toBe(1);
      expect((await read(admin, winnie).expect(200)).body).toMatchObject({
        dcc_count: 1,
        version: 3,
      });
    });

    it('a record merged after a correction still counts by the larger count', async () => {
      const first = await createPerson(db, { firstName: 'Winona', network: 'WOMENS' });
      const second = await createPerson(db, { firstName: 'Wynne', network: 'WOMENS' });
      // The second duplicate's count was saved before anything here.
      await countFrom(second, '2026-03-02', 3, 0);
      await countFrom(winnie, '2026-03-02', 1, 0);
      await countFrom(first, '2026-03-02', 4, 0);
      const merge = (duplicate: TestPerson) =>
        db
          .updateTable('persons')
          .set({ merged_into_id: winnie.id, merged_at: new Date(), merge_reason: 'Recorded twice' })
          .where('id', '=', duplicate.id)
          .execute();

      await merge(first);
      // The Admin corrects the pair down, replacing the first duplicate's four.
      await save(admin, winnie, { dcc_count: 1, cell_count: 0, version: 2 }).expect(200);
      expect((await read(admin, winnie).expect(200)).body.dcc_count).toBe(1);

      // The second duplicate is merged afterwards: the correction did not replace its three.
      await merge(second);
      expect((await read(admin, winnie).expect(200)).body.dcc_count).toBe(3);
    });
  });
});
