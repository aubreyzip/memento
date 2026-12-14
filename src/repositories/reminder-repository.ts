import type { SqlDatabase } from '@/database/connection/sql-database';
import type { Entry } from '@/domain/entries';
import { RECURRENCES } from '@/domain/entry-templates';
import { DomainError } from '@/domain/errors';
import {
  isReminderKind,
  validateReminder,
  type Reminder,
  type ReminderSchedule,
  type ReminderTiming,
} from '@/domain/reminders';

import { ACTIVE_ENTRY_SQL } from './entry-repository';
import { newUserId, type RepositoryDeps } from './repository-deps';

export type ReminderRepositoryDeps = RepositoryDeps & {
  /** The device's IANA time zone, recorded with each reminder (DATABASE_DESIGN §7). */
  timeZone: () => string;
};

/** A reminder with the entry fields its timing depends on. */
export type ReminderWithSchedule = { reminder: Reminder; schedule: ReminderSchedule };

/**
 * Reminder rows (DATABASE_DESIGN §3.10, O-032, O-068). The database is the source of truth;
 * OS notifications are derived from it by reconciliation and are not handled here.
 */
export interface ReminderRepository {
  /** An entry's reminders, oldest first. */
  listForEntry(entryId: string): Promise<Reminder[]>;
  get(id: string): Promise<Reminder | undefined>;
  /** Adds a reminder after `validateReminder`; the entry must exist. */
  create(entryId: string, timing: ReminderTiming): Promise<Reminder>;
  /** Changes a reminder's timing after `validateReminder`, and turns it back on. */
  update(id: string, timing: ReminderTiming): Promise<Reminder>;
  setEnabled(id: string, enabled: boolean): Promise<void>;
  /** Deletes a reminder and returns its notification ID, for the caller to cancel. */
  delete(id: string): Promise<string | null>;
  /** Records the OS notification scheduled for a reminder, or clears it with null. */
  setNotificationId(id: string, notificationId: string | null): Promise<void>;
  /**
   * Enabled reminders whose entry is shown by default (not archived, nor in an archived
   * collection, O-025), with their entry's date: what reconciliation may schedule.
   */
  listSchedulable(): Promise<ReminderWithSchedule[]>;
  /** Every reminder that has a notification ID, for reconciliation to compare with the OS. */
  listWithNotification(): Promise<Reminder[]>;
  /** Notification IDs of an entry's reminders, collected before the entry is deleted. */
  notificationIdsForEntry(entryId: string): Promise<string[]>;
  /** Notification IDs of the reminders of a collection's entries. */
  notificationIdsForCollection(collectionId: string): Promise<string[]>;
}

type ReminderRow = {
  id: string;
  entry_id: string;
  kind: string;
  scheduled_at_utc: string | null;
  days_before: number | null;
  local_time: string | null;
  time_zone_id: string;
  notification_id: string | null;
  is_enabled: number;
  created_at: string;
  updated_at: string;
};

const COLUMNS = `r.id, r.entry_id, r.kind, r.scheduled_at_utc, r.days_before, r.local_time,
  r.time_zone_id, r.notification_id, r.is_enabled, r.created_at, r.updated_at`;

function toTiming(row: ReminderRow): ReminderTiming {
  if (!isReminderKind(row.kind)) throw new DomainError('invalid-reminder', 'unknown kind');
  if (row.kind === 'AT' && row.scheduled_at_utc !== null) {
    return { kind: 'AT', atUtc: row.scheduled_at_utc };
  }
  if (row.kind === 'BEFORE_DATE' && row.days_before !== null && row.local_time !== null) {
    return { kind: 'BEFORE_DATE', daysBefore: row.days_before, localTime: row.local_time };
  }
  throw new DomainError('invalid-reminder', 'timing does not match kind');
}

const toReminder = (row: ReminderRow): Reminder => ({
  id: row.id,
  entryId: row.entry_id,
  timing: toTiming(row),
  timeZoneId: row.time_zone_id,
  notificationId: row.notification_id,
  isEnabled: row.is_enabled === 1,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const timingColumns = (timing: ReminderTiming) =>
  timing.kind === 'AT'
    ? [timing.kind, timing.atUtc, null, null]
    : [timing.kind, null, timing.daysBefore, timing.localTime];

type ScheduleRow = { date_start: string | null; date_recurrence: string };

const toSchedule = (row: ScheduleRow): ReminderSchedule => ({
  dateStart: row.date_start,
  recurrence: (RECURRENCES as readonly string[]).includes(row.date_recurrence)
    ? (row.date_recurrence as Entry['recurrence'])
    : 'NONE',
});

export class SqliteReminderRepository implements ReminderRepository {
  constructor(
    private readonly db: SqlDatabase,
    private readonly deps: ReminderRepositoryDeps,
  ) {}

  async listForEntry(entryId: string): Promise<Reminder[]> {
    const rows = await this.db.all<ReminderRow>(
      `SELECT ${COLUMNS} FROM reminders r WHERE r.entry_id = ? ORDER BY r.created_at, r.id`,
      [entryId],
    );
    return rows.map(toReminder);
  }

  async get(id: string): Promise<Reminder | undefined> {
    const row = await this.db.get<ReminderRow>(
      `SELECT ${COLUMNS} FROM reminders r WHERE r.id = ?`,
      [id],
    );
    return row && toReminder(row);
  }

  async create(entryId: string, timing: ReminderTiming): Promise<Reminder> {
    const id = newUserId(this.deps);
    await this.db.transaction(async () => {
      const checked = validateReminder(timing, await this.schedule(entryId), this.nowDate());
      const now = this.deps.now();
      await this.db.run(
        `INSERT INTO reminders (id, entry_id, kind, scheduled_at_utc, days_before, local_time,
           time_zone_id, is_enabled, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [id, entryId, ...timingColumns(checked), this.deps.timeZone(), now, now],
      );
    });
    return this.require(id);
  }

  async update(id: string, timing: ReminderTiming): Promise<Reminder> {
    await this.db.transaction(async () => {
      const current = await this.require(id);
      const checked = validateReminder(
        timing,
        await this.schedule(current.entryId),
        this.nowDate(),
      );
      await this.db.run(
        `UPDATE reminders SET kind = ?, scheduled_at_utc = ?, days_before = ?, local_time = ?,
           time_zone_id = ?, is_enabled = 1, updated_at = ?
         WHERE id = ?`,
        [...timingColumns(checked), this.deps.timeZone(), this.deps.now(), id],
      );
    });
    return this.require(id);
  }

  async setEnabled(id: string, enabled: boolean): Promise<void> {
    await this.require(id);
    await this.db.run('UPDATE reminders SET is_enabled = ?, updated_at = ? WHERE id = ?', [
      enabled ? 1 : 0,
      this.deps.now(),
      id,
    ]);
  }

  async delete(id: string): Promise<string | null> {
    const reminder = await this.get(id);
    if (!reminder) return null;
    await this.db.run('DELETE FROM reminders WHERE id = ?', [id]);
    return reminder.notificationId;
  }

  async setNotificationId(id: string, notificationId: string | null): Promise<void> {
    // Bookkeeping for the OS schedule, not a user change: `updated_at` stays.
    await this.db.run('UPDATE reminders SET notification_id = ? WHERE id = ?', [
      notificationId,
      id,
    ]);
  }

  async listSchedulable(): Promise<ReminderWithSchedule[]> {
    const rows = await this.db.all<ReminderRow & ScheduleRow>(
      `SELECT ${COLUMNS}, e.date_start, e.date_recurrence
       FROM reminders r JOIN entries e ON e.id = r.entry_id
       WHERE r.is_enabled = 1 AND ${ACTIVE_ENTRY_SQL}
       ORDER BY r.created_at, r.id`,
    );
    return rows.map((row) => ({ reminder: toReminder(row), schedule: toSchedule(row) }));
  }

  async listWithNotification(): Promise<Reminder[]> {
    const rows = await this.db.all<ReminderRow>(
      `SELECT ${COLUMNS} FROM reminders r WHERE r.notification_id IS NOT NULL
       ORDER BY r.created_at, r.id`,
    );
    return rows.map(toReminder);
  }

  async notificationIdsForEntry(entryId: string): Promise<string[]> {
    const rows = await this.db.all<{ notification_id: string }>(
      `SELECT notification_id FROM reminders
       WHERE entry_id = ? AND notification_id IS NOT NULL`,
      [entryId],
    );
    return rows.map((row) => row.notification_id);
  }

  async notificationIdsForCollection(collectionId: string): Promise<string[]> {
    const rows = await this.db.all<{ notification_id: string }>(
      `SELECT r.notification_id FROM reminders r JOIN entries e ON e.id = r.entry_id
       WHERE e.collection_id = ? AND r.notification_id IS NOT NULL`,
      [collectionId],
    );
    return rows.map((row) => row.notification_id);
  }

  private async schedule(entryId: string): Promise<ReminderSchedule> {
    const row = await this.db.get<ScheduleRow>(
      'SELECT date_start, date_recurrence FROM entries WHERE id = ?',
      [entryId],
    );
    if (!row) throw new DomainError('not-found', 'entry not found');
    return toSchedule(row);
  }

  private nowDate() {
    return new Date(this.deps.now());
  }

  private async require(id: string): Promise<Reminder> {
    const reminder = await this.get(id);
    if (!reminder) throw new DomainError('not-found');
    return reminder;
  }
}
