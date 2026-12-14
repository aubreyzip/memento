import { FakeNotifications } from '@/features/reminders/testing/fake-notifications';

import type { DeviceCheckResult } from '../run-device-checks';
import {
  G9_DELIVERY_LIMIT_MS,
  G9_SCHEDULE_COUNT,
  runNotificationChecks,
} from '../notification-checks';

/** Runs the G9 checks against the fake OS schedule, on a clock that `sleep` advances. */
async function run(
  notifications: FakeNotifications,
  options: { deliveryDelayMs?: number | null } = {},
) {
  const { deliveryDelayMs = 0 } = options;
  let clock = Date.parse('2026-12-14T10:00:00.000Z');
  const now = () => new Date(clock);
  const sleep = async (ms: number) => {
    clock += ms;
    // The OS delivers `deliveryDelayMs` after the time; null never delivers.
    if (deliveryDelayMs !== null) notifications.deliverDue(new Date(clock - deliveryDelayMs));
  };
  const results: DeviceCheckResult[] = [];
  const check = async (id: string, gate: string, task: () => Promise<string | void>) => {
    try {
      results.push({ id, gate, ok: true, detail: (await task()) ?? '' });
      return true;
    } catch (error) {
      results.push({ id, gate, ok: false, detail: (error as Error).message });
      return false;
    }
  };
  await runNotificationChecks(check, notifications, now, sleep);
  return results;
}

const summary = (results: DeviceCheckResult[]) => results.map((r) => [r.id, r.ok]);

describe('G9 notification checks', () => {
  it('passes on a device that schedules, reads back, and delivers on time', async () => {
    const notifications = new FakeNotifications();

    const results = await run(notifications, { deliveryDelayMs: 1_000 });

    expect(summary(results)).toEqual([
      ['notification-permission', true],
      ['exact-alarm-access', true],
      ['notification-schedule-count', true],
      ['notification-delivered', true],
    ]);
    expect(results[2].detail).toContain(`${G9_SCHEDULE_COUNT} scheduled`);
    expect(results[3].detail).toContain('exact alarms allowed');
    expect(notifications.held.size).toBe(0);
  });

  it('asks for notification permission, and stops when it is refused', async () => {
    const granted = new FakeNotifications();
    granted.permissionState = 'undetermined';
    expect((await run(granted))[0]).toMatchObject({ ok: true });

    const refused = new FakeNotifications();
    refused.permissionState = 'undetermined';
    refused.grantOnRequest = false;
    const results = await run(refused);
    expect(summary(results)).toEqual([['notification-permission', false]]);
    expect(results[0].detail).toContain('permission denied');
  });

  it('opens the exact-alarm screen, and fails when access is still denied (O-069)', async () => {
    const granted = new FakeNotifications();
    granted.exactAllowed = false;
    const ok = await run(granted);
    expect(ok[1]).toMatchObject({ id: 'exact-alarm-access', ok: true });
    expect(granted.exactRequests).toBe(1);

    const denied = new FakeNotifications();
    denied.exactAllowed = false;
    denied.grantExactOnRequest = false;
    const results = await run(denied, { deliveryDelayMs: 30_000 });
    expect(results[1]).toMatchObject({ id: 'exact-alarm-access', ok: false });
    // Without exact alarms a late delivery is expected, and reported, not failed.
    expect(results[3]).toMatchObject({ id: 'notification-delivered', ok: true });
    expect(results[3].detail).toContain('exact alarms not allowed');
  });

  it('fails when a notification does not read back as scheduled', async () => {
    const notifications = new FakeNotifications();
    const listScheduled = notifications.listScheduled.bind(notifications);
    notifications.listScheduled = async () =>
      (await listScheduled()).map((n) => ({ ...n, fireAt: null }));

    const results = await run(notifications);

    expect(results[2]).toMatchObject({ id: 'notification-schedule-count', ok: false });
    expect(results[2].detail).toContain('time read back as null');
  });

  it('fails when an exact alarm is late, or nothing is delivered', async () => {
    const late = await run(new FakeNotifications(), { deliveryDelayMs: 20_000 });
    expect(late[3]).toMatchObject({ id: 'notification-delivered', ok: false });
    expect(late[3].detail).toContain('although exact alarms are allowed');

    const never = await run(new FakeNotifications(), { deliveryDelayMs: null });
    expect(never[3]).toMatchObject({ id: 'notification-delivered', ok: false });
    expect(never[3].detail).toContain(`${G9_DELIVERY_LIMIT_MS / 1000} s late`);
  });

  it("never cancels the app's own notifications, and removes leftovers of its own", async () => {
    const notifications = new FakeNotifications();
    const fireAt = new Date(Date.parse('2027-01-01T09:00:00.000Z')).toISOString();
    const appId = await notifications.schedule({
      reminderId: '5b0c3f7e-1d2a-4c3b-9e8f-7a6b5c4d3e2f',
      entryId: '0c1d2e3f-4a5b-4c6d-8e7f-8091a2b3c4d5',
      fireAt,
      title: 'App reminder',
      body: null,
    });
    await notifications.schedule({
      reminderId: 'device-check-leftover',
      entryId: 'device-check-entry',
      fireAt,
      title: 'Memento device check',
      body: null,
    });

    const results = await run(notifications);

    expect(results.every((r) => r.ok)).toBe(true);
    expect([...notifications.held.keys()]).toEqual([appId]);
  });
});
