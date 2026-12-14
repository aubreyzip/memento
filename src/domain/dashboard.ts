import { addDays, nextOccurrence, utcToLocal } from './dates';
import type { Entry } from './entries';
import { ENTRY_STATUSES, TEMPLATE_RULES, type EntryStatus } from './entry-templates';

/** The Home dashboard sections, in display order (O-067). Labels come from translations. */
export const DASHBOARD_SECTIONS = ['upcoming', 'pending', 'pinned', 'recent'] as const;
export type DashboardSection = (typeof DASHBOARD_SECTIONS)[number];

/** Home dashboard rules, defined once (O-056, O-067). Home, the repository, and tests read these. */
export const DASHBOARD = {
  sections: DASHBOARD_SECTIONS,
  /** Entries each Home section shows; "See all" appears when there are more. */
  previewLimit: 5,
  /** Most entries a section's full list shows. */
  fullListLimit: 200,
  /** Upcoming covers today and this many days ahead. */
  upcomingDays: 14,
  /** Statuses that are neither done nor pending (O-067). */
  notPendingStatuses: ['CANCELLED'] as readonly EntryStatus[],
} as const;

export const isDashboardSection = (value: unknown): value is DashboardSection =>
  typeof value === 'string' && (DASHBOARD_SECTIONS as readonly string[]).includes(value);

/**
 * Statuses that still need attention: every template's statuses except its done statuses
 * (O-021) and `notPendingStatuses`, in `ENTRY_STATUSES` order. Derived from `TEMPLATE_RULES`,
 * so a template change updates Pending without touching this file.
 */
export function pendingStatuses(): EntryStatus[] {
  const pending = new Set<EntryStatus>();
  for (const rule of Object.values(TEMPLATE_RULES)) {
    for (const status of rule.statuses) {
      if (!rule.doneStatuses.includes(status) && !DASHBOARD.notPendingStatuses.includes(status)) {
        pending.add(status);
      }
    }
  }
  return ENTRY_STATUSES.filter((status) => pending.has(status));
}

/** The last day Upcoming covers, given the device's `YYYY-MM-DD` today. */
export const upcomingWindowEnd = (today: string) => addDays(today, DASHBOARD.upcomingDays);

/**
 * The local day an entry falls on for Upcoming, or null when it is not due from today on.
 * - A timed entry falls on the local day of its start instant.
 * - A repeating all-day date falls on its next occurrence (O-024).
 * - A non-repeating range that covers today falls on today, timed or all-day. A timed range
 *   ends on the local day of its end instant, or on its end date when it has no end time.
 * Entries without a status or with a pending status qualify; done and cancelled ones do not.
 */
export function upcomingDay(entry: Entry, today: string): string | null {
  if (entry.dateStart === null) return null;
  if (entry.status !== null && !pendingStatuses().includes(entry.status)) return null;
  if (entry.recurrence !== 'NONE') return nextOccurrence(entry.dateStart, entry.recurrence, today);
  const start = entry.startsAtUtc !== null ? utcToLocal(entry.startsAtUtc).date : entry.dateStart;
  if (start >= today) return start;
  const end = entry.endsAtUtc !== null ? utcToLocal(entry.endsAtUtc).date : entry.dateEnd;
  return end !== null && end >= today ? today : null;
}

export type UpcomingItem = { entry: Entry; day: string };

/**
 * The entries due from today to `upcomingWindowEnd(today)`, soonest first: by day, then
 * all-day before timed, then start time, then title, then id.
 */
export function selectUpcoming(entries: readonly Entry[], today: string): UpcomingItem[] {
  const end = upcomingWindowEnd(today);
  return entries
    .flatMap((entry) => {
      const day = upcomingDay(entry, today);
      return day !== null && day <= end ? [{ entry, day }] : [];
    })
    .sort(
      (a, b) =>
        compare(a.day, b.day) ||
        compare(a.entry.startsAtUtc ?? '', b.entry.startsAtUtc ?? '') ||
        a.entry.title.localeCompare(b.entry.title) ||
        compare(a.entry.id, b.entry.id),
    );
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
