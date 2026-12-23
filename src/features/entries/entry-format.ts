import type { TemplateKey } from '@/domain/catalog';
import { currencyDigits } from '@/domain/money';
import type { SupportedLanguage } from '@/domain/settings';
import type { TranslationKey } from '@/localization/i18n';

/** Display formatting in the UI language. Values are stored language-independently. */

/**
 * A calendar date (`YYYY-MM-DD`). Built and formatted in UTC: on Android, `Date` applies today's
 * UTC offset to every year while `Intl` uses the offset of that year, so a local `Date` for a
 * winter day in Turkey before 2016 would show as the day before.
 */
export const formatDate = (date: string, language: SupportedLanguage) =>
  new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  );

/** A UTC instant as a short local day, e.g. "Nov 29" (with the year when it is not this year). */
export function formatDay(instant: string, language: SupportedLanguage, now = new Date()) {
  const date = new Date(instant);
  const sameYear = date.getFullYear() === now.getFullYear();
  return new Intl.DateTimeFormat(language, {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(date);
}

/** A UTC instant as a local time of day. */
export const formatTime = (instant: string, language: SupportedLanguage) =>
  new Intl.DateTimeFormat(language, { timeStyle: 'short' }).format(new Date(instant));

/** A local `HH:MM` time on an arbitrary day, for form buttons. In UTC, as for `formatDate`. */
export function formatLocalTime(time: string, language: SupportedLanguage) {
  return new Intl.DateTimeFormat(language, { timeStyle: 'short', timeZone: 'UTC' }).format(
    new Date(`2000-01-01T${time}:00Z`),
  );
}

export function formatPrice(minor: number, currencyCode: string, language: SupportedLanguage) {
  const amount = minor / 10 ** currencyDigits(currencyCode);
  try {
    return new Intl.NumberFormat(language, { style: 'currency', currency: currencyCode }).format(
      amount,
    );
  } catch {
    return `${amount} ${currencyCode}`;
  }
}

/** The decimal separator of the UI language ("." in English, "," in Turkish). */
export function decimalSeparator(language: SupportedLanguage): string {
  return (
    new Intl.NumberFormat(language).formatToParts(1.5).find((part) => part.type === 'decimal')
      ?.value ?? '.'
  );
}

/** What the main date means for each template (O-022 matrix: due, target, or event date). */
const DATE_LABELS: Partial<Record<TemplateKey, TranslationKey>> = {
  TASK: 'entries.form.dueDate',
  WISHLIST: 'entries.form.targetDate',
};

export const dateLabelKey = (template: TemplateKey | null): TranslationKey =>
  (template && DATE_LABELS[template]) || 'entries.form.date';
