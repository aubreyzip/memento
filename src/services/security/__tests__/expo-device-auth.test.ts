import * as LocalAuthentication from 'expo-local-authentication';

import type { createExpoDeviceAuth as Create } from '../expo-device-auth';

jest.mock('expo-local-authentication', () => ({
  SecurityLevel: { NONE: 0, SECRET: 1, BIOMETRIC_WEAK: 2, BIOMETRIC_STRONG: 3 },
  getEnrolledLevelAsync: jest.fn(),
  authenticateAsync: jest.fn(),
}));

// jest.setup.ts replaces this adapter with a fake for app tests.
const { createExpoDeviceAuth } = jest.requireActual<{ createExpoDeviceAuth: typeof Create }>(
  '../expo-device-auth',
);

describe('Expo Local Authentication adapter (O-013)', () => {
  it.each([
    [0, 'none'],
    [1, 'credential'],
    [2, 'biometric'],
    [3, 'biometric'],
  ] as const)('reads security level %s as "%s"', async (level, method) => {
    jest.mocked(LocalAuthentication.getEnrolledLevelAsync).mockResolvedValue(level);
    await expect(createExpoDeviceAuth().method()).resolves.toBe(method);
  });

  it.each([
    [{ success: true }, 'success'],
    [{ success: false, error: 'user_cancel' }, 'cancelled'],
    [{ success: false, error: 'app_cancel' }, 'cancelled'],
    [{ success: false, error: 'lockout' }, 'locked-out'],
    [{ success: false, error: 'not_available' }, 'failed'],
    [{ success: false, error: 'unknown' }, 'failed'],
  ] as const)(
    'reports %j as "%s", with the device credential allowed',
    async (result, expected) => {
      jest.mocked(LocalAuthentication.authenticateAsync).mockResolvedValue(result as never);
      await expect(createExpoDeviceAuth().authenticate('Unlock')).resolves.toBe(expected);
      expect(LocalAuthentication.authenticateAsync).toHaveBeenCalledWith({
        promptMessage: 'Unlock',
        disableDeviceFallback: false,
      });
    },
  );
});
