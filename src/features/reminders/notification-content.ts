import type { ReminderContentPreference } from '@/domain/settings';
import type { ReminderTiming } from '@/domain/reminders';
import type { Translate } from '@/localization/i18n';

import type { NotificationContent } from './ports';

/**
 * The text of a reminder notification. The OS shows it, including on the lock screen, and keeps
 * it outside the encrypted database (SDD §11), so "hidden" shows no entry content at all
 * (O-030, O-070). Shown: the entry's title, and for a before-the-date reminder how far off the
 * date is.
 */
export function notificationContent(
  entryTitle: string,
  timing: ReminderTiming,
  preference: ReminderContentPreference,
  t: Translate,
): NotificationContent {
  if (preference === 'hidden') {
    return { title: t('reminders.notification.hiddenTitle'), body: null };
  }
  if (timing.kind === 'AT') return { title: entryTitle, body: t('reminders.notification.at') };
  const { daysBefore } = timing;
  const body =
    daysBefore === 0
      ? t('reminders.notification.today')
      : daysBefore === 1
        ? t('reminders.notification.tomorrow')
        : t('reminders.notification.inDays', { count: daysBefore });
  return { title: entryTitle, body };
}
