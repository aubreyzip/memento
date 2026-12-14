import { REMINDERS } from '@/domain/reminders';
import type { NotificationPort, NotificationRequest } from '@/features/reminders/ports';

/**
 * Gate G9 (PHASE_0_REPORT §7, O-069): local notifications through the app's own notification
 * port, as reminders use it. Every notification here is synthetic and marked with a check-only
 * reminder ID; the app's own scheduled reminders are never read for content or cancelled.
 */

/** Reminder IDs of check notifications; real reminder IDs are UUIDs, so they cannot match. */
export const CHECK_REMINDER_PREFIX = 'device-check-';
/** As many notifications as reconciliation keeps scheduled at once. */
export const G9_SCHEDULE_COUNT = REMINDERS.scheduleCap;
/** How far ahead the delivery check schedules its notification. */
export const G9_FIRE_DELAY_MS = 5_000;
/** How late an exact alarm may be delivered and still pass. */
export const G9_EXACT_TOLERANCE_MS = 10_000;
/** How long the delivery check waits after the notification's time before failing. */
export const G9_DELIVERY_LIMIT_MS = 90_000;
const POLL_MS = 500;
const DAY_MS = 24 * 60 * 60 * 1000;

type Check = (id: string, gate: string, task: () => Promise<string | void>) => Promise<boolean>;

class CheckFailed extends Error {}

function expectThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new CheckFailed(message);
}

const request = (n: number, fireAt: Date, body: string): NotificationRequest => ({
  reminderId: `${CHECK_REMINDER_PREFIX}${n}`,
  entryId: `${CHECK_REMINDER_PREFIX}entry`,
  fireAt: fireAt.toISOString(),
  title: 'Memento device check',
  body,
});

export async function runNotificationChecks(
  check: Check,
  notifications: NotificationPort,
  now: () => Date,
  sleep: (ms: number) => Promise<void>,
): Promise<void> {
  const ours = async () =>
    (await notifications.listScheduled()).filter((n) =>
      n.reminderId?.startsWith(CHECK_REMINDER_PREFIX),
    );
  const cancelOurs = async () => {
    for (const n of await ours()) await notifications.cancel(n.id);
  };

  // Leftovers from an interrupted run would distort the counts.
  await cancelOurs();
  try {
    const permitted = await check('notification-permission', 'G9', async () => {
      let permission = await notifications.permission();
      if (permission === 'undetermined') permission = await notifications.requestPermission();
      expectThat(
        permission === 'granted',
        `permission ${permission}: allow notifications for this build in system settings, then run again`,
      );
      return 'granted';
    });
    if (!permitted) return;

    // O-069: the system screen for "Alarms & reminders"; it reports the result on return.
    await check('exact-alarm-access', 'G9', async () => {
      if (await notifications.exactAlarmsAllowed()) return 'allowed';
      expectThat(
        await notifications.requestExactAlarms(),
        'still not allowed after the system settings screen; allow "Alarms & reminders" and run again',
      );
      return 'allowed after the system settings screen';
    });

    await notifications.prepareChannel('Reminders');

    // Reconciliation compares what the OS holds with the database, so each notification must
    // read back with its reminder ID, time, and text.
    await check('notification-schedule-count', 'G9', async () => {
      const base = now().getTime() + 30 * DAY_MS;
      const requests = Array.from({ length: G9_SCHEDULE_COUNT }, (_, i) =>
        request(i, new Date(base + i * 60_000), `Scheduling check ${i + 1}`),
      );
      const ids: string[] = [];
      for (const r of requests) ids.push(await notifications.schedule(r));

      const held = new Map((await ours()).map((n) => [n.reminderId, n]));
      expectThat(held.size === requests.length, `${held.size} of ${requests.length} held`);
      for (const r of requests) {
        const n = held.get(r.reminderId);
        expectThat(n, `${r.reminderId} not held`);
        expectThat(n.fireAt === r.fireAt, `time read back as ${n.fireAt}, scheduled ${r.fireAt}`);
        expectThat(n.title === r.title && n.body === r.body, 'text read back differs');
      }

      for (const id of ids) await notifications.cancel(id);
      const left = (await ours()).length;
      expectThat(left === 0, `${left} still held after cancelling`);
      return `${requests.length} scheduled and read back with reminder ID, time, and text; all cancelled`;
    });

    await check('notification-delivered', 'G9', async () => {
      const exact = await notifications.exactAlarmsAllowed();
      const fireAt = new Date(now().getTime() + G9_FIRE_DELAY_MS);
      const id = await notifications.schedule(
        request(G9_SCHEDULE_COUNT, fireAt, 'Delivery check: this notification is expected'),
      );
      // A delivered one-off notification is no longer held as scheduled.
      while ((await ours()).some((n) => n.id === id)) {
        const late = now().getTime() - fireAt.getTime();
        expectThat(late < G9_DELIVERY_LIMIT_MS, `not delivered ${Math.round(late / 1000)} s late`);
        await sleep(POLL_MS);
      }
      const late = Math.max(0, now().getTime() - fireAt.getTime());
      const seconds = (late / 1000).toFixed(1);
      if (exact) {
        expectThat(
          late <= G9_EXACT_TOLERANCE_MS,
          `delivered ${seconds} s late although exact alarms are allowed`,
        );
      }
      return `delivered within ${seconds} s of its time (exact alarms ${exact ? 'allowed' : 'not allowed'})`;
    });
  } finally {
    try {
      await cancelOurs();
    } catch {
      // Cleanup is best effort.
    }
  }
}
