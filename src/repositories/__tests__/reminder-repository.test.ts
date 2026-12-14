import { randomUUID } from 'node:crypto';

import { initializeSchema } from '@/database/initialize-schema';
import { openNodeSqlDatabase, type NodeSqlDatabase } from '@/database/testing/node-sql-database';
import { BUILT_IN_CATEGORIES, BUILT_IN_COLLECTION_TYPES } from '@/domain/catalog';
import { assignedTo, INBOX } from '@/domain/entry-placement';
import type { ReminderTiming } from '@/domain/reminders';

import { SqliteCollectionRepository } from '../collection-repository';
import { SqliteEntryRepository } from '../entry-repository';
import { SqliteReminderRepository } from '../reminder-repository';
import type { RepositoryDeps } from '../repository-deps';

const EVENTS = BUILT_IN_CATEGORIES.find((c) => c.key === 'IMPORTANT_DATES')!.id;
const NOTES = BUILT_IN_CATEGORIES.find((c) => c.key === 'GENERAL_NOTES')!.id;

const IN_JANUARY: ReminderTiming = { kind: 'AT', atUtc: '2027-01-05T10:00:00.000Z' };
const DAY_BEFORE: ReminderTiming = { kind: 'BEFORE_DATE', daysBefore: 1, localTime: '09:00' };

describe('reminder repository (DATABASE_DESIGN §3.10, O-032, O-068)', () => {
  let db: NodeSqlDatabase;
  let clock: number;
  let entries: SqliteEntryRepository;
  let collections: SqliteCollectionRepository;
  let reminders: SqliteReminderRepository;
  let home: string;
  let birthday: string;
  let note: string;

  // Each call returns a later time, so creation order is deterministic.
  const now = () => new Date(Date.UTC(2026, 11, 14, 9, 0, clock++)).toISOString();

  beforeEach(async () => {
    clock = 0;
    db = openNodeSqlDatabase();
    await initializeSchema(db, { now });
    const deps: RepositoryDeps = { now, newId: randomUUID };
    entries = new SqliteEntryRepository(db, deps);
    collections = new SqliteCollectionRepository(db, deps);
    reminders = new SqliteReminderRepository(db, { ...deps, timeZone: () => 'Europe/Istanbul' });
    home = (await collections.create({ typeId: BUILT_IN_COLLECTION_TYPES[0].id, name: 'Ada' })).id;
    birthday = (
      await entries.create({
        placement: assignedTo(home, EVENTS),
        title: 'Birthday',
        dateStart: '1990-01-10',
        recurrence: 'YEARLY',
      })
    ).id;
    note = (await entries.create({ placement: assignedTo(home, NOTES), title: 'Note' })).id;
  });
  afterEach(() => db.close());

  it('creates both kinds, enabled, with the time zone they were set in', async () => {
    const one = await reminders.create(birthday, IN_JANUARY);
    const two = await reminders.create(birthday, DAY_BEFORE);

    expect(one).toMatchObject({
      entryId: birthday,
      timing: IN_JANUARY,
      timeZoneId: 'Europe/Istanbul',
      notificationId: null,
      isEnabled: true,
    });
    expect(two.timing).toEqual(DAY_BEFORE);
    expect((await reminders.listForEntry(birthday)).map((r) => r.id)).toEqual([one.id, two.id]);
  });

  it('validates on create and update', async () => {
    await expect(reminders.create(note, DAY_BEFORE)).rejects.toMatchObject({
      code: 'reminder-needs-date',
    });
    await expect(
      reminders.create(note, { kind: 'AT', atUtc: '2026-12-01T10:00:00.000Z' }),
    ).rejects.toMatchObject({ code: 'reminder-in-past' });
    await expect(reminders.create(randomUUID(), IN_JANUARY)).rejects.toMatchObject({
      code: 'not-found',
    });
    const reminder = await reminders.create(note, IN_JANUARY);
    await expect(reminders.update(reminder.id, DAY_BEFORE)).rejects.toMatchObject({
      code: 'reminder-needs-date',
    });
    expect((await reminders.get(reminder.id))!.timing).toEqual(IN_JANUARY);
  });

  it('updates the timing and turns the reminder back on', async () => {
    const reminder = await reminders.create(birthday, IN_JANUARY);
    await reminders.setEnabled(reminder.id, false);
    expect((await reminders.get(reminder.id))!.isEnabled).toBe(false);

    const updated = await reminders.update(reminder.id, DAY_BEFORE);

    expect(updated).toMatchObject({ timing: DAY_BEFORE, isEnabled: true });
    expect(updated.updatedAt > reminder.updatedAt).toBe(true);
  });

  it('records notification IDs without touching updated_at', async () => {
    const reminder = await reminders.create(birthday, IN_JANUARY);
    await reminders.setNotificationId(reminder.id, 'os-1');

    const stored = (await reminders.get(reminder.id))!;
    expect(stored.notificationId).toBe('os-1');
    expect(stored.updatedAt).toBe(reminder.updatedAt);
    expect((await reminders.listWithNotification()).map((r) => r.id)).toEqual([reminder.id]);
  });

  it('returns the notification ID of a deleted reminder, for cancelling', async () => {
    const reminder = await reminders.create(birthday, IN_JANUARY);
    await reminders.setNotificationId(reminder.id, 'os-1');

    await expect(reminders.delete(reminder.id)).resolves.toBe('os-1');
    await expect(reminders.get(reminder.id)).resolves.toBeUndefined();
    await expect(reminders.delete(reminder.id)).resolves.toBeNull();
  });

  it('collects notification IDs by entry and by collection before a delete', async () => {
    const a = await reminders.create(birthday, IN_JANUARY);
    const b = await reminders.create(note, IN_JANUARY);
    await reminders.create(note, IN_JANUARY);
    const inbox = (await entries.create({ placement: INBOX, title: 'Quick note' })).id;
    const c = await reminders.create(inbox, IN_JANUARY);
    for (const [r, id] of [
      [a, 'os-a'],
      [b, 'os-b'],
      [c, 'os-c'],
    ] as const) {
      await reminders.setNotificationId(r.id, id);
    }

    expect(await reminders.notificationIdsForEntry(note)).toEqual(['os-b']);
    expect((await reminders.notificationIdsForCollection(home)).sort()).toEqual(['os-a', 'os-b']);
  });

  it('lists what may be scheduled: enabled, and not archived (O-025)', async () => {
    const kept = await reminders.create(birthday, DAY_BEFORE);
    const off = await reminders.create(birthday, IN_JANUARY);
    await reminders.setEnabled(off.id, false);
    await reminders.create(note, IN_JANUARY);
    await entries.setArchived(note, true);
    const shelf = (
      await collections.create({ typeId: BUILT_IN_COLLECTION_TYPES[0].id, name: 'Shelf' })
    ).id;
    const shelved = (await entries.create({ placement: assignedTo(shelf, NOTES), title: 'S' })).id;
    await reminders.create(shelved, IN_JANUARY);
    await collections.setArchived(shelf, true);

    expect(await reminders.listSchedulable()).toEqual([
      {
        reminder: expect.objectContaining({ id: kept.id }),
        schedule: { dateStart: '1990-01-10', recurrence: 'YEARLY' },
      },
    ]);
  });

  it('deletes reminders with their entry (CASCADE)', async () => {
    await reminders.create(birthday, IN_JANUARY);
    await entries.delete(birthday);
    expect(await reminders.listForEntry(birthday)).toEqual([]);
  });
});
