import { mustLock } from '@/domain/app-lock';
import type { SettingController } from '@/features/settings/setting-controller';

import type { AuthResult, DeviceAuthPort, ScreenProtectionPort } from './ports';

export type AppLockDeps = {
  setting: SettingController<'appLock'>;
  autoLock: SettingController<'autoLock'>;
  reminderContent: SettingController<'reminderContent'>;
  auth: DeviceAuthPort;
  screen: ScreenProtectionPort;
  now: () => number;
};

export type AppLockState = {
  /**
   * `covered` hides the content while the app is out of sight, before it is known whether it was
   * away long enough to lock.
   */
  phase: 'open' | 'covered' | 'locked';
  /** Show the system prompt without waiting for a tap; not after "Lock now". */
  promptWanted: boolean;
  /** Why the last attempt to unlock did not work. A cancelled prompt needs no message. */
  problem: 'locked-out' | 'failed' | null;
  /** The device's screen lock was removed, so app lock turned itself off (O-013). */
  turnedOff: boolean;
};

/** `no-screen-lock`: the device has nothing to unlock with, so app lock cannot be turned on. */
export type ChangeResult = AuthResult | 'no-screen-lock';

/**
 * App lock (O-013, FR-090 to FR-092): a gate in front of the screens. It does not protect the
 * database, whose key never depends on it (O-019), so losing a fingerprint or the screen lock
 * never costs the user their data.
 */
export class AppLock {
  private state: AppLockState = {
    phase: 'open',
    promptWanted: false,
    problem: null,
    turnedOff: false,
  };
  private readonly listeners = new Set<() => void>();
  private authenticating = false;
  /** When the app went out of sight, while it is. */
  private leftAt: number | null = null;
  /** The system prompt itself can put the app out of sight; coming back from it is no return. */
  private leftDuringPrompt = false;

  constructor(private readonly deps: AppLockDeps) {}

  getState = (): AppLockState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private get enabled() {
    return this.deps.setting.getValue() === 'on';
  }

  /** Call once at app start, after the settings are loaded and before the first screen. */
  start(): void {
    if (this.enabled) this.update({ phase: 'locked', promptWanted: true });
    this.protectScreen();
  }

  /**
   * Turns app lock on once the user has proved they can unlock it. Notifications then hide entry
   * content (O-030, O-070); the user can turn that off again.
   */
  async enable(promptMessage: string): Promise<ChangeResult> {
    if ((await this.method()) === 'none') return 'no-screen-lock';
    const result = await this.authenticate(promptMessage);
    if (result !== 'success') return result;
    await this.deps.setting.setValue('on');
    this.protectScreen();
    // App lock is on either way; the setting stays visible in Settings.
    await this.deps.reminderContent.setValue('hidden').catch(() => {});
    return result;
  }

  async disable(promptMessage: string): Promise<ChangeResult> {
    // Without a screen lock there is nothing to ask for, and the lock could not be opened.
    const result =
      (await this.method()) === 'none' ? 'success' : await this.authenticate(promptMessage);
    if (result === 'success') await this.turnOff();
    return result;
  }

  /** Locks right away, when app lock is on. */
  lockNow(): void {
    if (this.enabled) this.update({ phase: 'locked', promptWanted: false, problem: null });
  }

  async unlock(promptMessage: string): Promise<void> {
    if (this.state.phase !== 'locked' || this.authenticating) return;
    this.update({ promptWanted: false, problem: null });
    if ((await this.method()) === 'none') {
      // Never lock the user out: the screen lock that opened this is gone (O-013).
      this.update({ phase: 'open', turnedOff: true });
      await this.turnOff().catch(() => {});
      return;
    }
    const result = await this.authenticate(promptMessage);
    if (result === 'success') this.update({ phase: 'open' });
    else if (result !== 'cancelled') this.update({ problem: result });
  }

  /** The user has read that app lock turned itself off. */
  acknowledgeTurnedOff(): void {
    this.update({ turnedOff: false });
  }

  onBackground(): void {
    this.leftAt = this.deps.now();
    this.leftDuringPrompt = this.authenticating;
    if (!this.authenticating) this.cover();
  }

  onForeground(): void {
    const { leftAt, leftDuringPrompt } = this;
    this.leftAt = null;
    this.leftDuringPrompt = false;
    // The window may be a new one, or the first attempt may have come too early.
    this.protectScreen();
    if (leftAt === null) return;
    if (this.state.phase === 'covered') {
      const lock = mustLock(this.deps.autoLock.getValue(), leftAt, this.deps.now());
      this.update(lock ? { phase: 'locked', promptWanted: true } : { phase: 'open' });
    } else if (this.state.phase === 'locked' && !leftDuringPrompt) {
      this.update({ promptWanted: true });
    }
  }

  private cover(): void {
    if (this.enabled && this.state.phase === 'open') this.update({ phase: 'covered' });
  }

  /** `none` only when the device says so; if it cannot answer, the prompt decides. */
  private async method() {
    try {
      return await this.deps.auth.method();
    } catch {
      return 'credential';
    }
  }

  private async authenticate(promptMessage: string): Promise<AuthResult> {
    if (this.authenticating) return 'cancelled';
    this.authenticating = true;
    let result: AuthResult = 'failed';
    try {
      result = await this.deps.auth.authenticate(promptMessage);
    } catch {
      // Stays locked; the user can try again.
    } finally {
      this.authenticating = false;
    }
    if (result === 'success') {
      // Proved just now, so time away during the prompt does not count.
      this.leftAt = null;
      this.leftDuringPrompt = false;
    } else if (this.leftAt !== null) {
      // The user left the app from the prompt.
      this.cover();
    }
    return result;
  }

  private async turnOff(): Promise<void> {
    await this.deps.setting.setValue('off');
    this.protectScreen();
  }

  private protectScreen(): void {
    // Best effort: tried again on each return to the app.
    this.deps.screen.setProtected(this.enabled).catch(() => {});
  }

  private update(change: Partial<AppLockState>): void {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((listener) => listener());
  }
}
