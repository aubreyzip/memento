import type { SqlDatabase, SqlValue } from '@/database/connection/sql-database';
import { pendingStatuses, upcomingWindowEnd } from '@/domain/dashboard';
import { addDays } from '@/domain/dates';
import type { Entry } from '@/domain/entries';
import { PRIORITIES } from '@/domain/entry-templates';

import { ACTIVE_ENTRY_SQL, ENTRY_COLUMNS, toEntry, type EntryRow } from './entry-repository';

/** Up to `limit` entries, and whether more exist (so Home can offer "See all"). */
export type DashboardList = { entries: Entry[]; hasMore: boolean };

/**
 * The Home dashboard's queries (FR-070, O-067). Archived entries and the entries of archived
 * collections never appear (O-025). Upcoming needs the next occurrence of repeating dates, so
 * this returns its candidates and `selectUpcoming` (domain) decides the window and order.
 */
export interface DashboardRepository {
  /** Pinned entries, most recently updated first. */
  pinned(limit: number): Promise<DashboardList>;
  /** Assigned entries, newest added first (Quick notes entries have their own section). */
  recent(limit: number): Promise<DashboardList>;
  /**
   * Entries with a pending status (`pendingStatuses`): overdue first (a one-off date before
   * `today`), then priority high to low, then the soonest date, then most recently updated.
   */
  pending(limit: number, today: string): Promise<DashboardList>;
  /** Dated, not done entries that may fall in Upcoming from `today`; a superset of it. */
  upcomingCandidates(today: string): Promise<Entry[]>;
  /** Each collection's count of entries that are not archived. */
  activeCountsByCollection(): Promise<Map<string, number>>;
}

const placeholders = (count: number) => Array.from({ length: count }, () => '?').join(', ');

/** Highest priority first; values are bound, never interpolated. */
const PRIORITY_RANK = {
  sql: `CASE e.priority ${PRIORITIES.map(() => 'WHEN ? THEN ?').join(' ')} ELSE ? END`,
  params: [...PRIORITIES]
    .reverse()
    .flatMap((priority, rank): SqlValue[] => [priority, rank])
    .concat(PRIORITIES.length),
};

export class SqliteDashboardRepository implements DashboardRepository {
  constructor(private readonly db: SqlDatabase) {}

  pinned(limit: number) {
    return this.list('e.is_pinned = 1', [], 'e.updated_at DESC, e.id', [], limit);
  }

  recent(limit: number) {
    return this.list('e.collection_id IS NOT NULL', [], 'e.created_at DESC, e.id', [], limit);
  }

  pending(limit: number, today: string) {
    const statuses = pendingStatuses();
    return this.list(
      `e.status IN (${placeholders(statuses.length)})`,
      statuses,
      `CASE WHEN e.date_start IS NOT NULL AND e.date_recurrence = 'NONE'
         AND COALESCE(e.date_end, e.date_start) < ? THEN 0 ELSE 1 END,
       ${PRIORITY_RANK.sql},
       e.date_start IS NULL, e.date_start, e.updated_at DESC, e.id`,
      [today, ...PRIORITY_RANK.params],
      limit,
    );
  }

  async upcomingCandidates(today: string): Promise<Entry[]> {
    const statuses = pendingStatuses();
    // A day of slack on both sides covers timed entries whose local day differs from the
    // stored date after a time-zone change; `selectUpcoming` applies the exact window.
    const rows = await this.db.all<EntryRow>(
      `SELECT ${ENTRY_COLUMNS} FROM entries e
       WHERE ${ACTIVE_ENTRY_SQL} AND e.date_start IS NOT NULL
         AND (e.status IS NULL OR e.status IN (${placeholders(statuses.length)}))
         AND (e.date_recurrence <> 'NONE'
           OR (COALESCE(e.date_end, e.date_start) >= ? AND e.date_start <= ?))`,
      [...statuses, addDays(today, -1), addDays(upcomingWindowEnd(today), 1)],
    );
    return rows.map(toEntry);
  }

  async activeCountsByCollection(): Promise<Map<string, number>> {
    const rows = await this.db.all<{ id: string; n: number }>(
      `SELECT collection_id AS id, count(*) AS n FROM entries
       WHERE collection_id IS NOT NULL AND archived_at IS NULL GROUP BY collection_id`,
    );
    return new Map(rows.map((row) => [row.id, row.n]));
  }

  private async list(
    where: string,
    whereParams: SqlValue[],
    order: string,
    orderParams: SqlValue[],
    limit: number,
  ): Promise<DashboardList> {
    const rows = await this.db.all<EntryRow>(
      `SELECT ${ENTRY_COLUMNS} FROM entries e WHERE ${ACTIVE_ENTRY_SQL} AND ${where}
       ORDER BY ${order} LIMIT ?`,
      [...whereParams, ...orderParams, limit + 1],
    );
    return { entries: rows.slice(0, limit).map(toEntry), hasMore: rows.length > limit };
  }
}
