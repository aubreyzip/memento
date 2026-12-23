import { AUTO_LOCK_DELAYS, AUTO_LOCK_PREFERENCES, mustLock } from '@/domain/app-lock';
import { SettingController } from '@/features/settings/setting-controller';
import { InMemorySettingsRepository } from '@/repositories/in-memory-settings-repository';

import { AppLock } from '../app-lock';
import type { AuthResult } from '../ports';
import { FakeDeviceAuth, FakeScreenProtection } from '../testing/fake-device-auth';

const MINUTE = 60_000;

/** An app start: settings read from `repository`, then `start()`. */
async function startApp(
  repository = new InMemorySettingsRepository(),
  auth = new FakeDeviceAuth(),
) {
  const clock = { now: 1_000_000 };
  const setting = new SettingController('appLock', repository);
  const autoLock = new SettingController('autoLock', repository);
  const reminderContent = new SettingController('reminderContent', repository);
  await Promise.all([setting.load(), autoLock.load(), reminderContent.load()]);
  const protection = new FakeScreenProtection();
  const lock = new AppLock({
    setting,
    autoLock,
    reminderContent,
    auth,
    screen: protection,
    now: () => clock.now,
  });
  lock.start();
  return { lock, clock, auth, protection, setting, autoLock, reminderContent, repository };
}

/** An app with app lock on, unlocked. */
async function startEnabled() {
  const app = await startApp();
  await app.lock.enable('on');
  app.auth.prompts.length = 0;
  return app;
}

const phase = (app: { lock: AppLock }) => app.lock.getState().phase;

function deferred() {
  let resolve!: (result: AuthResult) => void;
  const promise = new Promise<AuthResult>((done) => (resolve = done));
  return { promise, resolve };
}

/** Lets pending promise callbacks run. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

describe('app lock (O-013, FR-090 to FR-092)', () => {
  it('is off by default: nothing locks and the screen is not protected', async () => {
    const app = await startApp();
    app.lock.lockNow();
    app.lock.onBackground();
    app.clock.now += 60 * MINUTE;
    app.lock.onForeground();
    expect(phase(app)).toBe('open');
    expect(app.protection.isProtected).toBe(false);
  });

  it('turns on after a successful prompt, protects the screen, and hides reminder content', async () => {
    const app = await startApp();
    await expect(app.lock.enable('Turn on')).resolves.toBe('success');
    expect(app.auth.prompts).toEqual(['Turn on']);
    expect(app.setting.getValue()).toBe('on');
    expect(app.protection.isProtected).toBe(true);
    expect(app.reminderContent.getValue()).toBe('hidden');
    expect(phase(app)).toBe('open');
  });

  it.each(['cancelled', 'locked-out', 'failed'] as const)(
    'stays off when the prompt ends with "%s"',
    async (result) => {
      const app = await startApp();
      app.auth.results = [result];
      await expect(app.lock.enable('on')).resolves.toBe(result);
      expect(app.setting.getValue()).toBe('off');
      expect(app.reminderContent.getValue()).toBe('shown');
    },
  );

  it('cannot be turned on without a device screen lock', async () => {
    const app = await startApp();
    app.auth.available = 'none';
    await expect(app.lock.enable('on')).resolves.toBe('no-screen-lock');
    expect(app.auth.prompts).toEqual([]);
    expect(app.setting.getValue()).toBe('off');
  });

  it('needs the prompt to turn off', async () => {
    const app = await startEnabled();
    app.auth.results = ['cancelled'];
    await app.lock.disable('off');
    expect(app.setting.getValue()).toBe('on');
    await app.lock.disable('off');
    expect(app.setting.getValue()).toBe('off');
    expect(app.protection.isProtected).toBe(false);
  });

  it('is locked and asks at the next app start', async () => {
    const { repository } = await startEnabled();
    const app = await startApp(repository);
    expect(app.lock.getState()).toMatchObject({ phase: 'locked', promptWanted: true });
    expect(app.protection.isProtected).toBe(true);
    await app.lock.unlock('Unlock');
    expect(phase(app)).toBe('open');
  });

  it('locks by hand without asking at once', async () => {
    const app = await startEnabled();
    app.lock.lockNow();
    expect(app.lock.getState()).toMatchObject({ phase: 'locked', promptWanted: false });
  });

  it.each([
    ['cancelled', null],
    ['locked-out', 'locked-out'],
    ['failed', 'failed'],
  ] as const)('stays locked after "%s"', async (result, problem) => {
    const app = await startEnabled();
    app.lock.lockNow();
    app.auth.results = [result];
    await app.lock.unlock('Unlock');
    expect(app.lock.getState()).toMatchObject({ phase: 'locked', problem });
    await app.lock.unlock('Unlock');
    expect(app.lock.getState()).toMatchObject({ phase: 'open', problem: null });
  });

  it('stays locked when the prompt or the device check throws', async () => {
    const app = await startEnabled();
    app.lock.lockNow();
    jest.spyOn(app.auth, 'method').mockRejectedValueOnce(new Error('native'));
    jest.spyOn(app.auth, 'authenticate').mockRejectedValueOnce(new Error('native'));
    await app.lock.unlock('Unlock');
    expect(app.lock.getState()).toMatchObject({ phase: 'locked', problem: 'failed' });
  });

  it('opens and turns itself off when the device screen lock was removed', async () => {
    const app = await startEnabled();
    app.lock.lockNow();
    app.auth.available = 'none';
    await app.lock.unlock('Unlock');
    expect(app.lock.getState()).toMatchObject({ phase: 'open', turnedOff: true });
    expect(app.setting.getValue()).toBe('off');
    expect(app.protection.isProtected).toBe(false);
  });

  it('shows one prompt at a time', async () => {
    const app = await startEnabled();
    app.lock.lockNow();
    const answer = deferred();
    app.auth.results = [answer.promise];
    const first = app.lock.unlock('Unlock');
    await app.lock.unlock('Unlock');
    answer.resolve('success');
    await first;
    expect(app.auth.prompts).toHaveLength(1);
    expect(phase(app)).toBe('open');
  });

  describe('auto-lock', () => {
    it.each(AUTO_LOCK_PREFERENCES)('locks "%s"', async (preference) => {
      const app = await startEnabled();
      await app.autoLock.setValue(preference);
      const delay = AUTO_LOCK_DELAYS[preference];
      if (delay > 0) {
        app.lock.onBackground();
        expect(phase(app)).toBe('covered');
        app.clock.now += delay - 1;
        app.lock.onForeground();
        expect(phase(app)).toBe('open');
      }
      app.lock.onBackground();
      app.clock.now += delay;
      app.lock.onForeground();
      expect(app.lock.getState()).toMatchObject({ phase: 'locked', promptWanted: true });
    });

    it('locks when the clock was set back', () => {
      expect(mustLock('after5Minutes', 1000, 999)).toBe(true);
    });

    it('stays locked, and asks again, after leaving the locked app', async () => {
      const app = await startEnabled();
      app.lock.lockNow();
      app.lock.onBackground();
      app.lock.onForeground();
      expect(app.lock.getState()).toMatchObject({ phase: 'locked', promptWanted: true });
    });

    it.each(['return first', 'result first'])(
      'does not lock again after a prompt that covered the app (%s)',
      async (order) => {
        const app = await startEnabled();
        await app.autoLock.setValue('immediately');
        app.lock.lockNow();
        const answer = deferred();
        app.auth.results = [answer.promise];
        const unlocking = app.lock.unlock('Unlock');
        await settle();
        app.lock.onBackground();
        if (order === 'return first') app.lock.onForeground();
        answer.resolve('success');
        await unlocking;
        if (order === 'result first') app.lock.onForeground();
        expect(phase(app)).toBe('open');
      },
    );

    it('does not ask again by itself after a cancelled prompt that covered the app', async () => {
      const app = await startEnabled();
      app.lock.lockNow();
      const answer = deferred();
      app.auth.results = [answer.promise];
      const unlocking = app.lock.unlock('Unlock');
      await settle();
      app.lock.onBackground();
      answer.resolve('cancelled');
      await unlocking;
      app.lock.onForeground();
      expect(app.lock.getState()).toMatchObject({ phase: 'locked', promptWanted: false });
    });

    it('locks after leaving the app from the prompt that turns app lock off', async () => {
      const app = await startEnabled();
      const answer = deferred();
      app.auth.results = [answer.promise];
      const disabling = app.lock.disable('off');
      await settle();
      app.lock.onBackground();
      answer.resolve('cancelled');
      await disabling;
      expect(phase(app)).toBe('covered');
      app.clock.now += MINUTE;
      app.lock.onForeground();
      expect(phase(app)).toBe('locked');
    });
  });
});
