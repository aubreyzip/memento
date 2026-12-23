import type { NotificationRequest, ScheduledNotification } from './ports';

/** What to change so the OS holds exactly the wanted notifications. */
export type ReconcilePlan = {
  /** Notifications that already match a wanted one: reminder ID to OS ID. */
  keep: Map<string, string>;
  /** Due notifications the OS has not delivered yet: reminder ID to OS ID. Leave these alone. */
  waiting: Map<string, string>;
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
 *
 * The OS drops a notification from its list once delivered, so one that is held although its time
 * has `passed` is still to come (Android may be late, O-069). It cannot be scheduled again, as its
 * time is over, so it is left waiting under the same matching rule.
 */
export function reconcile(
  wanted: readonly NotificationRequest[],
  passed: readonly NotificationRequest[],
  held: readonly ScheduledNotification[],
): ReconcilePlan {
  const keep = new Map<string, string>();
  const waiting = new Map<string, string>();
  const cancel: string[] = [];
  const byReminder = (requests: readonly NotificationRequest[]) =>
    new Map(requests.map((request) => [request.reminderId, request]));
  const groups = [
    { requests: byReminder(wanted), found: keep },
    { requests: byReminder(passed), found: waiting },
  ];

  for (const notification of held) {
    const { id, reminderId } = notification;
    const group = groups.find(({ requests, found }) => {
      const request = reminderId === null ? undefined : requests.get(reminderId);
      return request && !found.has(request.reminderId) && matches(notification, request);
    });
    if (group && reminderId !== null) group.found.set(reminderId, id);
    else cancel.push(id);
  }

  return {
    keep,
    waiting,
    cancel,
    schedule: wanted.filter((request) => !keep.has(request.reminderId)),
  };
}
