import type { NotificationRequest, ScheduledNotification } from './ports';

/** What to change so the OS holds exactly the wanted notifications. */
export type ReconcilePlan = {
  /** Notifications that already match a wanted one: reminder ID to OS ID. */
  keep: Map<string, string>;
  /** OS IDs to cancel: unknown, outdated, or duplicate notifications. */
  cancel: string[];
  /** Wanted notifications the OS does not hold yet. */
  schedule: NotificationRequest[];
};

const sameInstant = (a: string | null, b: string) => a !== null && Date.parse(a) === Date.parse(b);

const matches = (held: ScheduledNotification, wanted: NotificationRequest) =>
  held.reminderId === wanted.reminderId &&
  sameInstant(held.fireAt, wanted.fireAt) &&
  held.title === wanted.title &&
  (held.body ?? null) === (wanted.body ?? null);

/**
 * Compares the wanted notifications (from the database, the source of truth) with those the OS
 * holds (SDD §11, FR-083). A held notification is kept only when its reminder, time, and text
 * all match; anything else this app scheduled is cancelled, so changed, deleted, archived, and
 * capped reminders all lose their notification.
 */
export function reconcile(
  wanted: readonly NotificationRequest[],
  held: readonly ScheduledNotification[],
): ReconcilePlan {
  const keep = new Map<string, string>();
  const cancel: string[] = [];
  const byReminder = new Map(wanted.map((request) => [request.reminderId, request]));

  for (const notification of held) {
    const request =
      notification.reminderId === null ? undefined : byReminder.get(notification.reminderId);
    if (request && !keep.has(request.reminderId) && matches(notification, request)) {
      keep.set(request.reminderId, notification.id);
    } else {
      cancel.push(notification.id);
    }
  }

  return { keep, cancel, schedule: wanted.filter((request) => !keep.has(request.reminderId)) };
}
