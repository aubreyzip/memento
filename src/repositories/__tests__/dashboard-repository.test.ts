import { randomUUID } from 'node:crypto';

import { initializeSchema } from '@/database/initialize-schema';
import { openNodeSqlDatabase, type NodeSqlDatabase } from '@/database/testing/node-sql-database';
import { BUILT_IN_CATEGORIES, BUILT_IN_COLLECTION_TYPES } from '@/domain/catalog';
import { selectUpcoming } from '@/domain/dashboard';
import { assignedTo, INBOX } from '@/domain/entry-placement';

import { SqliteCollectionRepository } from '../collection-repository';
import { SqliteDashboardRepository } from '../dashboard-repository';
import { SqliteEntryRepository, type EntryInput } from '../entry-repository';
import type { RepositoryDeps } from '../repository-deps';

const category = (key: string) => BUILT_IN_CATEGORIES.find((c) => c.key === key)!.id;
const TASKS = category('TASKS_REPAIRS');
const NOTES = category('GENERAL_NOTES');
const EVENTS = category('IMPORTANT_DATES');
const WISHLIST = category('WISHLIST');

const TODAY = '2026-12-10';

describe('dashboard repository (FR-070, O-025, O-067)', () => {
  let db: NodeSqlDatabase;
  let clock: number;
  let entries: SqliteEntryRepository;
  let collections: SqliteCollectionRepository;
  let dashboard: SqliteDashboardRepository;
  let home: string;
  let shelved: string;

  // Each call returns a later time, so "newest" and "most recently updated" are deterministic.
  const now = () => new Date(Date.UTC(2026, 11, 10, 9, 0, clock++)).toISOString();

  const add = async (input: EntryInput) => (await entries.create(input)).id;
  const titles = (list: { entries: { title: string }[] }) => list.entries.map((e) => e.title);

  beforeEach(async () => {
    clock = 0;
    db = openNodeSqlDatabase();
    await initializeSchema(db, { now });
    const deps: RepositoryDeps = { now, newId: randomUUID };
    entries = new SqliteEntryRepository(db, deps);
    collections = new SqliteCollectionRepository(db, deps);
    dashboard = new SqliteDashboardRepository(db);
    const type = BUILT_IN_COLLECTION_TYPES[1].id;
    home = (await collections.create({ typeId: type, name: 'Home' })).id;
    shelved = (await collections.create({ typeId: type, name: 'Shelved' })).id;
  });
  afterEach(() => db.close());

  it('lists pinned entries, most recently updated first, and nothing archived', async () => {
    const older = await add({ placement: assignedTo(home, NOTES), title: 'Older pin' });
    const inbox = await add({ placement: INBOX, title: 'Inbox pin' });
    const archived = await add({ placement: assignedTo(home, NOTES), title: 'Archived pin' });
    const hidden = await add({ placement: assignedTo(shelved, NOTES), title: 'Shelved pin' });
    await add({ placement: assignedTo(home, NOTES), title: 'Not pinned' });
    for (const id of [older, inbox, archived, hidden]) await entries.setPinned(id, true);
    await entries.setArchived(archived, true);
    await collections.setArchived(shelved, true);

    expect(titles(await dashboard.pinned(5))).toEqual(['Inbox pin', 'Older pin']);
  });

  it('lists recent assigned entries newest first, without Quick notes', async () => {
    await add({ placement: assignedTo(home, NOTES), title: 'First' });
    await add({ placement: INBOX, title: 'Quick note' });
    await add({ placement: assignedTo(home, TASKS), title: 'Second' });
    await add({ placement: assignedTo(shelved, NOTES), title: 'Shelved' });
    await collections.setArchived(shelved, true);

    expect(titles(await dashboard.recent(5))).toEqual(['Second', 'First']);
  });

  it('returns at most the limit and says when there are more', async () => {
    for (let i = 1; i <= 6; i++) await add({ placement: assignedTo(home, NOTES), title: `N${i}` });

    const five = await dashboard.recent(5);
    expect(five.entries).toHaveLength(5);
    expect(five.hasMore).toBe(true);
    expect((await dashboard.recent(6)).hasMore).toBe(false);
  });

  it('lists pending entries: overdue, then priority, then soonest date', async () => {
    await add({ placement: assignedTo(home, TASKS), title: 'Low', priority: 'LOW' });
    await add({ placement: assignedTo(home, TASKS), title: 'High', priority: 'HIGH' });
    await add({
      placement: assignedTo(home, TASKS),
      title: 'Overdue',
      priority: 'LOW',
      dateStart: '2026-12-01',
    });
    await add({
      placement: assignedTo(home, TASKS),
      title: 'High, sooner',
      priority: 'HIGH',
      dateStart: '2026-12-12',
    });
    await add({ placement: assignedTo(home, WISHLIST), title: 'Saved wish' });
    await add({ placement: assignedTo(home, EVENTS), title: 'Event idea' });
    await add({ placement: assignedTo(home, TASKS), title: 'Done', status: 'COMPLETED' });
    await add({ placement: assignedTo(home, EVENTS), title: 'Cancelled', status: 'CANCELLED' });
    await add({ placement: assignedTo(home, WISHLIST), title: 'Bought', status: 'PURCHASED' });
    await add({ placement: assignedTo(home, NOTES), title: 'A note' });
    await add({ placement: INBOX, title: 'Quick note' });

    expect(titles(await dashboard.pending(20, TODAY))).toEqual([
      'Overdue',
      'High, sooner',
      'High',
      'Low',
      'Event idea',
      'Saved wish',
    ]);
  });

  it('returns upcoming candidates that the domain narrows to the window', async () => {
    await add({ placement: assignedTo(home, EVENTS), title: 'Today', dateStart: TODAY });
    await add({ placement: assignedTo(home, EVENTS), title: 'Day 14', dateStart: '2026-12-24' });
    await add({ placement: assignedTo(home, EVENTS), title: 'Day 30', dateStart: '2027-01-09' });
    await add({ placement: assignedTo(home, EVENTS), title: 'Past', dateStart: '2026-11-01' });
    await add({
      placement: assignedTo(home, EVENTS),
      title: 'Birthday',
      dateStart: '1990-12-20',
      recurrence: 'YEARLY',
    });
    await add({
      placement: assignedTo(home, EVENTS),
      title: 'Trip',
      dateStart: '2026-12-08',
      dateEnd: '2026-12-11',
    });
    await add({
      placement: assignedTo(home, TASKS),
      title: 'Done today',
      dateStart: TODAY,
      status: 'COMPLETED',
    });
    await add({ placement: assignedTo(home, NOTES), title: 'Undated' });
    const archived = await add({
      placement: assignedTo(home, EVENTS),
      title: 'Archived',
      dateStart: TODAY,
    });
    await entries.setArchived(archived, true);

    const candidates = await dashboard.upcomingCandidates(TODAY);
    expect(candidates.map((e) => e.title).sort()).toEqual(
      ['Birthday', 'Day 14', 'Today', 'Trip'].sort(),
    );
    expect(selectUpcoming(candidates, TODAY).map((item) => [item.entry.title, item.day])).toEqual([
      ['Today', TODAY],
      ['Trip', TODAY],
      ['Birthday', '2026-12-20'],
      ['Day 14', '2026-12-24'],
    ]);
  });

  it('counts each collection’s active entries in one query', async () => {
    await add({ placement: assignedTo(home, NOTES), title: 'One' });
    await add({ placement: assignedTo(home, NOTES), title: 'Two' });
    const gone = await add({ placement: assignedTo(home, NOTES), title: 'Archived' });
    await entries.setArchived(gone, true);
    await add({ placement: INBOX, title: 'Quick note' });

    const counts = await dashboard.activeCountsByCollection();
    expect(counts.get(home)).toBe(2);
    expect(counts.get(shelved)).toBeUndefined();
  });
});
