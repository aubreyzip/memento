import type { NotificationPort } from './ports';

/**
 * Asks for what reminders need, the first time the user saves one (O-069): notification
 * permission, then, once granted, exact alarms after `explainExactAlarms` says why and the user
 * agrees. Asks nothing once notifications are allowed or Android no longer shows its prompt; the
 * Reminders section then shows what is missing instead. Never throws: the reminder is already saved.
 */
export async function askForReminderAccess(
  notifications: NotificationPort,
  explainExactAlarms: () => Promise<boolean>,
): Promise<void> {
  try {
    if ((await notifications.permission()) !== 'undetermined') return;
    if ((await notifications.requestPermission()) !== 'granted') return;
    if (await notifications.exactAlarmsAllowed()) return;
    if (await explainExactAlarms()) await notifications.requestExactAlarms();
  } catch {
    // Permission dialogs can fail on unusual devices; the Reminders section offers them again.
  }
}
