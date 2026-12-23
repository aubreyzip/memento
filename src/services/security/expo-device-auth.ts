import * as LocalAuthentication from 'expo-local-authentication';

import type { AuthResult, DeviceAuthPort } from '@/features/app-lock/ports';

const CANCELLED: readonly string[] = ['user_cancel', 'app_cancel', 'system_cancel'];

/** The Android biometric prompt, with the device credential as fallback (O-013, O-057). */
export function createExpoDeviceAuth(): DeviceAuthPort {
  return {
    async method() {
      const level = await LocalAuthentication.getEnrolledLevelAsync();
      if (level === LocalAuthentication.SecurityLevel.NONE) return 'none';
      return level === LocalAuthentication.SecurityLevel.SECRET ? 'credential' : 'biometric';
    },
    async authenticate(promptMessage): Promise<AuthResult> {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage,
        disableDeviceFallback: false,
      });
      if (result.success) return 'success';
      if (CANCELLED.includes(result.error)) return 'cancelled';
      return result.error === 'lockout' ? 'locked-out' : 'failed';
    },
  };
}
