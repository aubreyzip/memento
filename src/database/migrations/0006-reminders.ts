import type { Migration } from './migration';

/**
 * Reminders (DATABASE_DESIGN §3.10, O-032, O-068). Rows are removed with their entry
 * (ON DELETE CASCADE); scheduled notifications are cancelled by the application after the
 * delete commits (DATABASE_DESIGN §6).
 * - An `AT` reminder stores its instant in `scheduled_at_utc`. A `BEFORE_DATE` reminder stores
 *   `days_before` and a local `HH:MM` time; its instant is derived from the entry's date, so
 *   `scheduled_at_utc` is null (O-068 amends §3.10, where it was required).
 * - The kind codes and the day-count options are checked in the domain from one table (O-056);
 *   CHECKs cover only structure: one timing shape or the other, formats, and booleans.
 * New table only: no rebuild, so no cascade risk (DATABASE_DESIGN §8).
 * Pre-release: may be edited until released (O-040).
 */
const migration: Migration = {
  version: 6,
  name: 'reminders',
  sql: `
CREATE TABLE reminders (
  id TEXT PRIMARY KEY NOT NULL,
  entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  scheduled_at_utc TEXT NULL
    CHECK (scheduled_at_utc IS NULL OR scheduled_at_utc GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*Z'),
  days_before INTEGER NULL
    CHECK (days_before IS NULL OR (typeof(days_before) = 'integer' AND days_before >= 0)),
  local_time TEXT NULL CHECK (local_time IS NULL OR local_time GLOB '[0-2][0-9]:[0-5][0-9]'),
  time_zone_id TEXT NOT NULL CHECK (length(time_zone_id) > 0),
  notification_id TEXT NULL,
  is_enabled INTEGER NOT NULL DEFAULT 1 CHECK (is_enabled IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  -- Exactly one timing shape: an instant, or a day count with a local time.
  CHECK ((scheduled_at_utc IS NOT NULL AND days_before IS NULL AND local_time IS NULL)
    OR (scheduled_at_utc IS NULL AND days_before IS NOT NULL AND local_time IS NOT NULL)),
  CHECK (id NOT GLOB '4d454d30-0000-8000-8*')
);
CREATE INDEX reminders_entry ON reminders (entry_id, created_at);
`,
};

export default migration;
