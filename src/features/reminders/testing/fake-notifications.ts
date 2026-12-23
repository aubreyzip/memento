import type {
  NotificationPermission,
  NotificationPort,
  NotificationRequest,
  ScheduledNotification,
} from '../ports';

/** An in-memory OS notification schedule for tests. */
export class FakeNotifications implements NotificationPort {
  permissionState: NotificationPermission = 'granted';
  /** What `requestPermission` turns `undetermined` into. */
  grantOnRequest = true;
  exactAllowed = true;
  channelName: string | null = null;
  /** Make `schedule` fail for these reminder IDs. */
  failFor = new Set<string>();
  readonly held = new Map<string, ScheduledNotification & { entryId: string }>();
  /**
   * The alarms behind `held`, by OS ID. Expo keeps its own list of scheduled notifications, so
   * `held` can name a notification whose alarm is gone or inexact, and does not say so.
   */
  readonly alarms = new Map<string, 'exact' | 'inexact'>();
  private sequence = 0;

  async permission() {
    return this.permissionState;
  }

  async requestPermission() {
    if (this.permissionState === 'undetermined') {
      this.permissionState = this.grantOnRequest ? 'granted' : 'denied';
    }
    return this.permissionState;
  }

  async exactAlarmsAllowed() {
    return this.exactAllowed;
  }

  /** What the user chooses on the exact-alarm settings screen. */
  grantExactOnRequest = true;

  async requestExactAlarms() {
    this.exactRequests += 1;
    if (this.grantExactOnRequest) this.exactAllowed = true;
    return this.exactAllowed;
  }

  async prepareChannel(name: string) {
    this.channelName = name;
  }

  async schedule(request: NotificationRequest) {
    if (this.failFor.has(request.reminderId)) throw new Error('schedule failed');
    const id = `os-${++this.sequence}`;
    this.held.set(id, {
      id,
      reminderId: request.reminderId,
      entryId: request.entryId,
      fireAt: request.fireAt,
      title: request.title,
      body: request.body,
    });
    this.alarms.set(id, this.exactAllowed ? 'exact' : 'inexact');
    return id;
  }

  async cancel(id: string) {
    this.held.delete(id);
    this.alarms.delete(id);
  }

  /** Android drops every alarm of a force-stopped app; Expo's list stays. */
  forceStop() {
    this.alarms.clear();
  }

  /** Turning off "Alarms & reminders" stops the app and drops its exact alarms. */
  revokeExactAlarms() {
    this.exactAllowed = false;
    for (const [id, kind] of this.alarms) if (kind === 'exact') this.alarms.delete(id);
  }

  async listScheduled(): Promise<ScheduledNotification[]> {
    return [...this.held.values()].map(({ entryId: _entryId, ...notification }) => notification);
  }

  /** The entry of a notification tapped while the app was closed; reported once, like the OS. */
  launchedFrom: string | null = null;
  private readonly openListeners = new Set<(entryId: string) => void>();
  /** How many times the exact-alarm settings screen was opened. */
  exactRequests = 0;

  onOpen(listener: (entryId: string) => void) {
    this.openListeners.add(listener);
    if (this.launchedFrom !== null) {
      const entryId = this.launchedFrom;
      this.launchedFrom = null;
      listener(entryId);
    }
    return () => {
      this.openListeners.delete(listener);
    };
  }

  /** Simulates the user tapping a notification for `entryId`. */
  tap(entryId: string) {
    this.openListeners.forEach((listener) => listener(entryId));
  }

  /** Delivers what is due at `now`: like the OS, delivered notifications are no longer held. */
  deliverDue(now: Date) {
    for (const [id, n] of this.held) {
      if (n.fireAt === null || Date.parse(n.fireAt) > now.getTime()) continue;
      // Without its alarm a notification is never delivered, and stays in the list.
      if (this.alarms.delete(id)) this.held.delete(id);
    }
  }

  /** Held notifications as `[reminderId, fireAt, title, body]`, soonest first. */
  summary() {
    return [...this.held.values()]
      .sort((a, b) => (a.fireAt ?? '').localeCompare(b.fireAt ?? ''))
      .map((n) => [n.reminderId, n.fireAt, n.title, n.body]);
  }
}
