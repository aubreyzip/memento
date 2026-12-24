import { randomUUID } from 'node:crypto';

import { initializeSchema } from '@/database/initialize-schema';
import { openNodeSqlDatabase, type NodeSqlDatabase } from '@/database/testing/node-sql-database';
import { BUILT_IN_CATEGORIES, BUILT_IN_COLLECTION_TYPES } from '@/domain/catalog';
import { localDateTimeToUtc } from '@/domain/dates';
import { assignedTo } from '@/domain/entry-placement';
import type { ReminderTiming } from '@/domain/reminders';
import { createCatalogServices, type CatalogServices } from '@/features/catalog/catalog-services';
import type { MediaPorts } from '@/features/photos/ports';
import { createI18n, translatorFor } from '@/localization/i18n';

import { notificationContent } from '../notification-content';
import { reconcile } from '../reconcile';
import { ReminderScheduler } from '../reminder-scheduler';
import { FakeNotifications } from '../testing/fake-notifications';

const i18n = createI18n();
const en = translatorFor(i18n, 'en');
const tr = translatorFor(i18n, 'tr');

const EVENTS = BUILT_IN_CATEGORIES.find((c) => c.key === 'IMPORTANT_DATES')!.id;
const local = (day: string, time: string) => localDateTimeToUtc(day, time);
const NOW = new Date(local('2026-12-14', '12:00'));
const DAY_BEFORE: ReminderTiming = { kind: 'BEFORE_DATE', daysBefore: 1, localTime: '09:00' };
const at = (day: string, time: string): ReminderTiming => ({ kind: 'AT', atUtc: local(day, time) });

describe('reconcile (FR-083)', () => {
  const want = (reminderId: string, fireAt: string, title = 'T') => ({
    reminderId,
    entryId: 'e',
    fireAt,
    title,
    body: null,
  });
  const held = (id: string, reminderId: string | null, fireAt: string | null, title = 'T') => ({
    id,
    reminderId,
    fireAt,
    title,
    body: null,
  });
  const A = '2027-01-01T09:00:00.000Z';
  const B = '2027-01-02T09:00:00.000Z';

  it('keeps exact matches, replaces changed ones, and cancels the rest', () => {
    const plan = reconcile(
      [want('r1', A), want('r2', B), want('r3', A, 'New title'), want('r4', A)],
      [],
      [
        held('n1', 'r1', '2027-01-01T09:00:00Z'),
        held('n2', 'r2', A),
        held('n3', 'r3', A, 'Old title'),
        held('n4', 'gone', A),
        held('n5', null, null),
        held('n6', 'r1', A),
      ],
    );

    expect([...plan.keep]).toEqual([['r1', 'n1']]);
    expect(plan.cancel).toEqual(['n2', 'n3', 'n4', 'n5', 'n6']);
    expect(plan.schedule.map((r) => r.reminderId)).toEqual(['r2', 'r3', 'r4']);
  });
});

describe('notificationContent (O-030, O-070)', () => {
  it('shows the title and how far off the date is', () => {
    expect(notificationContent('Ada', DAY_BEFORE, 'shown', en)).toEqual({
      title: 'Ada',
      body: 'Tomorrow',
    });
    const inThree: ReminderTiming = { kind: 'BEFORE_DATE', daysBefore: 3, localTime: '09:00' };
    expect(notificationContent('Ada', inThree, 'shown', tr)).toEqual({
      title: 'Ada',
      body: '3 gün sonra',
    });
    expect(notificationContent('Ada', at('2027-01-01', '09:00'), 'shown', en).body).toBe(
      'Reminder',
    );
  });

  it('shows no entry content when hidden', () => {
    expect(notificationContent('Ada', DAY_BEFORE, 'hidden', en)).toEqual({
      title: 'Memento reminder',
      body: null,
    });
  });
});

describe('ReminderScheduler (FR-081 to FR-084, SDD §11)', () => {
  let db: NodeSqlDatabase;
  let os: FakeNotifications;
  let scheduler: ReminderScheduler;
  let services: CatalogServices;
  let changes: number;
  let collection: string;
  let birthday: string;
  /** The scheduler's clock; starts at `NOW`. */
  let now: Date;

  const media = {} as MediaPorts;
  /** A scheduler as each app start creates it. */
  const startApp = () =>
    new ReminderScheduler({
      reminders: services.reminders,
      notifications: os,
      now: () => now,
    });
  const ready = async () => {
    scheduler.setText({ preference: 'shown', t: en });
    await scheduler.sync();
  };

  beforeEach(async () => {
    db = openNodeSqlDatabase();
    now = NOW;
    await initializeSchema(db, { now: () => new Date().toISOString() });
    changes = 0;
    services = createCatalogServices(
      db,
      { now: () => NOW.toISOString(), newId: randomUUID, timeZone: () => 'Europe/Istanbul' },
      media,
      () => changes++,
    );
    os = new FakeNotifications();
    scheduler = startApp();
    collection = (
      await services.collections.create({ typeId: BUILT_IN_COLLECTION_TYPES[0].id, name: 'Ada' })
    ).id;
    birthday = (
      await services.entries.create({
        placement: assignedTo(collection, EVENTS),
        title: 'Birthday',
        dateStart: '1990-12-20',
        recurrence: 'YEARLY',
      })
    ).id;
  });
  afterEach(() => db.close());

  it('does nothing until the notification text is known', async () => {
    await services.reminders.create(birthday, DAY_BEFORE);
    await scheduler.sync();
    expect(os.summary()).toEqual([]);
  });

  it('schedules due reminders and records their notification IDs', async () => {
    const reminder = await services.reminders.create(birthday, DAY_BEFORE);
    await ready();

    expect(os.summary()).toEqual([
      [reminder.id, local('2026-12-19', '09:00'), 'Birthday', 'Tomorrow'],
    ]);
    expect(os.channelName).toBe('Reminders');
    const [id] = os.held.keys();
    expect((await services.reminders.get(reminder.id))!.notificationId).toBe(id);
  });

  it('leaves matching notifications alone on the next sync', async () => {
    await services.reminders.create(birthday, DAY_BEFORE);
    await ready();
    const before = [...os.held.keys()];
    await scheduler.sync();
    expect([...os.held.keys()]).toEqual(before);
  });

  it('sets lost alarms again on the next app start after a force stop', async () => {
    const reminder = await services.reminders.create(birthday, DAY_BEFORE);
    await ready();
    os.forceStop();

    scheduler = startApp();
    await ready();

    expect(os.held.size).toBe(1);
    const [id] = os.held.keys();
    expect(os.alarms.get(id)).toBe('exact');
    expect((await services.reminders.get(reminder.id))!.notificationId).toBe(id);
  });

  it('sets inexact alarms on the next app start after exact alarms are turned off', async () => {
    await services.reminders.create(birthday, DAY_BEFORE);
    await ready();
    os.revokeExactAlarms();

    scheduler = startApp();
    await ready();

    expect(os.held.size).toBe(1);
    expect([...os.alarms.values()]).toEqual(['inexact']);
  });

  it('makes scheduled reminders exact once exact alarms are allowed (O-069)', async () => {
    os.exactAllowed = false;
    await services.reminders.create(birthday, DAY_BEFORE);
    await ready();
    expect([...os.alarms.values()]).toEqual(['inexact']);

    await os.requestExactAlarms();
    await scheduler.sync();

    expect(os.held.size).toBe(1);
    expect([...os.alarms.values()]).toEqual(['exact']);
  });

  describe('a due reminder Android has not delivered yet', () => {
    const DUE = local('2026-12-14', '13:00');

    /** Without exact alarms Android may deliver late: it is 13:01 and the alarm is still set. */
    const waiting = async (timing: ReminderTiming = { kind: 'AT', atUtc: DUE }) => {
      os.exactAllowed = false;
      const { id } = await services.reminders.create(birthday, timing);
      await ready();
      const [osId] = os.held.keys();
      now = new Date(local('2026-12-14', '13:01'));
      return { id, osId };
    };

    it('stays set when the app is opened, and is cleared once delivered', async () => {
      const { id, osId } = await waiting();

      await scheduler.sync();
      scheduler = startApp();
      await ready();
      expect([...os.alarms.keys()]).toEqual([osId]);
      expect((await services.reminders.get(id))!.notificationId).toBe(osId);

      os.deliverDue(now);
      await scheduler.sync();
      expect(os.held.size).toBe(0);
      expect((await services.reminders.get(id))!.notificationId).toBeNull();
    });

    it('stays set when exact alarms are allowed meanwhile', async () => {
      const { osId } = await waiting();
      await os.requestExactAlarms();
      await scheduler.sync();
      expect([...os.alarms.keys()]).toEqual([osId]);
    });

    it('stays set next to the next occurrence of a repeating one', async () => {
      await services.entries.update(birthday, { dateStart: '1990-12-14' });
      const { id, osId } = await waiting({
        kind: 'BEFORE_DATE',
        daysBefore: 0,
        localTime: '13:00',
      });
      await scheduler.sync();
      await scheduler.sync();

      expect(os.summary().map(([, fireAt]) => fireAt)).toEqual([DUE, local('2027-12-14', '13:00')]);
      const next = [...os.held.keys()].find((held) => held !== osId);
      expect((await services.reminders.get(id))!.notificationId).toBe(next);
    });

    it('is cancelled when its reminder is turned off, moved, or deleted', async () => {
      const off = await waiting();
      await services.reminders.setEnabled(off.id, false);
      await scheduler.sync();
      expect(os.held.size).toBe(0);

      now = NOW;
      const moved = await waiting();
      await services.reminders.update(moved.id, at('2026-12-16', '10:00'));
      await scheduler.sync();
      expect(os.summary().map(([, fireAt]) => fireAt)).toEqual([local('2026-12-16', '10:00')]);
      await services.reminders.delete(moved.id);

      now = NOW;
      const gone = await waiting();
      await services.reminders.delete(gone.id);
      await scheduler.sync();
      expect(os.held.size).toBe(0);
    });

    it('is cancelled when its text must no longer be shown (O-070)', async () => {
      await waiting();
      scheduler.setText({ preference: 'hidden', t: en });
      await scheduler.sync();
      expect(os.held.size).toBe(0);
    });
  });

  it('reschedules when the entry date, title, or language changes', async () => {
    const reminder = await services.reminders.create(birthday, DAY_BEFORE);
    await ready();

    await services.entries.update(birthday, { title: 'Ada turns 37', dateStart: '1990-12-22' });
    await scheduler.sync();
    expect(os.summary()).toEqual([
      [reminder.id, local('2026-12-21', '09:00'), 'Ada turns 37', 'Tomorrow'],
    ]);

    scheduler.setText({ preference: 'shown', t: tr });
    await scheduler.sync();
    expect(os.summary()[0][3]).toBe('Yarın');
    expect(os.held.size).toBe(1);
  });

  it('hides entry content when the setting says so (O-070)', async () => {
    await services.reminders.create(birthday, DAY_BEFORE);
    scheduler.setText({ preference: 'hidden', t: en });
    await scheduler.sync();
    expect(os.summary()[0].slice(2)).toEqual(['Memento reminder', null]);
  });

  it('cancels notifications of disabled, deleted, and archived reminders (O-025, FR-084)', async () => {
    const off = await services.reminders.create(birthday, at('2026-12-15', '10:00'));
    const gone = await services.reminders.create(birthday, at('2026-12-16', '10:00'));
    await services.reminders.create(birthday, DAY_BEFORE);
    await ready();
    expect(os.held.size).toBe(3);

    await services.reminders.setEnabled(off.id, false);
    await services.reminders.delete(gone.id);
    await scheduler.sync();
    expect(os.summary().map(([id]) => id)).not.toContain(off.id);
    expect(os.held.size).toBe(1);
    expect((await services.reminders.get(off.id))!.notificationId).toBeNull();

    await services.collections.setArchived(collection, true);
    await scheduler.sync();
    expect(os.held.size).toBe(0);

    // Restoring brings future reminders back (O-025).
    await services.collections.setArchived(collection, false);
    await scheduler.sync();
    expect(os.held.size).toBe(1);

    await services.entries.delete(birthday);
    await scheduler.sync();
    expect(os.held.size).toBe(0);
  });

  it('schedules nothing without permission and keeps the reminders (FR-082)', async () => {
    const reminder = await services.reminders.create(birthday, DAY_BEFORE);
    await ready();
    os.permissionState = 'denied';
    await scheduler.sync();

    expect(os.held.size).toBe(0);
    expect(await services.reminders.get(reminder.id)).toMatchObject({
      isEnabled: true,
      notificationId: null,
    });
  });

  it('keeps going when one notification fails, and retries it next time', async () => {
    const failing = await services.reminders.create(birthday, at('2026-12-15', '10:00'));
    await services.reminders.create(birthday, DAY_BEFORE);
    os.failFor.add(failing.id);
    await ready();
    expect(os.held.size).toBe(1);
    expect((await services.reminders.get(failing.id))!.notificationId).toBeNull();

    os.failFor.clear();
    await scheduler.sync();
    expect(os.held.size).toBe(2);
  });

  it('runs again when changes arrive during a sync', async () => {
    await ready();
    const first = scheduler.sync();
    await services.reminders.create(birthday, DAY_BEFORE);
    const second = scheduler.sync();
    await Promise.all([first, second]);
    expect(os.held.size).toBe(1);
  });

  it('reports schedule-affecting changes through the catalog services', async () => {
    const reminder = await services.reminders.create(birthday, DAY_BEFORE);
    await services.reminders.setEnabled(reminder.id, false);
    await services.entries.update(birthday, { title: 'Renamed' });
    await services.entries.setArchived(birthday, true);
    await services.collections.setArchived(collection, true);
    expect(changes).toBe(5);
    // Reads do not count.
    await services.reminders.listForEntry(birthday);
    expect(changes).toBe(5);
  });
});

describe('ReminderScheduler.stop (O-033)', () => {
  it('waits for the running sync, then never syncs again', async () => {
    const notifications = new FakeNotifications();
    let release = () => {};
    const listScheduled = jest
      .spyOn(notifications, 'listScheduled')
      .mockImplementation(() => new Promise((resolve) => (release = () => resolve([]))));
    const scheduler = new ReminderScheduler({
      reminders: {
        listSchedulable: async () => [],
        listWithNotification: async () => [],
        setNotificationId: async () => {},
      },
      notifications,
      now: () => NOW,
    });
    scheduler.setText({ preference: 'shown', t: en });
    scheduler.requestSync();

    let stopped = false;
    const stopping = scheduler.stop().then(() => (stopped = true));
    await Promise.resolve();
    expect(stopped).toBe(false);
    release();
    await stopping;
    scheduler.requestSync();
    await scheduler.sync();
    expect(listScheduled).toHaveBeenCalledTimes(1);
  });
});
