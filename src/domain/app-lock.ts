/**
 * How long Memento may be out of sight before it locks (O-013), as stored code to milliseconds.
 * The one definition (O-056): validation, Settings, and tests read this table.
 */
export const AUTO_LOCK_DELAYS = {
  immediately: 0,
  after1Minute: 60_000,
  after5Minutes: 5 * 60_000,
} as const;
export type AutoLockPreference = keyof typeof AUTO_LOCK_DELAYS;
export const AUTO_LOCK_PREFERENCES = Object.keys(AUTO_LOCK_DELAYS) as AutoLockPreference[];

/**
 * Whether the app must lock on return, having been left at `leftAt`. A clock that was set back
 * meanwhile cannot show how long it was, so that locks too.
 */
export function mustLock(autoLock: AutoLockPreference, leftAt: number, now: number): boolean {
  const away = now - leftAt;
  return away < 0 || away >= AUTO_LOCK_DELAYS[autoLock];
}
