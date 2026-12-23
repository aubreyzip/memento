import * as Notifications from 'expo-notifications';

jest.mock('expo-notifications', () => ({
  AndroidImportance: { HIGH: 4 },
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn(),
}));

// jest.setup.ts replaces the port with the fake for app tests; this tests the real one.
const { createExpoNotificationPort } = jest.requireActual<
  typeof import('../expo-notification-port')
>('../expo-notification-port');

const permissionFor = (status: string, canAskAgain: boolean) => {
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({
    status,
    canAskAgain,
    granted: status === 'granted',
  } as Awaited<ReturnType<typeof Notifications.getPermissionsAsync>>);
  return createExpoNotificationPort().permission();
};

describe('notification permission (O-069)', () => {
  it('is undecided on a new Android 13+ install, which Expo reports as denied', async () => {
    expect(await permissionFor('denied', true)).toBe('undetermined');
  });

  it('is denied once Android no longer shows its prompt', async () => {
    expect(await permissionFor('denied', false)).toBe('denied');
  });

  it('passes the other states through', async () => {
    expect(await permissionFor('granted', true)).toBe('granted');
    expect(await permissionFor('undetermined', true)).toBe('undetermined');
  });
});
