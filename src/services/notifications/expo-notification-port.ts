import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';

import type {
  NotificationPermission,
  NotificationPort,
  NotificationRequest,
  ScheduledNotification,
} from '@/features/reminders/ports';

/** The one Android channel reminders post to; users can tune it in system settings. */
export const REMINDER_CHANNEL_ID = 'reminders';

const toPermission = (status: string): NotificationPermission =>
  status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'undetermined';

/**
 * Reads a scheduled date trigger back. Android reports `{ type: 'date', value: <ms> }`; the
 * typed input shape uses `date`. Anything else is not one of ours and reads as null.
 */
function fireAtOf(trigger: unknown): string | null {
  if (typeof trigger !== 'object' || trigger === null) return null;
  const { type, value, date } = trigger as { type?: unknown; value?: unknown; date?: unknown };
  if (type !== 'date') return null;
  const ms = typeof value === 'number' ? value : date instanceof Date ? date.getTime() : date;
  return typeof ms === 'number' && Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

/** Local notifications through Expo Notifications (O-057). No push service is used (SDD §11). */
export function createExpoNotificationPort(): NotificationPort {
  // Show reminders that fire while the app is open, as banners in the notification list.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });

  return {
    async permission() {
      const { status, canAskAgain } = await Notifications.getPermissionsAsync();
      // Android 13+ keeps notifications off until the user allows them, and Expo reports that as
      // denied even before the first request. While Android still shows its prompt, it is
      // undecided. Before Android 13 there is no prompt, and `canAskAgain` is false when off.
      return status === 'denied' && canAskAgain ? 'undetermined' : toPermission(status);
    },
    async requestPermission() {
      return toPermission((await Notifications.requestPermissionsAsync()).status);
    },
    async exactAlarmsAllowed() {
      return (await Notifications.getExactAlarmPermissionsAsync()).granted;
    },
    async requestExactAlarms() {
      return (await Notifications.requestExactAlarmPermissionsAsync()).granted;
    },
    async prepareChannel(name) {
      await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
        name,
        importance: AndroidImportance.HIGH,
      });
    },
    schedule(request: NotificationRequest) {
      return Notifications.scheduleNotificationAsync({
        content: {
          title: request.title,
          ...(request.body === null ? {} : { body: request.body }),
          // IDs only, never content: they route a tap to the entry (SDD §11).
          data: { reminderId: request.reminderId, entryId: request.entryId },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(request.fireAt),
          channelId: REMINDER_CHANNEL_ID,
        },
      });
    },
    cancel(id) {
      return Notifications.cancelScheduledNotificationAsync(id);
    },
    async listScheduled(): Promise<ScheduledNotification[]> {
      const requests = await Notifications.getAllScheduledNotificationsAsync();
      return requests.map(({ identifier, content, trigger }) => ({
        id: identifier,
        reminderId: typeof content.data?.reminderId === 'string' ? content.data.reminderId : null,
        fireAt: fireAtOf(trigger),
        title: content.title ?? '',
        body: content.body ?? null,
      }));
    },
    onOpen(listener) {
      const handle = (response: Notifications.NotificationResponse | null) => {
        if (response?.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
        const entryId = response.notification.request.content.data?.entryId;
        if (typeof entryId === 'string') listener(entryId);
      };
      // The tap that started the app is kept by the OS module; clear it so it is handled once.
      handle(Notifications.getLastNotificationResponse());
      Notifications.clearLastNotificationResponse();
      const subscription = Notifications.addNotificationResponseReceivedListener(handle);
      return () => subscription.remove();
    },
  };
}
