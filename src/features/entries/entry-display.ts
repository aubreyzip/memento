import type { TemplateKey } from '@/domain/catalog';
import { nextOccurrence } from '@/domain/dates';
import type { Entry } from '@/domain/entries';
import type { EntryStatus, Priority } from '@/domain/entry-templates';
import type { IconName } from '@/design-system/icons';
import type { SupportedLanguage } from '@/domain/settings';
import type { Translate } from '@/localization/i18n';

import { dateLabelKey, formatDate, formatPrice, formatTime } from './entry-format';

export const statusLabel = (status: EntryStatus, t: Translate) => t(`entries.status.${status}`);

export const priorityLabel = (priority: Priority, t: Translate) =>
  t(`entries.priority.${priority}`);

/** Short state badges for a list row: pinned, status, priority (text, never color alone). */
export function entryBadges(entry: Entry, t: Translate): string[] {
  return [
    entry.isPinned ? t('entries.pinned') : null,
    entry.status ? statusLabel(entry.status, t) : null,
    entry.priority ? priorityLabel(entry.priority, t) : null,
  ].filter((badge): badge is string => badge !== null);
}

/**
 * A task's completion for the list checkbox: only TASK entries have one (O-021 status set).
 * Unchecking a completed task returns it to "To do".
 */
export function taskCompletion(
  entry: Entry,
  template: TemplateKey | null,
): { done: boolean; next: EntryStatus } | null {
  if (template !== 'TASK' || !entry.status) return null;
  const done = entry.status === 'COMPLETED';
  return { done, next: done ? 'TODO' : 'COMPLETED' };
}

/** One stored value on the entry screen: an icon, a short label, and the formatted value. */
export type DetailItem = {
  key: 'priority' | 'date' | 'repeats' | 'next' | 'price' | 'location';
  icon: IconName;
  label: string;
  value: string;
};

/**
 * The entry's stored field values, whatever its template, so values kept after a template
 * change stay visible (O-022). `today` is the device's `YYYY-MM-DD`.
 */
export function entryDetailItems(
  entry: Entry,
  template: TemplateKey | null,
  t: Translate,
  language: SupportedLanguage,
  today: string,
): DetailItem[] {
  const items: DetailItem[] = [];
  if (entry.dateStart) {
    let value = formatDate(entry.dateStart, language);
    if (entry.dateEnd && entry.dateEnd !== entry.dateStart) {
      value += ` – ${formatDate(entry.dateEnd, language)}`;
    }
    if (entry.startsAtUtc) {
      value += `, ${formatTime(entry.startsAtUtc, language)}`;
      if (entry.endsAtUtc) value += ` – ${formatTime(entry.endsAtUtc, language)}`;
    }
    items.push({ key: 'date', icon: 'calendar-outline', label: t(dateLabelKey(template)), value });
  }
  if (entry.dateStart && entry.recurrence !== 'NONE') {
    items.push({
      key: 'repeats',
      icon: 'repeat-outline',
      label: t('entries.detail.repeatsLabel'),
      value: t(`entries.recurrence.${entry.recurrence}`),
    });
    const next = nextOccurrence(entry.dateStart, entry.recurrence, today);
    if (next) {
      items.push({
        key: 'next',
        icon: 'arrow-forward-circle-outline',
        label: t('entries.detail.nextLabel'),
        value: formatDate(next, language),
      });
    }
  }
  if (entry.priority) {
    items.push({
      key: 'priority',
      icon: 'flag-outline',
      label: t('entries.form.priority'),
      value: priorityLabel(entry.priority, t),
    });
  }
  if (entry.priceMinor !== null && entry.currencyCode) {
    items.push({
      key: 'price',
      icon: 'pricetag-outline',
      label: t('entries.detail.priceLabel'),
      value: formatPrice(entry.priceMinor, entry.currencyCode, language),
    });
  }
  if (entry.locationText) {
    items.push({
      key: 'location',
      icon: 'location-outline',
      label: t('entries.detail.locationLabel'),
      value: entry.locationText,
    });
  }
  return items;
}
