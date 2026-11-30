import type { TemplateKey } from '@/domain/catalog';
import { nextOccurrence } from '@/domain/dates';
import type { Entry } from '@/domain/entries';
import type { EntryStatus, Priority } from '@/domain/entry-templates';
import type { SupportedLanguage } from '@/domain/settings';
import type { IconName } from '@/design-system/icons';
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

/** One stored value of an entry, shown as an icon row on the entry screen. */
export type EntryFact = {
  key: 'priority' | 'date' | 'repeats' | 'next' | 'price' | 'location';
  icon: IconName;
  label: string;
  value: string;
  /** The whole fact as one sentence for screen readers, e.g. "Due date: Jan 31, 2099". */
  spoken: string;
};

function dateValue(entry: Entry, language: SupportedLanguage): string | null {
  if (!entry.dateStart) return null;
  let value = formatDate(entry.dateStart, language);
  if (entry.dateEnd && entry.dateEnd !== entry.dateStart) {
    value += ` – ${formatDate(entry.dateEnd, language)}`;
  }
  if (entry.startsAtUtc) {
    value += `, ${formatTime(entry.startsAtUtc, language)}`;
    if (entry.endsAtUtc) value += ` – ${formatTime(entry.endsAtUtc, language)}`;
  }
  return value;
}

/**
 * The entry's stored field values, whatever its template, so values kept after a template
 * change stay visible (O-022). `today` is the device's `YYYY-MM-DD`.
 */
export function entryFacts(
  entry: Entry,
  template: TemplateKey | null,
  t: Translate,
  language: SupportedLanguage,
  today: string,
): EntryFact[] {
  const facts: EntryFact[] = [];
  const add = (key: EntryFact['key'], icon: IconName, label: string, value: string) =>
    facts.push({ key, icon, label, value, spoken: t('entries.detail.field', { label, value }) });

  const date = dateValue(entry, language);
  if (date) add('date', 'calendar-outline', t(dateLabelKey(template)), date);
  if (entry.dateStart && entry.recurrence !== 'NONE') {
    add(
      'repeats',
      'repeat-outline',
      t('entries.facts.repeats'),
      t(`entries.recurrence.${entry.recurrence}`),
    );
    const next = nextOccurrence(entry.dateStart, entry.recurrence, today);
    if (next)
      add(
        'next',
        'arrow-forward-circle-outline',
        t('entries.facts.next'),
        formatDate(next, language),
      );
  }
  if (entry.priority) {
    add('priority', 'flag-outline', t('entries.facts.priority'), priorityLabel(entry.priority, t));
  }
  if (entry.priceMinor !== null && entry.currencyCode) {
    add(
      'price',
      'pricetag-outline',
      t('entries.facts.price'),
      formatPrice(entry.priceMinor, entry.currencyCode, language),
    );
  }
  if (entry.locationText) {
    add('location', 'location-outline', t('entries.facts.location'), entry.locationText);
  }
  return facts;
}

/**
 * A short factual detail for a list row: the date (with its time), else the price. Null when the
 * entry has neither, so rows never show filler.
 */
export function entryRowMeta(entry: Entry, language: SupportedLanguage): string | null {
  const date = dateValue(entry, language);
  if (date) return date;
  if (entry.priceMinor !== null && entry.currencyCode) {
    return formatPrice(entry.priceMinor, entry.currencyCode, language);
  }
  return null;
}
