import { selectDue, selectPassed, type DueReminder } from '@/domain/reminders';
import type { ReminderContentPreference } from '@/domain/settings';
import type { Translate } from '@/localization/i18n';
import type { ReminderRepository, ReminderWithSchedule } from '@/repositories/reminder-repository';

import { notificationContent } from './notification-content';
import type { NotificationPort, NotificationRequest } from './ports';
import { reconcile } from './reconcile';

export type ReminderSchedulerDeps = {
  reminders: Pick<
    ReminderRepository,
    'listSchedulable' | 'listWithNotification' | 'setNotificationId'
  >;
  notifications: NotificationPort;
  now: () => Date;
};

/** What notification text uses: the content setting (O-070) and the app language. */
export type ReminderText = { preference: ReminderContentPreference; t: Translate };

/**
 * Keeps the OS notification schedule in line with the reminder rows (FR-081, FR-083, FR-084,
 * SDD §11). The database is the source of truth: each sync schedules the nearest due reminders
 * (`selectDue`), cancels every other notification this app holds, and records which
 * notification belongs to which reminder. Without notification permission nothing is scheduled
 * and the reminders stay in the app (FR-082).
 *
 * The OS module lists what it was asked to schedule, not the alarms Android still holds. Android
 * drops them when the app is force-stopped or loses exact-alarm access (which also stops the
 * app), and an alarm set without that access stays inexact. So the first sync of each app start,
 * and the first after exact-alarm access changes, sets every alarm again. Only notifications that
 * are due but not delivered yet are left alone: their time has passed, so they cannot be set again.
 *
 * Sync after startup, on return to the foreground (time zone, permission, or language may have
 * changed), and after any change to reminders, entries, or collections.
 */
export class ReminderScheduler {
  private running: Promise<void> | null = null;
  private again = false;
  private stopped = false;
  private text: ReminderText | null = null;
  /** Exact-alarm access when every alarm was last set; null until this app start has done so. */
  private alarmsSetWithExact: boolean | null = null;

  constructor(private readonly deps: ReminderSchedulerDeps) {}

  /**
   * Sets the notification text settings and syncs, since held notifications may now read
   * differently. Nothing is synced before the first call: the language is not known yet.
   */
  setText(text: ReminderText): void {
    this.text = text;
    this.requestSync();
  }

  /** Brings the OS schedule in line. Calls during a sync run it once more afterwards. */
  sync(): Promise<void> {
    if (this.stopped) return Promise.resolve();
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.loop();
    return this.running;
  }

  /** Ends syncing for good and waits for a running sync, before all data is deleted (O-033). */
  async stop(): Promise<void> {
    this.stopped = true;
    this.again = false;
    await this.running?.catch(() => {});
  }

  /** `sync` without waiting; a failure is retried by the next sync. */
  requestSync(): void {
    this.sync().catch(() => {
      // Holds no user content; the next startup or foreground sync tries again.
    });
  }

  /**
   * Runs syncs until none was requested during the last one. `running` is cleared in the same
   * step that decides to stop; clearing it later would drop a request made in between.
   */
  private async loop(): Promise<void> {
    try {
      do {
        this.again = false;
        await this.syncOnce();
      } while (this.again);
    } finally {
      this.running = null;
    }
  }

  private async syncOnce(): Promise<void> {
    const { text } = this;
    if (text === null) return;
    const { reminders, notifications } = this.deps;
    const held = await notifications.listScheduled();
    const { wanted, passed } =
      (await notifications.permission()) === 'granted'
        ? await this.requests(text)
        : { wanted: [], passed: [] };
    const exact = await notifications.exactAlarmsAllowed();
    const plan = reconcile(wanted, passed, held);
    if (exact !== this.alarmsSetWithExact) {
      // Set every alarm again, also those that match.
      plan.cancel.push(...plan.keep.values());
      plan.keep.clear();
      plan.schedule = wanted;
    }

    for (const id of plan.cancel) await quietly(() => notifications.cancel(id));

    // A repeating reminder can have one waiting and its next one scheduled; the next is recorded.
    const scheduled = new Map([...plan.waiting, ...plan.keep]);
    if (plan.schedule.length > 0) {
      await notifications.prepareChannel(text.t('reminders.channelName'));
      for (const request of plan.schedule) {
        await quietly(async () =>
          scheduled.set(request.reminderId, await notifications.schedule(request)),
        );
      }
    }
    this.alarmsSetWithExact = exact;

    // Bookkeeping: which reminder holds which OS notification.
    const recorded = new Map(
      (await reminders.listWithNotification()).map((r) => [r.id, r.notificationId]),
    );
    for (const id of recorded.keys()) {
      if (!scheduled.has(id)) await reminders.setNotificationId(id, null);
    }
    for (const [id, notificationId] of scheduled) {
      if (recorded.get(id) !== notificationId)
        await reminders.setNotificationId(id, notificationId);
    }
  }

  /** The notifications to hold for coming reminders, and those of reminders already due. */
  private async requests({ preference, t }: ReminderText) {
    const items = await this.deps.reminders.listSchedulable();
    const now = this.deps.now();
    const toRequest = (due: DueReminder<ReminderWithSchedule>): NotificationRequest => ({
      reminderId: due.reminder.id,
      entryId: due.reminder.entryId,
      fireAt: due.fireAt,
      ...notificationContent(due.entryTitle, due.reminder.timing, preference, t),
    });
    return {
      wanted: selectDue(items, now).map(toRequest),
      passed: selectPassed(items, now).map(toRequest),
    };
  }
}

async function quietly(task: () => Promise<unknown>): Promise<void> {
  try {
    await task();
  } catch {
    // One failed notification must not stop the others; the next sync retries it.
  }
}
