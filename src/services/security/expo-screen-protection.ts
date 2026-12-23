import { allowScreenCaptureAsync, preventScreenCaptureAsync } from 'expo-screen-capture';

import type { ScreenProtectionPort } from '@/features/app-lock/ports';

/** Android's secure window flag: a blank app-switcher preview, and no screenshots (O-013). */
export function createExpoScreenProtection(): ScreenProtectionPort {
  return {
    setProtected: (on) => (on ? preventScreenCaptureAsync() : allowScreenCaptureAsync()),
  };
}
