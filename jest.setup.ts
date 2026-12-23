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
