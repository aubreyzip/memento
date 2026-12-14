import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import type { SettingController } from '@/features/settings/setting-controller';
import { useTranslation } from '@/localization/localization-provider';

import type { ReminderScheduler } from './reminder-scheduler';

/**
 * Keeps scheduled notifications current while the app runs (FR-083): syncs once the language
 * and the content setting are known, whenever either changes, and on each return to the
 * foreground, when the time zone, the date, or the notification permission may have changed.
 */
export function ReminderSync({
  scheduler,
  content,
}: {
  scheduler: ReminderScheduler;
  content: SettingController<'reminderContent'>;
}) {
  const { t } = useTranslation();
  const preference = useSyncExternalStore(content.subscribe, content.getValue);

  useEffect(() => {
    scheduler.setText({ preference, t });
  }, [scheduler, preference, t]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') scheduler.requestSync();
    });
    return () => subscription.remove();
  }, [scheduler]);

  return null;
}
