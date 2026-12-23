/**
 * What app lock needs from the device (O-013). On device these are Expo Local Authentication and
 * Expo ScreenCapture (`src/services/security`); tests use fakes.
 */

/** The strongest way the user can prove who they are; `none` without a screen lock. */
export type AuthMethod = 'biometric' | 'credential' | 'none';

export type AuthResult = 'success' | 'cancelled' | 'locked-out' | 'failed';

export interface DeviceAuthPort {
  method(): Promise<AuthMethod>;
  /** Shows the system prompt: biometrics, with the device PIN, pattern, or password as fallback. */
  authenticate(promptMessage: string): Promise<AuthResult>;
}

export interface ScreenProtectionPort {
  /** Hides the app in the app switcher; on Android this also blocks screenshots. */
  setProtected(on: boolean): Promise<void>;
}
