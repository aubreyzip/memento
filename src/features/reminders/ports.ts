/**
 * What the reminder feature needs from the OS notification system (FR-081, SDD §11). On device
 * this is Expo Notifications (`src/services/notifications`); tests use a fake.
 */

export type NotificationPermission = 'granted' | 'denied' | 'undetermined';

/** The visible text of a notification; `body` is omitted when null. */
export type NotificationContent = { title: string; body: string | null };

/** A notification to schedule for one reminder. */
export type NotificationRequest = NotificationContent & {
  reminderId: string;
  entryId: string;
  /** UTC instant the notification fires at. */
  fireAt: string;
};

/** A notification the OS holds for this app. Fields it cannot read back are null. */
export type ScheduledNotification = NotificationContent & {
  id: string;
  reminderId: string | null;
  fireAt: string | null;
};

export interface NotificationPort {
  /**
   * Whether the app may post notifications (Android 13+ asks at runtime). `undetermined` while
   * the system prompt can still be shown, `denied` once only system settings can change it.
   */
  permission(): Promise<NotificationPermission>;
  /** Asks for notification permission; resolves with the result. */
  requestPermission(): Promise<NotificationPermission>;
  /** Whether exact alarms are allowed; always true before Android 12 (O-069). */
  exactAlarmsAllowed(): Promise<boolean>;
  /** Opens the system screen for exact alarms; resolves with the result on return (O-069). */
  requestExactAlarms(): Promise<boolean>;
  /** Creates or updates the reminders channel with a translated name (Android 8+). */
  prepareChannel(name: string): Promise<void>;
  /** Schedules a one-off notification and returns its OS ID. */
  schedule(request: NotificationRequest): Promise<string>;
  cancel(id: string): Promise<void>;
  listScheduled(): Promise<ScheduledNotification[]>;
  /**
   * Calls `listener` with the entry ID of each reminder notification the user taps, starting
   * with the one that opened the app, if any. Returns the unsubscribe function.
   */
  onOpen(listener: (entryId: string) => void): () => void;
}
