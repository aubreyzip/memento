import { initializeSchema } from '@/database/initialize-schema';
import { MIGRATIONS } from '@/database/migrations';
import { openNodeSqlDatabase, type NodeSqlDatabase } from '@/database/testing/node-sql-database';

import { BACKUP_TABLES, SqliteBackupRepository } from '../backup-repository';
import { SqliteSettingsRepository } from '../sqlite-settings-repository';

const NOW = '2026-12-23T10:00:00.000Z';

describe('backup records (FR-100, DATABASE_DESIGN §9)', () => {
  let db: NodeSqlDatabase;
  beforeEach(async () => {
    db = openNodeSqlDatabase();
    await initializeSchema(db, { now: () => NOW });
  });
  afterEach(() => db.close());

  it('covers every table and column of the schema, or leaves it out on purpose', async () => {
    const tables = await db.all<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
    );
    expect(BACKUP_TABLES.map(({ table }) => table).sort()).toEqual(
      tables.map(({ name }) => name).sort(),
    );
    for (const { table, columns, omitted } of BACKUP_TABLES) {
      const actual = await db.all<{ name: string }>(`PRAGMA table_info(${table})`);
      expect([...columns, ...omitted].sort()).toEqual(actual.map(({ name }) => name).sort());
    }
  });

  it('lists parents before the tables that refer to them, for restoring in order', async () => {
    const seen = new Set<string>();
    for (const { table } of BACKUP_TABLES) {
      const parents = await db.all<{ table: string }>(`PRAGMA foreign_key_list(${table})`);
      for (const parent of parents) expect(seen).toContain(parent.table);
      seen.add(table);
    }
  });

  it('records the schema version and only the settings meant for another phone', async () => {
    await new SqliteSettingsRepository(db, () => NOW).set('appearance', 'dark');
    await db.run('INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)', [
      'device-only',
      'x',
      NOW,
    ]);
    const { schemaVersion, records } = await new SqliteBackupRepository(db).snapshot();
    expect(schemaVersion).toBe(MIGRATIONS.length);
    expect(records.settings).toEqual([{ key: 'appearance', value: 'dark', updated_at: NOW }]);
  });
});
