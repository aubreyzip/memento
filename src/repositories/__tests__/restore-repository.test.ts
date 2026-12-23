import { randomUUID } from 'node:crypto';

import { initializeSchema } from '@/database/initialize-schema';
import { MIGRATIONS } from '@/database/migrations';
import { DatabaseNewerThanAppError, runMigrations } from '@/database/migrations/run-migrations';
import { openNodeSqlDatabase, type NodeSqlDatabase } from '@/database/testing/node-sql-database';
import { BUILT_IN_CATEGORIES, BUILT_IN_COLLECTION_TYPES } from '@/domain/catalog';

import {
  BACKUP_TABLES,
  SqliteBackupRepository,
  type BackupMemberName,
  type BackupRow,
} from '../backup-repository';
import { SqliteRestoreRepository, stageRecords, type StagedRecords } from '../restore-repository';

const NOW = '2026-12-23T10:00:00.000Z';
const now = () => NOW;

const localize = (member: BackupMemberName, row: BackupRow): BackupRow =>
  member === 'attachments'
    ? {
        ...row,
        relative_path: `media/${row.id}.bin`,
        thumbnail_path: `media/${row.id}.thumb.bin`,
        encryption: 'test',
      }
    : row;

/** Fills a database of any schema version with one collection and one assigned entry. */
async function fill(db: NodeSqlDatabase) {
  const type = randomUUID();
  const category = randomUUID();
  const collection = randomUUID();
  const entry = randomUUID();
  await db.run(
    `INSERT INTO collection_types (id, name, created_at, updated_at) VALUES (?, 'Tür', ?, ?)`,
    [type, NOW, NOW],
  );
  await db.run(
    `INSERT INTO categories (id, name, template_key, created_at, updated_at)
     VALUES (?, 'Kategori', 'NOTE', ?, ?)`,
    [category, NOW, NOW],
  );
  await db.run(
    `INSERT INTO collections (id, collection_type_id, name, created_at, updated_at)
     VALUES (?, ?, 'Ev', ?, ?)`,
    [collection, type, NOW, NOW],
  );
  await db.run(
    `INSERT INTO entries (id, collection_id, category_id, title, created_at, updated_at)
     VALUES (?, ?, ?, 'Lamba', ?, ?)`,
    [entry, collection, category, NOW, NOW],
  );
  return { type, category, collection, entry };
}

/** The records an app with this schema version would have exported. */
async function exported(db: NodeSqlDatabase) {
  const records: Partial<Record<BackupMemberName, BackupRow[]>> = {};
  for (const { member, table, omitted } of BACKUP_TABLES) {
    const columns = (await db.all<{ name: string }>(`PRAGMA table_info(${table})`))
      .map(({ name }) => name)
      .filter((name) => !(omitted as readonly string[]).includes(name));
    if (columns.length === 0) continue;
    records[member] = await db.all(`SELECT ${columns.join(', ')} FROM ${table} ORDER BY rowid`);
  }
  return records;
}

describe('staging backup records (FR-102, FR-108)', () => {
  let staging: NodeSqlDatabase;
  beforeEach(() => {
    staging = openNodeSqlDatabase();
  });
  afterEach(() => staging.close());

  const stage = (
    records: Partial<Record<BackupMemberName, unknown>>,
    version = MIGRATIONS.length,
  ) =>
    stageRecords(staging, {
      schemaVersion: version,
      read: async (member) => records[member],
      localize,
      now,
    });

  it.each(MIGRATIONS.map(({ version }) => version))(
    'brings a backup made with schema version %i up to date',
    async (version) => {
      const old = openNodeSqlDatabase();
      await runMigrations(old, MIGRATIONS.slice(0, version));
      const ids = await fill(old);
      const result = await stage(await exported(old), version);
      old.close();

      expect(result.entries).toEqual([
        expect.objectContaining({ id: ids.entry, title: 'Lamba', date_recurrence: 'NONE' }),
      ]);
      expect(result.collections).toEqual([expect.objectContaining({ id: ids.collection })]);
      // Built-in rows that are not in the backup are added, as at every start.
      expect(result['collection-types']).toHaveLength(BUILT_IN_COLLECTION_TYPES.length + 1);
      expect(result.categories).toHaveLength(BUILT_IN_CATEGORIES.length + 1);
    },
  );

  it('refuses a schema newer than this app before reading any record', async () => {
    const read = jest.fn();
    const options = { schemaVersion: MIGRATIONS.length + 1, read, localize, now };
    await expect(stageRecords(staging, options)).rejects.toBeInstanceOf(DatabaseNewerThanAppError);
    expect(read).not.toHaveBeenCalled();
  });

  it('refuses rows with unknown, missing, or non-scalar columns, and rows that break a rule', async () => {
    const source = openNodeSqlDatabase();
    await initializeSchema(source, { now });
    await fill(source);
    const valid = await exported(source);
    source.close();
    const [entry] = valid.entries!;
    const { title: _title, ...untitled } = entry;

    const invalid: [Partial<Record<BackupMemberName, unknown>>, string][] = [
      [{ entries: undefined }, 'InvalidRecordsError'],
      [{ entries: [null] }, 'InvalidRecordsError'],
      [{ entries: [untitled] }, 'InvalidRecordsError'],
      [{ entries: [{ ...entry, 'title) --': 'x' }] }, 'InvalidRecordsError'],
      [{ entries: [{ ...untitled, 'title) --': 'x' }] }, 'InvalidRecordsError'],
      [{ entries: [{ ...entry, title: { nested: true } }] }, 'InvalidRecordsError'],
      // The schema's own rules: a missing parent, a half-assigned entry, a repeated ID.
      [{ collections: [] }, 'SqliteError'],
      [{ entries: [{ ...entry, category_id: null }] }, 'SqliteError'],
      [{ entries: [entry, entry] }, 'SqliteError'],
    ];
    for (const [change, error] of invalid) {
      staging.close();
      staging = openNodeSqlDatabase();
      await expect(stage({ ...valid, ...change })).rejects.toMatchObject({ name: error });
    }
  });
});

describe('replacing live data (FR-105, T-027)', () => {
  let live: NodeSqlDatabase;
  let repository: SqliteRestoreRepository;
  let records: StagedRecords;
  let ids: Awaited<ReturnType<typeof fill>>;

  beforeEach(async () => {
    live = openNodeSqlDatabase();
    await initializeSchema(live, { now });
    await fill(live);
    repository = new SqliteRestoreRepository(live, now);

    const source = openNodeSqlDatabase();
    const staging = openNodeSqlDatabase();
    await initializeSchema(source, { now });
    ids = await fill(source);
    await source.run(
      `INSERT INTO app_settings (key, value, updated_at) VALUES ('appearance', 'dark', ?)`,
      [NOW],
    );
    const snapshot = await exported(source);
    records = await stageRecords(staging, {
      schemaVersion: MIGRATIONS.length,
      read: async (member) => snapshot[member],
      localize,
      now,
    });
    source.close();
    staging.close();
  });
  afterEach(() => live.close());

  const settings = () => live.all('SELECT key, value FROM app_settings ORDER BY key');

  it('replaces every record and portable setting, and keeps what belongs to this phone', async () => {
    await live.run(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES ('language', 'tr', ?), ('device-only', 'x', ?)`,
      [NOW, NOW],
    );
    await repository.replaceAll(records);

    expect(await live.all('SELECT id FROM entries')).toEqual([{ id: ids.entry }]);
    expect(await live.all('SELECT id FROM collections')).toEqual([{ id: ids.collection }]);
    expect(await settings()).toEqual([
      { key: 'appearance', value: 'dark' },
      { key: 'device-only', value: 'x' },
    ]);
    expect(await live.all('PRAGMA foreign_key_check')).toEqual([]);
  });

  it('leaves the previous data as it was when anything fails on the way', async () => {
    const before = await new SqliteBackupRepository(live).snapshot();
    const run = live.run.bind(live);
    let statements = 0;
    const count = jest.spyOn(live, 'run').mockImplementation((sql, params) => {
      statements++;
      return run(sql, params);
    });
    await repository.replaceAll(records);
    const total = statements;
    expect(total).toBeGreaterThan(20);
    // Put the first data back, then fail at every single statement.
    await repository.replaceAll(before.records as StagedRecords);

    for (let failing = 1; failing <= total; failing++) {
      statements = 0;
      count.mockImplementation(async (sql, params) => {
        if (++statements === failing) throw new Error('disk full');
        return run(sql, params);
      });
      await expect(repository.replaceAll(records)).rejects.toThrow('disk full');
    }
    count.mockRestore();
    expect(await new SqliteBackupRepository(live).snapshot()).toEqual(before);
  });

  it('remembers pending files until they are cleared', async () => {
    expect(await repository.pendingFiles()).toEqual([]);
    await repository.setPendingFiles(['media/a.bin']);
    await repository.replaceAll(records);
    expect(await repository.pendingFiles()).toEqual(['media/a.bin']);
    // Never part of a backup.
    expect((await new SqliteBackupRepository(live).snapshot()).records.settings).toHaveLength(1);
    await repository.setPendingFiles([]);
    expect(await settings()).toEqual([{ key: 'appearance', value: 'dark' }]);
  });
});
