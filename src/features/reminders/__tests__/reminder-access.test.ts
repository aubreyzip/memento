import { askForReminderAccess } from '../reminder-access';
import { FakeNotifications } from '../testing/fake-notifications';

describe('asking for reminder access on the first save (O-069)', () => {
  it('asks for notifications, then explains and asks for exact alarms', async () => {
    const notifications = new FakeNotifications();
    notifications.permissionState = 'undetermined';
    notifications.exactAllowed = false;
    const explain = jest.fn(async () => true);

    await askForReminderAccess(notifications, explain);

    expect(notifications.permissionState).toBe('granted');
    expect(explain).toHaveBeenCalledTimes(1);
    expect(notifications.exactRequests).toBe(1);
    expect(notifications.exactAllowed).toBe(true);
  });

  it('does not open the exact-alarm screen when the user declines', async () => {
    const notifications = new FakeNotifications();
    notifications.permissionState = 'undetermined';
    notifications.exactAllowed = false;

    await askForReminderAccess(notifications, async () => false);

    expect(notifications.exactRequests).toBe(0);
  });

  it('skips exact alarms when they are allowed or notifications were refused', async () => {
    const allowed = new FakeNotifications();
    allowed.permissionState = 'undetermined';
    const explain = jest.fn(async () => true);
    await askForReminderAccess(allowed, explain);

    const refused = new FakeNotifications();
    refused.permissionState = 'undetermined';
    refused.grantOnRequest = false;
    refused.exactAllowed = false;
    await askForReminderAccess(refused, explain);

    expect(explain).not.toHaveBeenCalled();
    expect(refused.permissionState).toBe('denied');
  });

  it('asks nothing once notification permission was asked before', async () => {
    for (const state of ['granted', 'denied'] as const) {
      const notifications = new FakeNotifications();
      notifications.permissionState = state;
      notifications.exactAllowed = false;
      const explain = jest.fn(async () => true);

      await askForReminderAccess(notifications, explain);

      expect(explain).not.toHaveBeenCalled();
      expect(notifications.permissionState).toBe(state);
    }
  });

  it('never throws, since the reminder is already saved', async () => {
    const notifications = new FakeNotifications();
    notifications.permissionState = 'undetermined';
    notifications.requestPermission = () => Promise.reject(new Error('dialog failed'));

    await expect(askForReminderAccess(notifications, async () => true)).resolves.toBeUndefined();
  });
});
