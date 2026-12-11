import { selectUpcoming, type DashboardSection } from '@/domain/dashboard';
import { addDays, localDate } from '@/domain/dates';
import type { Entry } from '@/domain/entries';
import type { SupportedLanguage } from '@/domain/settings';
import type { CatalogServices } from '@/features/catalog/catalog-services';
import { formatTime } from '@/features/entries/entry-format';
import {
  searchResultRow,
  type SearchLookup,
  type SearchResultRow,
} from '@/features/search/search-display';
import type { Translate } from '@/localization/i18n';

/** One dashboard entry; `day` is the local day an Upcoming entry falls on. */
export type DashboardItem = { entry: Entry; day?: string };

export type DashboardSectionData = {
  section: DashboardSection;
  items: DashboardItem[];
  /** More entries qualify than `items` holds; Home offers "See all". */
  hasMore: boolean;
};

/** Up to `limit` entries of one section (O-067). `today` is the device's `YYYY-MM-DD`. */
export async function loadDashboardSection(
  { dashboard }: CatalogServices,
  section: DashboardSection,
  limit: number,
  today: string,
): Promise<DashboardSectionData> {
  if (section === 'upcoming') {
    const upcoming = selectUpcoming(await dashboard.upcomingCandidates(today), today);
    return { section, items: upcoming.slice(0, limit), hasMore: upcoming.length > limit };
  }
  const list =
    section === 'pending'
      ? await dashboard.pending(limit, today)
      : section === 'pinned'
        ? await dashboard.pinned(limit)
        : await dashboard.recent(limit);
  return { section, items: list.entries.map((entry) => ({ entry })), hasMore: list.hasMore };
}

/** "Today", "Tomorrow", or a short weekday and date such as "Fri, Dec 18". */
export function dayLabel(
  day: string,
  today: string,
  t: Translate,
  language: SupportedLanguage,
): string {
  if (day === today) return t('home.today');
  if (day === addDays(today, 1)) return t('home.tomorrow');
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  return new Intl.DateTimeFormat(language, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(localDate(day));
}

/**
 * How a dashboard entry is shown: like a search result (where it lives, its badges), except that
 * an Upcoming entry's detail is the day it falls on, with its time when it has one.
 */
export function dashboardRow(
  item: DashboardItem,
  lookup: SearchLookup,
  today: string,
  t: Translate,
  language: SupportedLanguage,
): SearchResultRow {
  const row = searchResultRow(item.entry, lookup, t, language);
  if (item.day === undefined) return row;
  const day = dayLabel(item.day, today, t, language);
  const time = item.entry.startsAtUtc ? formatTime(item.entry.startsAtUtc, language) : null;
  return { ...row, meta: time ? `${day}, ${time}` : day };
}
