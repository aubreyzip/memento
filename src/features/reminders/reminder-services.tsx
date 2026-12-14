import { router, useRootNavigationState } from 'expo-router';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';

import type { SettingController } from '@/features/settings/setting-controller';

import type { NotificationPermission, NotificationPort } from './ports';

/** What reminder screens need besides the reminder rows: OS access and the content setting. */
export type ReminderServices = {
  notifications: NotificationPort;
  /** "Hide reminder content" (O-070). */
  content: SettingController<'reminderContent'>;
  /** Resyncs the OS schedule, for example after notifications were turned on. */
  requestSync: () => void;
};

const ReminderContext = createContext<ReminderServices | null>(null);

export function ReminderServicesProvider({
  services,
  children,
}: {
  services: ReminderServices;
  children: ReactNode;
}) {
  return <ReminderContext.Provider value={services}>{children}</ReminderContext.Provider>;
}

export function useReminderServices(): ReminderServices {
  const services = useContext(ReminderContext);
  if (!services) throw new Error('ReminderServicesProvider is not mounted');
  return services;
}

/** The "Hide reminder content" setting (O-070). */
export function useReminderContent() {
  const { content } = useReminderServices();
  const preference = useSyncExternalStore(content.subscribe, content.getValue);
  return { preference, setPreference: content.setValue };
}

export type NotificationAccess = { permission: NotificationPermission; exactAlarms: boolean };

/**
 * Whether reminders can alert, and on time (O-069). Read again on each return to the app, since
 * both are changed in system settings.
 */
export function useNotificationAccess() {
  const { notifications } = useReminderServices();
  const [access, setAccess] = useState<NotificationAccess | null>(null);

  const read = useCallback(
    async (): Promise<NotificationAccess> => ({
      permission: await notifications.permission(),
      exactAlarms: await notifications.exactAlarmsAllowed(),
    }),
    [notifications],
  );
  const refresh = useCallback(async () => setAccess(await read()), [read]);

  useEffect(() => {
    let current = true;
    const update = () => {
      read()
        .then((next) => current && setAccess(next))
        .catch(() => {});
    };
    update();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') update();
    });
    return () => {
      current = false;
      subscription.remove();
    };
  }, [read]);

  return { access, refresh };
}

/**
 * Opens the entry of a tapped reminder notification, including the one that started the app.
 * Waits until the navigator is mounted. A deleted entry opens the "no longer exists" screen.
 */
export function useOpenEntryFromNotification() {
  const { notifications } = useReminderServices();
  const ready = Boolean(useRootNavigationState()?.key);
  useEffect(() => {
    if (!ready) return;
    // Navigate on the next tick: the tap that started the app arrives while the first screens
    // are still mounting, and a screen pushed then never receives focus. A queued push is not
    // cancelled, since the OS reports the launching tap only once.
    return notifications.onOpen((entryId) => {
      setTimeout(() => router.push(`/entry/${encodeURIComponent(entryId)}`), 0);
    });
  }, [notifications, ready]);
}
