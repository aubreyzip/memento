import { randomUUID } from 'node:crypto';

import { initializeSchema } from '@/database/initialize-schema';
import { openNodeSqlDatabase, type NodeSqlDatabase } from '@/database/testing/node-sql-database';
import { BUILT_IN_CATEGORIES, BUILT_IN_COLLECTION_TYPES } from '@/domain/catalog';
import { assignedTo, INBOX } from '@/domain/entry-placement';
import { EMPTY_SEARCH, entrySearchText, SEARCH, type SearchQuery } from '@/domain/search';

import { SqliteCollectionRepository } from '../collection-repository';
import { SqliteEntryRepository, type EntryInput } from '../entry-repository';
import type { RepositoryDeps } from '../repository-deps';
import { SqliteSearchRepository } from '../search-repository';

const category = (key: string) => BUILT_IN_CATEGORIES.find((c) => c.key === key)!.id;
const TASKS = category('TASKS_REPAIRS');
const NOTES = category('GENERAL_NOTES');
const EVENTS = category('IMPORTANT_DATES');

describe('search (FR-072 to FR-074, O-025, O-026, T-016, T-017)', () => {
  let db: NodeSqlDatabase;
  let clock: number;
  let entries: SqliteEntryRepository;
  let collections: SqliteCollectionRepository;
  let search: SqliteSearchRepository;
  let home: string;
  let family: string;

  // Each call returns a later time, so "most recently updated" is deterministic.
  const now = () => new Date(Date.UTC(2026, 11, 5, 10, 0, clock++)).toISOString();

  const add = async (input: EntryInput) => (await entries.create(input)).id;
  const find = async (change: Partial<SearchQuery>) =>
    (await search.search({ ...EMPTY_SEARCH, ...change })).entries.map((entry) => entry.title);

  beforeEach(async () => {
    clock = 0;
    db = openNodeSqlDatabase();
    await initializeSchema(db, { now });
    const deps: RepositoryDeps = { now, newId: randomUUID };
    entries = new SqliteEntryRepository(db, deps);
    collections = new SqliteCollectionRepository(db, deps);
    search = new SqliteSearchRepository(db);
    const type = BUILT_IN_COLLECTION_TYPES[1].id;
    home = (await collections.create({ typeId: type, name: 'Home' })).id;
    family = (await collections.create({ typeId: type, name: 'Family' })).id;
  });
  afterEach(() => db.close());

  it('returns nothing for an idle query', async () => {
    await add({ placement: INBOX, title: 'Anything' });
    expect(await search.search(EMPTY_SEARCH)).toEqual({ entries: [], hasMore: false });
    expect(await search.search({ ...EMPTY_SEARCH, text: '   ' })).toEqual({
      entries: [],
      hasMore: false,
    });
  });

  it('finds assigned and Inbox entries with their placement (FR-072, T-016)', async () => {
    await add({ placement: assignedTo(home, NOTES), title: 'Boiler code' });
    await add({ placement: INBOX, title: 'Boiler service number' });
    await add({ placement: assignedTo(family, NOTES), title: 'Unrelated' });

    const { entries: found } = await search.search({ ...EMPTY_SEARCH, text: 'boiler' });
    expect(found.map((e) => [e.title, e.placement])).toEqual([
      ['Boiler service number', { kind: 'inbox' }],
      ['Boiler code', { kind: 'assigned', collectionId: home, categoryId: NOTES }],
    ]);
  });

  it('folds Turkish and English text both ways (O-026, TEST_PLAN §5)', async () => {
    await add({ placement: INBOX, title: 'Şule doğum günü' });
    await add({ placement: INBOX, title: 'İstanbul trip' });
    await add({ placement: INBOX, title: 'ılık süt' });
    await add({ placement: INBOX, title: 'Çiğdem öğretmen' });

    expect(await find({ text: 'sule' })).toEqual(['Şule doğum günü']);
    expect(await find({ text: 'ŞULE DOĞUM' })).toEqual(['Şule doğum günü']);
    expect(await find({ text: 'istanbul' })).toEqual(['İstanbul trip']);
    expect(await find({ text: 'ISTANBUL' })).toEqual(['İstanbul trip']);
    expect(await find({ text: 'ILIK' })).toEqual(['ılık süt']);
    expect(await find({ text: 'Ilık SÜT' })).toEqual(['ılık süt']);
    expect(await find({ text: 'cigdem ogretmen' })).toEqual(['Çiğdem öğretmen']);
  });

  it('matches title, description, location, and tags (FR-073)', async () => {
    await add({ placement: INBOX, title: 'Title hit' });
    await add({ placement: INBOX, title: 'Description hit', description: 'the HIT is here' });
    await add({ placement: assignedTo(home, EVENTS), title: 'Location', locationText: 'Hit Café' });
    await add({ placement: INBOX, title: 'Tagged', tags: ['Hitlist'] });
    await add({ placement: INBOX, title: 'Miss' });

    expect((await find({ text: 'hit' })).sort()).toEqual(
      ['Description hit', 'Location', 'Tagged', 'Title hit'].sort(),
    );
    expect(await find({ text: 'cafe' })).toEqual(['Location']);
  });

  it('requires every word, each in any field or tag', async () => {
    await add({ placement: INBOX, title: 'Gift for Şule', tags: ['birthday'] });
    await add({ placement: INBOX, title: 'Gift for Ali' });

    expect(await find({ text: 'sule gift' })).toEqual(['Gift for Şule']);
    expect(await find({ text: 'gift birthday' })).toEqual(['Gift for Şule']);
    expect(await find({ text: 'gift ayse' })).toEqual([]);
  });

  it('treats SQL pattern and quote characters as plain text', async () => {
    await add({ placement: INBOX, title: '50% off' });
    await add({ placement: INBOX, title: '500 off' });
    await add({ placement: INBOX, title: 'snake_case' });
    await add({ placement: INBOX, title: 'snakeXcase' });
    await add({ placement: INBOX, title: 'Ali\'s "quote"' });

    expect(await find({ text: '50%' })).toEqual(['50% off']);
    expect(await find({ text: 'e_c' })).toEqual(['snake_case']);
    expect(await find({ text: '\'s "quote' })).toEqual(['Ali\'s "quote"']);
    expect(await find({ text: "'; DROP TABLE entries; --" })).toEqual([]);
    expect(await find({ text: '%' })).toEqual(['50% off']);
  });

  it('ranks title starts, then word starts, then other matches', async () => {
    await add({ placement: INBOX, title: 'Notes', description: 'tea' });
    await add({ placement: INBOX, title: 'Green tea' });
    await add({ placement: INBOX, title: 'Steam' });
    await add({ placement: INBOX, title: 'Tea shops' });

    expect(await find({ text: 'tea' })).toEqual(['Tea shops', 'Green tea', 'Steam', 'Notes']);
  });

  describe('archive rules (O-025)', () => {
    let archivedEntry: string;

    beforeEach(async () => {
      await add({ placement: assignedTo(home, NOTES), title: 'Lamp active' });
      archivedEntry = await add({ placement: assignedTo(home, NOTES), title: 'Lamp archived' });
      await entries.setArchived(archivedEntry, true);
      await add({ placement: assignedTo(family, NOTES), title: 'Lamp in archived collection' });
      await collections.setArchived(family, true);
      const inbox = await add({ placement: INBOX, title: 'Lamp archived in Inbox' });
      await entries.setArchived(inbox, true);
    });

    it('hides archived entries and entries of archived collections by default', async () => {
      expect(await find({ text: 'lamp' })).toEqual(['Lamp active']);
    });

    it('shows them with "include archived"', async () => {
      expect((await find({ text: 'lamp', includeArchived: true })).sort()).toEqual([
        'Lamp active',
        'Lamp archived',
        'Lamp archived in Inbox',
        'Lamp in archived collection',
      ]);
    });

    it('returns entries with their archived state', async () => {
      const { entries: found } = await search.search({
        ...EMPTY_SEARCH,
        text: 'lamp archived',
        includeArchived: true,
      });
      expect(found.find((e) => e.id === archivedEntry)?.archivedAt).not.toBeNull();
    });
  });

  describe('filters (FR-074, T-017)', () => {
    let urgent: string;

    beforeEach(async () => {
      await add({ placement: assignedTo(home, TASKS), title: 'Fix tap', priority: 'HIGH' });
      urgent = await add({
        placement: assignedTo(home, TASKS),
        title: 'Fix door',
        priority: 'LOW',
        tags: ['Urgent', 'Weekend'],
      });
      await entries.update(urgent, { status: 'IN_PROGRESS' });
      await add({ placement: assignedTo(family, TASKS), title: 'Fix bike', tags: ['urgent'] });
      await add({ placement: assignedTo(home, NOTES), title: 'Fix notes' });
      await add({ placement: INBOX, title: 'Fix later', tags: ['weekend'] });
    });

    const tagId = async (name: string) =>
      (await search.tagsInUse()).find((tag) => tag.normalizedName === name)!.id;

    it('filters by scope: one collection or the Inbox', async () => {
      expect((await find({ scope: { kind: 'collection', collectionId: home } })).sort()).toEqual([
        'Fix door',
        'Fix notes',
        'Fix tap',
      ]);
      expect(await find({ scope: { kind: 'inbox' } })).toEqual(['Fix later']);
    });

    it('filters by category, statuses (any), and priorities (any)', async () => {
      expect((await find({ categoryId: NOTES })).sort()).toEqual(['Fix notes']);
      expect((await find({ statuses: ['IN_PROGRESS'] })).sort()).toEqual(['Fix door']);
      expect((await find({ statuses: ['TODO', 'IN_PROGRESS'] })).sort()).toEqual([
        'Fix bike',
        'Fix door',
        'Fix tap',
      ]);
      expect((await find({ priorities: ['HIGH', 'LOW'] })).sort()).toEqual(['Fix door', 'Fix tap']);
    });

    it('requires every selected tag', async () => {
      const urgentTag = await tagId('urgent');
      const weekendTag = await tagId('weekend');
      expect((await find({ tagIds: [urgentTag] })).sort()).toEqual(['Fix bike', 'Fix door']);
      expect(await find({ tagIds: [urgentTag, weekendTag] })).toEqual(['Fix door']);
    });

    it('combines words and filters with AND', async () => {
      expect(
        await find({
          text: 'fix',
          scope: { kind: 'collection', collectionId: home },
          categoryId: TASKS,
          statuses: ['TODO', 'IN_PROGRESS'],
          priorities: ['LOW'],
          tagIds: [await tagId('weekend')],
        }),
      ).toEqual(['Fix door']);
      expect(
        await find({ text: 'bike', scope: { kind: 'collection', collectionId: home } }),
      ).toEqual([]);
    });

    it('ignores category, status, and priority filters for the Inbox', async () => {
      expect(
        await find({ scope: { kind: 'inbox' }, categoryId: TASKS, statuses: ['TODO'] }),
      ).toEqual(['Fix later']);
    });

    it('lists tags in use alphabetically, once per folded name', async () => {
      expect((await search.tagsInUse()).map((tag) => tag.name)).toEqual(['Urgent', 'Weekend']);
    });
  });

  it('caps results and reports that more matched, keeping the best matches', async () => {
    const extra = 5;
    await db.transaction(async () => {
      for (let i = 0; i < SEARCH.resultLimit + extra; i++) {
        await insertRaw(
          db,
          `Note about pens ${i}`,
          `2026-12-01T00:00:00.${String(i % 1000).padStart(3, '0')}Z`,
        );
      }
      // The oldest entry, but the only title starting with the word: it must survive the cap.
      await insertRaw(db, 'Pens to buy', '2020-01-01T00:00:00.000Z');
    });

    const result = await search.search({ ...EMPTY_SEARCH, text: 'pens' });
    expect(result.entries).toHaveLength(SEARCH.resultLimit);
    expect(result.hasMore).toBe(true);
    expect(result.entries[0].title).toBe('Pens to buy');
  });

  it('searches 10,000 entries quickly enough to type against (TEST_PLAN §8)', async () => {
    await db.transaction(async () => {
      for (let i = 0; i < 10_000; i++) {
        await insertRaw(db, `Entry ${i} ${i % 10 === 0 ? 'Şemsiye' : 'kalem'}`, now());
      }
    });

    const started = performance.now();
    const result = await search.search({ ...EMPTY_SEARCH, text: 'semsiye' });
    const filtered = await search.search({ ...EMPTY_SEARCH, text: 'kalem', priorities: ['HIGH'] });
    const elapsed = performance.now() - started;

    expect(result.entries).toHaveLength(SEARCH.resultLimit);
    expect(result.hasMore).toBe(true);
    expect(filtered.entries).toEqual([]);
    // A generous bound for slow CI machines; the reference-device check is in slice 6.
    expect(elapsed).toBeLessThan(2_000);
  });
});

/** Inserts an Inbox entry straight into the table, for volume tests. */
async function insertRaw(db: NodeSqlDatabase, title: string, updatedAt: string) {
  await db.run(
    `INSERT INTO entries (id, title, search_text, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`,
    [randomUUID(), title, entrySearchText([title]), updatedAt, updatedAt],
  );
}
