import type { SqlDatabase, SqlValue } from '@/database/connection/sql-database';
import { initializeSchema } from '@/database/initialize-schema';
import { MIGRATIONS } from '@/database/migrations';
import type { Migration } from '@/database/migrations/migration';
import { DatabaseNewerThanAppError, runMigrations } from '@/database/migrations/run-migrations';
import { BACKUP_SETTING_KEYS } from '@/domain/backup';

import { BACKUP_TABLES, type BackupMemberName, type BackupRow } from './backup-repository';
import { nextSortOrder } from './repository-deps';

/** Rows that cannot have come from a complete Memento backup. Holds no content. */
export class InvalidRecordsError extends Error {
  constructor() {
    super('The records of the backup are not valid');
    this.name = 'InvalidRecordsError';
  }
}

/** Complete rows in the current schema, ready to replace the live ones. */
export type StagedRecords = Record<BackupMemberName, BackupRow[]>;

const isPortableSetting = ({ key }: BackupRow) =>
  (BACKUP_SETTING_KEYS as readonly unknown[]).includes(key);

/** `value` as rows with exactly `columns`; anything else is refused. */
function checkedRows(value: unknown, columns: readonly string[]): BackupRow[] {
  if (!Array.isArray(value)) throw new InvalidRecordsError();
  for (const row of value as unknown[]) {
    if (typeof row !== 'object' || row === null || Array.isArray(row)) {
      throw new InvalidRecordsError();
    }
    const fields = row as Record<string, unknown>;
    if (
      Object.keys(fields).length !== columns.length ||
      !columns.every(
        (column) =>
          Object.hasOwn(fields, column) &&
          (fields[column] === null || ['string', 'number'].includes(typeof fields[column])),
      )
    ) {
      throw new InvalidRecordsError();
    }
  }
  return value as BackupRow[];
}

/** `columns` come from the schema or the fixed list, never from the backup file. */
async function insertRows(
  db: SqlDatabase,
  table: string,
  columns: readonly string[],
  rows: readonly BackupRow[],
): Promise<void> {
  const sql = `INSERT INTO ${table} (${columns.join(', ')})
    VALUES (${columns.map(() => '?').join(', ')})`;
  for (const row of rows) {
    await db.run(
      sql,
      columns.map((column) => row[column] ?? null),
    );
  }
}

/**
 * Loads backup records into `staging`, an empty database, in the schema they were exported from;
 * then migrates it like any older database and reads the rows back. The constraints of the
 * schema are the validation: a missing parent, a half-assigned entry, or a repeated ID is
 * refused here, long before live data is touched.
 *
 * Rejects with `DatabaseNewerThanAppError` for a schema this app does not know.
 */
export async function stageRecords(
  staging: SqlDatabase,
  options: {
    schemaVersion: number;
    /** The parsed content of `records/<member>.json`. */
    read: (member: BackupMemberName) => Promise<unknown>;
    /** The row as this phone stores it: fills the columns a backup leaves out. */
    localize: (member: BackupMemberName, row: BackupRow) => BackupRow;
    now: () => string;
    migrations?: readonly Migration[];
  },
): Promise<StagedRecords> {
  const { schemaVersion, read, localize, now, migrations = MIGRATIONS } = options;
  if (schemaVersion > migrations.length) {
    throw new DatabaseNewerThanAppError(schemaVersion, migrations.length);
  }
  if (schemaVersion < 1) throw new InvalidRecordsError();

  await staging.exec('PRAGMA foreign_keys = ON');
  await runMigrations(staging, migrations.slice(0, schemaVersion));
  await staging.transaction(async () => {
    for (const { member, table, omitted } of BACKUP_TABLES) {
      const info = await staging.all<{ name: string }>(`PRAGMA table_info(${table})`);
      // A table that came later than this backup.
      if (info.length === 0) continue;
      const all = info.map(({ name }) => name);
      const stored = all.filter((name) => !(omitted as readonly string[]).includes(name));
      const rows = checkedRows(await read(member), stored);
      await insertRows(
        staging,
        table,
        all,
        (member === 'settings' ? rows.filter(isPortableSetting) : rows).map((row) =>
          localize(member, row),
        ),
      );
    }
  });
  await initializeSchema(staging, { now, migrations });

  const records = {} as StagedRecords;
  for (const { member, table, columns, omitted } of BACKUP_TABLES) {
    records[member] = await staging.all<BackupRow>(
      `SELECT ${[...columns, ...omitted].join(', ')} FROM ${table} ORDER BY rowid`,
    );
  }
  return records;
}

/** The live database during a restore. */
export interface RestoreRepository {
  /**
   * Replaces all user data and the portable settings with `records` in one transaction, so an
   * interruption or error at any point leaves the previous data as it was (FR-105, T-027).
   */
  replaceAll(records: StagedRecords): Promise<void>;
  hasCollection(id: string): Promise<boolean>;
  /**
   * Adds the one collection in `records` without changing any existing row (FR-106, O-029), in
   * one transaction. Resolves to its ID here.
   */
  importCollection(records: StagedRecords, newId: () => string): Promise<string>;
  /** Every photo file that a row refers to. */
  mediaFiles(): Promise<string[]>;
  /** Photo files a restore may leave without a row; see `RestoreService`. */
  pendingFiles(): Promise<string[]>;
  setPendingFiles(paths: readonly string[]): Promise<void>;
}

/** Not a user setting and never in a backup; it survives the replacement on purpose. */
const PENDING_FILES_KEY = 'restore.pendingFiles';

export class SqliteRestoreRepository implements RestoreRepository {
  constructor(
    private readonly db: SqlDatabase,
    private readonly now: () => string,
  ) {}

  replaceAll(records: StagedRecords): Promise<void> {
    return this.db.transaction(async () => {
      for (const { member, table } of [...BACKUP_TABLES].reverse()) {
        if (member === 'settings') {
          for (const key of BACKUP_SETTING_KEYS) {
            await this.db.run('DELETE FROM app_settings WHERE key = ?', [key]);
          }
        } else {
          await this.db.run(`DELETE FROM ${table}`);
        }
      }
      for (const { member, table, columns, omitted } of BACKUP_TABLES) {
        await insertRows(this.db, table, [...columns, ...omitted], records[member]);
      }
    });
  }

  hasCollection(id: string): Promise<boolean> {
    return this.has('collections', id);
  }

  private async has(table: string, id: SqlValue): Promise<boolean> {
    return (await this.db.get(`SELECT 1 AS found FROM ${table} WHERE id = ?`, [id])) !== undefined;
  }

  /**
   * O-029: types and categories are matched by ID and never overwritten; tags are matched by
   * their folded name. When the collection already exists, the import is a copy: it and all its
   * rows get new IDs. Otherwise only rows whose ID is taken get one, such as an entry that was
   * moved to another collection after the export.
   */
  importCollection(records: StagedRecords, newId: () => string): Promise<string> {
    return this.db.transaction(async () => {
      const [collection] = records.collections;
      if (!collection || records.collections.length > 1) throw new InvalidRecordsError();
      const copy = await this.has('collections', collection.id);
      const freeId = async (table: string, id: SqlValue) =>
        copy || (await this.has(table, id)) ? newId() : id;
      const insert = (member: BackupMemberName, row: BackupRow) => {
        const { table, columns, omitted } = BACKUP_TABLES.find((t) => t.member === member)!;
        return insertRows(this.db, table, [...columns, ...omitted], [row]);
      };

      const usedCategories = new Set(records.entries.map((entry) => entry.category_id));
      const catalog = [
        {
          member: 'collection-types',
          table: 'collection_types',
          used: (id: SqlValue) => id === collection.collection_type_id,
        },
        {
          member: 'categories',
          table: 'categories',
          used: (id: SqlValue) => usedCategories.has(id),
        },
      ] as const;
      for (const { member, table, used } of catalog) {
        for (const row of records[member]) {
          if (!used(row.id) || (await this.has(table, row.id))) continue;
          await insert(member, { ...row, sort_order: await nextSortOrder(this.db, table) });
        }
      }

      const collectionId = String(await freeId('collections', collection.id));
      const sortOrder = await nextSortOrder(this.db, 'collections');
      await insert('collections', { ...collection, id: collectionId, sort_order: sortOrder });

      const entryIds = new Map<SqlValue, SqlValue>();
      for (const entry of records.entries) {
        const id = await freeId('entries', entry.id);
        entryIds.set(entry.id, id);
        await insert('entries', { ...entry, id, collection_id: collectionId });
      }
      for (const [member, table] of [
        ['links', 'entry_links'],
        ['attachments', 'entry_attachments'],
        ['reminders', 'reminders'],
      ] as const) {
        for (const row of records[member]) {
          // An attachment's ID is new already, and its files are named after it.
          const id = member === 'attachments' ? row.id : await freeId(table, row.id);
          await insert(member, { ...row, id, entry_id: entryIds.get(row.entry_id)! });
        }
      }

      const tagIds = new Map<SqlValue, SqlValue>();
      for (const tag of records.tags) {
        const existing = await this.db.get<{ id: string }>(
          'SELECT id FROM tags WHERE normalized_name = ?',
          [tag.normalized_name],
        );
        const id = existing?.id ?? ((await this.has('tags', tag.id)) ? newId() : tag.id);
        tagIds.set(tag.id, id);
        if (!existing) await insert('tags', { ...tag, id });
      }
      for (const row of records['entry-tags']) {
        await insert('entry-tags', {
          ...row,
          entry_id: entryIds.get(row.entry_id)!,
          tag_id: tagIds.get(row.tag_id)!,
        });
      }
      return collectionId;
    });
  }

  async mediaFiles(): Promise<string[]> {
    const rows = await this.db.all<{ relative_path: string; thumbnail_path: string }>(
      'SELECT relative_path, thumbnail_path FROM entry_attachments',
    );
    return rows.flatMap((row) => [row.relative_path, row.thumbnail_path]);
  }

  async pendingFiles(): Promise<string[]> {
    const row = await this.db.get<{ value: string }>(
      'SELECT value FROM app_settings WHERE key = ?',
      [PENDING_FILES_KEY],
    );
    return row ? (JSON.parse(row.value) as string[]) : [];
  }

  async setPendingFiles(paths: readonly string[]): Promise<void> {
    if (paths.length === 0) {
      await this.db.run('DELETE FROM app_settings WHERE key = ?', [PENDING_FILES_KEY]);
      return;
    }
    await this.db.run(
      `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      [PENDING_FILES_KEY, JSON.stringify(paths), this.now()],
    );
  }
}
