/**
 * Expo Notifications needs its native module, which Jest does not have. App tests use the
 * in-memory fake instead; reminder scheduling itself is tested against the same fake.
 */
jest.mock('./src/services/notifications/expo-notification-port', () => {
  const { FakeNotifications } = jest.requireActual(
    './src/features/reminders/testing/fake-notifications',
  );
  return { createExpoNotificationPort: () => new FakeNotifications() };
});

/** The same for app lock: the system prompt and the secure window need native modules (O-013). */
jest.mock('./src/services/security/expo-device-auth', () => {
  const { FakeDeviceAuth } = jest.requireActual('./src/features/app-lock/testing/fake-device-auth');
  return { createExpoDeviceAuth: () => new FakeDeviceAuth() };
});
jest.mock('./src/services/security/expo-screen-protection', () => {
  const { FakeScreenProtection } = jest.requireActual(
    './src/features/app-lock/testing/fake-device-auth',
  );
  return { createExpoScreenProtection: () => new FakeScreenProtection() };
});
