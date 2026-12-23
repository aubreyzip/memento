import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert, AppState, BackHandler } from 'react-native';

import type { FakeDeviceAuth } from '../testing/fake-device-auth';

jest.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'en' }] }));

// One fake device storage for all app starts of a test, so settings survive a restart.
let mockStorage: { dependencies(): unknown };
jest.mock('../../../database/bootstrap/start-database', () => {
  const { openEncryptedDatabase } = jest.requireActual(
    '../../../database/bootstrap/open-encrypted-database',
  );
  return { startDatabase: () => openEncryptedDatabase(mockStorage.dependencies()) };
});

jest.mock('../../../services/ids/random-uuid', () => ({
  randomUUID: () => jest.requireActual('node:crypto').randomUUID(),
}));

const mockDismissPickers = jest.fn();
jest.mock('../../../services/pickers/pick-date-time', () => ({
  pickDateTime: jest.fn(),
  dismissDateTimePickers: () => mockDismissPickers(),
}));

let mockAuth: FakeDeviceAuth;
jest.mock('../../../services/security/expo-device-auth', () => ({
  createExpoDeviceAuth: () => mockAuth,
}));

let appStateListeners: ((state: string) => void)[];
const goTo = (state: 'background' | 'active') =>
  act(async () => appStateListeners.forEach((listener) => listener(state)));

const lockToggle = () => screen.findByRole('switch', { name: 'Lock Memento' });
const locked = () => screen.queryByRole('header', { name: 'Memento is locked' });

async function turnOn() {
  await renderRouter('./src/app', { initialUrl: '/settings' });
  await fireEvent(await lockToggle(), 'valueChange', true);
  await screen.findByRole('button', { name: 'Lock now' });
}

describe('app lock screens (O-013)', () => {
  beforeEach(() => {
    const { FakeEncryptedStorage } = jest.requireActual(
      '../../../database/testing/fake-encrypted-storage',
    );
    const fakes = jest.requireActual('../testing/fake-device-auth');
    mockStorage = new FakeEncryptedStorage();
    mockAuth = new fakes.FakeDeviceAuth();
    mockDismissPickers.mockClear();
    appStateListeners = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((type, listener) => {
      if (type === 'change') appStateListeners.push(listener as (state: string) => void);
      return {
        remove: () => {
          appStateListeners = appStateListeners.filter((item) => item !== listener);
        },
      };
    });
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  it('turns on in Settings, hides reminder content, and offers the auto-lock times', async () => {
    await turnOn();
    expect(screen.getByRole('switch', { name: 'Hide reminder content' }).props.value).toBe(true);
    expect(screen.getByRole('radio', { name: 'After 1 minute' })).toBeSelected();
    await fireEvent.press(screen.getByRole('radio', { name: 'Immediately' }));
    expect(screen.getByRole('radio', { name: 'Immediately' })).toBeSelected();
  });

  it('explains why it cannot be turned on without a screen lock', async () => {
    mockAuth.available = 'none';
    await renderRouter('./src/app', { initialUrl: '/settings' });
    await fireEvent(await lockToggle(), 'valueChange', true);
    expect(await screen.findByText(/This phone has no screen lock/)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Lock now' })).toBeNull();
  });

  it('Lock now covers the app; screens underneath cannot be reached; Unlock opens it', async () => {
    await turnOn();
    await fireEvent.press(screen.getByRole('button', { name: 'Lock now' }));

    expect(locked()).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Quick Add' })).toBeNull();
    expect(mockAuth.prompts).toEqual(['Turn on app lock']);

    mockAuth.results = ['locked-out'];
    await fireEvent.press(screen.getByRole('button', { name: 'Unlock' }));
    expect(await screen.findByText(/Too many attempts/)).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Unlock' }));
    await waitFor(() => expect(locked()).toBeNull());
    expect(screen.getByRole('button', { name: 'Quick Add' })).toBeOnTheScreen();
  });

  it('Back leaves the locked app', async () => {
    const add = jest.spyOn(BackHandler, 'addEventListener');
    const exit = jest.spyOn(BackHandler, 'exitApp').mockImplementation(() => {});
    await turnOn();
    await fireEvent.press(screen.getByRole('button', { name: 'Lock now' }));
    expect((add.mock.calls.at(-1)?.[1] as () => boolean)()).toBe(true);
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it('starts locked, asks at once, and shows nothing until unlocked', async () => {
    await turnOn();
    await screen.unmount();
    mockAuth.results = ['cancelled'];
    await renderRouter('./src/app', { initialUrl: '/' });
    await screen.findByRole('header', { name: 'Memento is locked' });
    expect(mockAuth.prompts.at(-1)).toBe('Unlock Memento');
    expect(screen.queryByRole('button', { name: 'Quick Add' })).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Unlock' }));
    expect(await screen.findByRole('button', { name: 'Quick Add' })).toBeOnTheScreen();
  });

  it('keeps an unsaved form, and closes a date picker, when it locks on return', async () => {
    await turnOn();
    await fireEvent.press(screen.getByRole('radio', { name: 'Immediately' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Quick Add' }));
    await fireEvent.changeText(await screen.findByLabelText('Title'), 'Synthetic draft');

    mockAuth.results = ['cancelled'];
    await goTo('background');
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    await goTo('active');
    expect(locked()).toBeOnTheScreen();
    expect(mockDismissPickers).toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Unlock' }));
    await waitFor(() => expect(locked()).toBeNull());
    expect(screen.getByDisplayValue('Synthetic draft')).toBeOnTheScreen();
  });

  it('says so when the screen lock was removed and app lock turned itself off', async () => {
    await turnOn();
    await screen.unmount();
    mockAuth.available = 'none';
    await renderRouter('./src/app', { initialUrl: '/settings' });
    expect((await lockToggle()).props.value).toBe(false);
    expect(jest.mocked(Alert.alert).mock.calls.at(-1)?.[0]).toBe('App lock is off');
  });
});
