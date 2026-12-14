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

  async requestExactAlarms() {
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
    return id;
  }

  async cancel(id: string) {
    this.held.delete(id);
  }

  async listScheduled(): Promise<ScheduledNotification[]> {
    return [...this.held.values()].map(({ entryId: _entryId, ...notification }) => notification);
  }

  /** Held notifications as `[reminderId, fireAt, title, body]`, soonest first. */
  summary() {
    return [...this.held.values()]
      .sort((a, b) => (a.fireAt ?? '').localeCompare(b.fireAt ?? ''))
      .map((n) => [n.reminderId, n.fireAt, n.title, n.body]);
  }
}
