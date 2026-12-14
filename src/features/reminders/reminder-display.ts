import type { ReminderState, ReminderTiming } from '@/domain/reminders';
import type { SupportedLanguage } from '@/domain/settings';
import { formatLocalTime } from '@/features/entries/entry-format';
import type { Translate } from '@/localization/i18n';

/** Display text for reminders in the UI language. Timings are stored language-independently. */

/** A UTC instant as a local day and time, e.g. "Fri, Dec 18, 9:00 AM" (year when not this one). */
export function formatMoment(instant: string, language: SupportedLanguage, now = new Date()) {
  const date = new Date(instant);
  const sameYear = date.getFullYear() === now.getFullYear();
  return new Intl.DateTimeFormat(language, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

/** How many days before the entry's date: "On the day", "The day before", "3 days before". */
export function daysBeforeLabel(daysBefore: number, t: Translate) {
  if (daysBefore === 0) return t('reminders.daysBefore.zero');
  if (daysBefore === 1) return t('reminders.daysBefore.one');
  return t('reminders.daysBefore.other', { count: daysBefore });
}

/** What a reminder was set for: "3 days before, 9:00 AM" or "Fri, Dec 18, 9:00 AM". */
export function timingLabel(
  timing: ReminderTiming,
  t: Translate,
  language: SupportedLanguage,
  now = new Date(),
) {
  if (timing.kind === 'AT') return formatMoment(timing.atUtc, language, now);
  return `${daysBeforeLabel(timing.daysBefore, t)}, ${formatLocalTime(timing.localTime, language)}`;
}

/**
 * The status line under a reminder (O-071): its next time (and, when it repeats, its last), when
 * it was sent, or why it will not alert. A reminder that is turned off says so first.
 */
export function stateLabel(
  state: ReminderState,
  isEnabled: boolean,
  t: Translate,
  language: SupportedLanguage,
  now = new Date(),
) {
  const at = (instant: string) => formatMoment(instant, language, now);
  const parts: string[] = [];
  if (!isEnabled) parts.push(t('reminders.off'));
  switch (state.kind) {
    case 'upcoming':
      parts.push(t('reminders.next', { time: at(state.nextAt) }));
      if (state.lastAt) parts.push(t('reminders.lastSent', { time: at(state.lastAt) }));
      break;
    case 'sent':
      parts.push(t('reminders.sentAt', { time: at(state.lastAt) }));
      break;
    case 'needs-date':
      parts.push(t('reminders.needsDate'));
      break;
    case 'passed':
      parts.push(t('reminders.passed'));
      break;
  }
  return parts.join(' · ');
}
