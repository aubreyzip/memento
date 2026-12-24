import {
  cancelAllScheduledNotificationsAsync,
  dismissAllNotificationsAsync,
} from 'expo-notifications';

/** Removes every scheduled notification, and those still shown: they can hold entry titles. */
export async function clearNotifications(): Promise<void> {
  await cancelAllScheduledNotificationsAsync();
  await dismissAllNotificationsAsync();
}
