import type { SqlDatabase, SqlValue } from '@/database/connection/sql-database';
import { BACKUP_SETTING_KEYS } from '@/domain/backup';

/**
 * What a full backup holds from each table (DATABASE_DESIGN §9), parents before children, so a
 * restore can insert in this order. Rows are stored with their column names as they are in the
 * exporting schema; the manifest records that schema's version, so an older backup can be loaded
 * into its own schema and then migrated like any older database.
 *
 * `omitted` lists columns left out on purpose. Every other column must be in `columns`; a test
 * compares both with the real schema, so a new column cannot be forgotten.
 */
export const BACKUP_TABLES = [
  {
    member: 'settings',
    table: 'app_settings',
    columns: ['key', 'value', 'updated_at'],
    omitted: [],
  },
  {
    // Built-in types and categories too: their order and archived state are the user's.
    member: 'collection-types',
    table: 'collection_types',
    columns: [
      'id',
      'key',
      'name',
      'icon',
      'accent_color',
      'is_system',
      'sort_order',
      'created_at',
      'updated_at',
      'archived_at',
    ],
    omitted: [],
  },
  {
    member: 'categories',
    table: 'categories',
    columns: [
      'id',
      'key',
      'name',
      'icon',
      'color',
      'template_key',
      'is_system',
      'sort_order',
      'created_at',
      'updated_at',
      'archived_at',
    ],
    omitted: [],
  },
  {
    member: 'collections',
    table: 'collections',
    columns: [
      'id',
      'collection_type_id',
      'name',
      'description',
      'icon_override',
      'accent_color_override',
      'sort_order',
      'created_at',
      'updated_at',
      'archived_at',
    ],
    omitted: [],
  },
  {
    member: 'entries',
    table: 'entries',
    columns: [
      'id',
      'collection_id',
      'category_id',
      'title',
      'description',
      'is_pinned',
      'created_at',
      'updated_at',
      'archived_at',
      'status',
      'priority',
      'date_start',
      'date_end',
      'starts_at_utc',
      'ends_at_utc',
      'date_recurrence',
      'price_minor',
      'currency_code',
      'location_text',
      'completed_at',
      'search_text',
    ],
    omitted: [],
  },
  {
    member: 'links',
    table: 'entry_links',
    columns: ['id', 'entry_id', 'title', 'url', 'sort_order', 'created_at'],
    omitted: [],
  },
  {
    member: 'tags',
    table: 'tags',
    columns: ['id', 'normalized_name', 'display_name', 'created_at'],
    omitted: [],
  },
  {
    member: 'entry-tags',
    table: 'entry_tags',
    columns: ['entry_id', 'tag_id', 'created_at'],
    omitted: [],
  },
  {
    member: 'attachments',
    table: 'entry_attachments',
    columns: [
      'id',
      'entry_id',
      'mime_type',
      'file_size_bytes',
      'width',
      'height',
      'content_hash',
      'sort_order',
      'created_at',
    ],
    // How this phone stores the files; a restore writes and encrypts its own.
    omitted: ['relative_path', 'thumbnail_path', 'encryption'],
  },
  {
    member: 'reminders',
    table: 'reminders',
    columns: [
      'id',
      'entry_id',
      'kind',
      'scheduled_at_utc',
      'days_before',
      'local_time',
      'time_zone_id',
      'is_enabled',
      'created_at',
      'updated_at',
    ],
    // The schedule belongs to this phone's Android; a restore schedules again.
    omitted: ['notification_id'],
  },
] as const;

export type BackupMemberName = (typeof BACKUP_TABLES)[number]['member'];
export type BackupRow = Record<string, SqlValue>;

export type BackupSnapshot = {
  /** `PRAGMA user_version`. */
  schemaVersion: number;
  records: Record<BackupMemberName, BackupRow[]>;
};

export interface BackupRepository {
  /** Everything a full backup holds from the database, read at one point in time. */
  snapshot(): Promise<BackupSnapshot>;
}

export class SqliteBackupRepository implements BackupRepository {
  constructor(private readonly db: SqlDatabase) {}

  snapshot(): Promise<BackupSnapshot> {
    return this.db.transaction(async () => {
      const version = await this.db.get<{ user_version: number }>('PRAGMA user_version');
      if (!version) throw new Error('The schema version could not be read');
      const records = {} as Record<BackupMemberName, BackupRow[]>;
      for (const { member, table, columns } of BACKUP_TABLES) {
        // Names from the fixed list above, never input.
        const rows = await this.db.all<BackupRow>(
          `SELECT ${columns.join(', ')} FROM ${table} ORDER BY rowid`,
        );
        records[member] =
          member === 'settings'
            ? rows.filter(({ key }) => (BACKUP_SETTING_KEYS as readonly unknown[]).includes(key))
            : rows;
      }
      return { schemaVersion: version.user_version, records };
    });
  }
}
