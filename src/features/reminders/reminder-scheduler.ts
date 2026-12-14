import { selectDue } from '@/domain/reminders';
import type { ReminderContentPreference } from '@/domain/settings';
import type { Translate } from '@/localization/i18n';
import type { ReminderRepository } from '@/repositories/reminder-repository';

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
 * Sync after startup, on return to the foreground (time zone, permission, or language may have
 * changed), and after any change to reminders, entries, or collections.
 */
export class ReminderScheduler {
  private running: Promise<void> | null = null;
  private again = false;
  private text: ReminderText | null = null;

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
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.loop();
    return this.running;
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
    const wanted = (await notifications.permission()) === 'granted' ? await this.wanted(text) : [];
    const plan = reconcile(wanted, held);

    for (const id of plan.cancel) await quietly(() => notifications.cancel(id));

    const scheduled = new Map(plan.keep);
    if (plan.schedule.length > 0) {
      await notifications.prepareChannel(text.t('reminders.channelName'));
      for (const request of plan.schedule) {
        await quietly(async () =>
          scheduled.set(request.reminderId, await notifications.schedule(request)),
        );
      }
    }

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

  private async wanted({ preference, t }: ReminderText): Promise<NotificationRequest[]> {
    const due = selectDue(await this.deps.reminders.listSchedulable(), this.deps.now());
    return due.map(({ reminder, entryTitle, fireAt }) => ({
      reminderId: reminder.id,
      entryId: reminder.entryId,
      fireAt,
      ...notificationContent(entryTitle, reminder.timing, preference, t),
    }));
  }
}

async function quietly(task: () => Promise<unknown>): Promise<void> {
  try {
    await task();
  } catch {
    // One failed notification must not stop the others; the next sync retries it.
  }
}
