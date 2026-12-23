import { mediaPaths } from '@/domain/attachments';
import { BUILT_IN_CATEGORIES } from '@/domain/catalog';
import { assignedTo } from '@/domain/entry-placement';
import type { SqlValue } from '@/database/connection/sql-database';
import { BACKUP_TABLES } from '@/repositories/backup-repository';

import { decodeJson, openBackup, writeBackup } from '../backup-format';
import { memorySource, nodeBackupCrypto } from '../testing/fake-backup';
import {
  backupBytes,
  collectionBytes,
  createSamplePhone,
  fillSamplePhone,
  SAMPLE_PASS,
  type SamplePhone,
} from '../testing/sample-phone';

type Row = Record<string, SqlValue>;

const NOTES = BUILT_IN_CATEGORIES.find((c) => c.key === 'GENERAL_NOTES')!.id;

/** Every row of every table, as stored on this phone. */
async function allRows(phone: SamplePhone) {
  const rows: Record<string, Row[]> = {};
  for (const { table } of BACKUP_TABLES) {
    rows[table] = await phone.db.all<Row>(`SELECT * FROM ${table} ORDER BY rowid`);
  }
  return rows;
}

const collectionIdOf = async (phone: SamplePhone, name: string) =>
  (await phone.db.get<{ id: string }>('SELECT id FROM collections WHERE name = ?', [name]))!.id;

describe('export and import of one collection (FR-101, FR-106, O-029)', () => {
  let source: SamplePhone;
  let phone: SamplePhone;
  let entryId: string;
  let collectionId: string;

  beforeEach(async () => {
    source = await createSamplePhone();
    await fillSamplePhone(source, 'OTHER');
    entryId = (await fillSamplePhone(source, 'SENT')).id;
    collectionId = await collectionIdOf(source, 'SENT');
    phone = await createSamplePhone();
    await fillSamplePhone(phone, 'MINE');
  });
  afterEach(() => {
    source.db.close();
    phone.db.close();
  });

  const check = async (on: SamplePhone, content: Uint8Array) => {
    on.files.picked = content;
    const picked = (await on.restore.pick())!;
    return on.restore.check(picked, SAMPLE_PASS, { scope: 'collection' });
  };
  const importInto = async (on: SamplePhone, content: Uint8Array) => {
    const checked = await check(on, content);
    const id = await on.restore.importCollection(checked);
    checked.close();
    return id;
  };

  /** Every row that was there before is there now, unchanged. */
  const expectKept = async (on: SamplePhone, before: Record<string, Row[]>) => {
    const after = await allRows(on);
    for (const [table, rows] of Object.entries(before)) {
      expect(after[table]).toEqual(expect.arrayContaining(rows));
    }
    return after;
  };

  it('exports only the collection and what it needs (T-023)', async () => {
    const result = await source.backup.createCollection(collectionId, SAMPLE_PASS);
    expect(result).toMatchObject({ collections: 1, entries: 1, photos: 2, skippedPhotos: 0 });
    expect(result.fileName).toMatch(/^Memento-collection-[0-9-]+\.memento$/);

    const bytes = source.files.files.get(result.fileName)!;
    const backup = await openBackup(nodeBackupCrypto, memorySource(bytes), SAMPLE_PASS);
    expect(backup.manifest).toMatchObject({
      scope: 'collection',
      counts: {
        settings: 0,
        'collection-types': 1,
        categories: 1,
        collections: 1,
        entries: 1,
        links: 1,
        tags: 1,
        'entry-tags': 1,
        attachments: 2,
        reminders: 1,
      },
    });
    for (const { path } of backup.manifest.members) {
      const content = Buffer.from(await backup.read(path)).toString();
      expect(content).not.toContain('OTHER');
      expect(content).not.toContain('inbox');
    }
  });

  it('includes archived entries, and exports an empty collection', async () => {
    await source.catalog.entries.setArchived(entryId, true);
    const bytes = await collectionBytes(source, collectionId);
    const backup = await openBackup(nodeBackupCrypto, memorySource(bytes), SAMPLE_PASS);
    expect(backup.manifest.counts.entries).toBe(1);

    await source.catalog.photos.deleteEntry(entryId);
    const id = await importInto(phone, await collectionBytes(source, collectionId));
    expect(await phone.catalog.collections.entryCount(id)).toBe(0);
  });

  it('refuses to export a collection that no longer exists, and leaves no file', async () => {
    const id = crypto.randomUUID();
    await expect(source.backup.createCollection(id, SAMPLE_PASS)).rejects.toMatchObject({
      code: 'not-found',
    });
    expect(source.files.files.size).toBe(0);
  });

  it('adds the collection with its IDs and photos, and changes nothing else', async () => {
    const before = await allRows(phone);
    const checked = await check(phone, await collectionBytes(source, collectionId));
    expect(checked.summary).toMatchObject({
      entries: 1,
      photos: 2,
      collection: { name: 'SENT', exists: false },
    });
    expect(await allRows(phone)).toEqual(before);

    expect(await phone.restore.importCollection(checked)).toBe(collectionId);
    checked.close();
    const after = await expectKept(phone, before);
    expect(after.collections).toHaveLength(2);
    expect(after.collection_types).toHaveLength(before.collection_types.length + 1);
    expect(after.categories).toEqual(before.categories);
    expect(after.app_settings).toEqual(before.app_settings);

    const [entry] = await phone.catalog.entries.listInCollection(collectionId, { archived: false });
    expect(entry).toMatchObject({ id: entryId, title: 'SENT entry' });
    const photos = await phone.catalog.photos.list(entryId);
    expect(photos).toHaveLength(2);
    expect(await phone.catalog.photos.load(photos[0], 'original')).toMatch(/^data:image\/jpeg/);
    expect(phone.media.store.files.size).toBe(8);
    expect(after.reminders[1]).toMatchObject({ entry_id: entryId, notification_id: null });
    // It comes after the collections that are here.
    expect((await phone.catalog.collections.list({ archived: false })).at(-1)?.id).toBe(
      collectionId,
    );
    expect(await phone.live.pendingFiles()).toEqual([]);
  });

  it('adds a separate copy when the collection is already here', async () => {
    const bytes = await collectionBytes(source, collectionId);
    await source.catalog.entries.update(entryId, { title: 'Changed since' });
    const before = await allRows(source);
    const checked = await check(source, bytes);
    expect(checked.summary.collection).toEqual({ name: 'SENT', exists: true });

    const copyId = await source.restore.importCollection(checked);
    checked.close();
    expect(copyId).not.toBe(collectionId);
    const after = await expectKept(source, before);
    const added = (table: string) =>
      after[table].filter((row) => !before[table].some((old) => old.id === row.id));
    expect(added('entries')).toEqual([
      expect.objectContaining({ title: 'SENT entry', collection_id: copyId }),
    ]);
    const [{ id: copiedEntry }] = added('entries');
    for (const [table, count] of [
      ['entry_links', 1],
      ['entry_attachments', 2],
      ['reminders', 1],
    ] as const) {
      expect(added(table)).toHaveLength(count);
      for (const row of added(table)) expect(row.entry_id).toBe(copiedEntry);
    }
    // Types, categories, and tags are shared, not copied.
    for (const table of ['collection_types', 'categories', 'tags']) {
      expect(after[table]).toEqual(before[table]);
    }

    // The copy stands alone: deleting it leaves the first collection with its photos.
    await source.catalog.photos.deleteCollection(copyId);
    expect((await source.backup.createCollection(collectionId, SAMPLE_PASS)).photos).toBe(2);
  });

  it('never takes over an entry that was moved to another collection', async () => {
    const bytes = await collectionBytes(source, collectionId);
    const other = await collectionIdOf(source, 'OTHER');
    await source.catalog.entries.update(entryId, { placement: assignedTo(other, NOTES) });
    await source.catalog.collections.delete(collectionId);
    const before = await allRows(source);

    expect(await importInto(source, bytes)).toBe(collectionId);
    const after = await expectKept(source, before);
    expect(after.entries.find((row) => row.id === entryId)?.collection_id).toBe(other);
    expect(after.entries.filter((row) => row.collection_id === collectionId)).toHaveLength(1);
    expect(await source.db.all('PRAGMA foreign_key_check')).toEqual([]);
  });

  it('keeps types and categories that are here as they are, and does not match by name', async () => {
    const category = await source.catalog.categories.create({
      name: 'Shared',
      templateKey: 'NOTE',
    });
    await source.catalog.entries.create({
      placement: assignedTo(collectionId, category.id),
      title: 'SENT second',
    });
    await phone.catalog.categories.create({ name: 'Shared', templateKey: 'NOTE' });
    const bytes = await collectionBytes(source, collectionId);
    await importInto(phone, bytes);
    const named = () =>
      phone.db.all<Row>('SELECT id, name FROM categories WHERE is_system = 0 ORDER BY rowid');
    expect((await named()).map(({ name }) => name)).toEqual(['Shared', 'Shared']);

    await phone.catalog.categories.update(category.id, { name: 'Renamed here' });
    await importInto(phone, bytes);
    expect((await named()).map(({ name }) => name)).toEqual(['Shared', 'Renamed here']);
  });

  it('uses a tag that is here when its folded name is the same', async () => {
    await source.catalog.entries.update(entryId, { tags: ['ISIK', 'Yeni'] });
    await importInto(phone, await collectionBytes(source, collectionId));
    const tags = await phone.catalog.entries.tags(entryId);
    // "Işık" is on this phone already and keeps its spelling.
    expect(tags.map(({ name }) => name).sort()).toEqual(['Işık', 'Yeni']);
    expect(await phone.db.all('SELECT id FROM tags')).toHaveLength(2);
  });

  it('refuses a full backup here, and a collection where a full backup is expected', async () => {
    const before = await allRows(phone);
    await expect(check(phone, await backupBytes(source))).rejects.toMatchObject({
      problem: 'is-full-backup',
    });
    phone.files.picked = await collectionBytes(source, collectionId);
    const picked = (await phone.restore.pick())!;
    await expect(phone.restore.check(picked, SAMPLE_PASS)).rejects.toMatchObject({
      problem: 'is-collection',
    });
    expect(await allRows(phone)).toEqual(before);
    expect(phone.files.openHandles).toBe(0);
  });

  it('refuses a collection file that holds entries from elsewhere', async () => {
    const original = await openBackup(
      nodeBackupCrypto,
      memorySource(await collectionBytes(source, collectionId)),
      SAMPLE_PASS,
    );
    const parts: Uint8Array[] = [];
    const sink = { write: async (part: Uint8Array) => void parts.push(part) };
    const kdf = { algorithm: 'argon2id', memoryKiB: 32, passes: 1, parallelism: 4 } as const;
    const writer = await writeBackup(nodeBackupCrypto, sink, SAMPLE_PASS, kdf);
    for (const { path } of original.manifest.members) {
      let content = await original.read(path);
      if (path === 'records/entries.json') {
        const rows = (decodeJson(content) as Row[]).map((row) => ({
          ...row,
          collection_id: null,
          category_id: null,
        }));
        content = new TextEncoder().encode(JSON.stringify(rows));
      }
      await writer.add(path, content);
    }
    await writer.finish(original.manifest);
    await expect(check(phone, new Uint8Array(Buffer.concat(parts)))).rejects.toMatchObject({
      problem: 'damaged',
    });
  });

  it('changes nothing when storage is full, or when any statement fails', async () => {
    const before = await allRows(phone);
    const files = new Map(phone.media.store.files);
    const checked = await check(phone, await collectionBytes(source, collectionId));
    phone.media.store.failWrites = true;
    await expect(phone.restore.importCollection(checked)).rejects.toThrow('disk full');
    phone.media.store.failWrites = false;

    const run = phone.db.run.bind(phone.db);
    const failAt = (failing: number) => {
      let inserts = 0;
      return jest.spyOn(phone.db, 'run').mockImplementation(async (sql, params) => {
        if (!sql.includes('app_settings') && ++inserts === failing) throw new Error('disk error');
        return run(sql, params);
      });
    };
    // Type, collection, entry, link, two photos, reminder, and tag assignment.
    for (let failing = 1; failing <= 8; failing++) {
      const spy = failAt(failing);
      await expect(phone.restore.importCollection(checked)).rejects.toThrow('disk error');
      spy.mockRestore();
      expect(await allRows(phone)).toEqual(before);
      expect(phone.media.store.files).toEqual(files);
    }
    await phone.restore.importCollection(checked);
    checked.close();
    const used = (await allRows(phone)).entry_attachments.flatMap(({ id }) =>
      Object.values(mediaPaths(String(id))),
    );
    expect([...phone.media.store.files.keys()].sort()).toEqual(used.sort());
  });
});
