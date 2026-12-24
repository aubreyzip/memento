import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert } from 'react-native';

import { FakeEncryptedStorage } from '@/database/testing/fake-encrypted-storage';
import { createFakeMediaPorts } from '@/features/photos/testing/fake-media';
import { FakeNotifications } from '@/features/reminders/testing/fake-notifications';

jest.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'en' }] }));

/** The phone: what is on it outlives a restart of the app. */
let mockStorage: FakeEncryptedStorage;
let mockMedia: ReturnType<typeof createFakeMediaPorts>;
let mockNotifications: FakeNotifications;
let mockPending: boolean;
/** Make one part of the deletion fail. */
let mockKeysLocked: boolean;

jest.mock('../../../services/data/device-data', () => ({
  deviceData: {
    isDeletionPending: async () => mockPending,
    setDeletionPending: async (pending: boolean) => {
      mockPending = pending;
    },
    hasQuarantinedDatabase: async () => mockStorage.quarantined.length > 0,
    deletions: [
      async () => {
        if (mockStorage.openConnections.size > 0) throw new Error('database is open');
        mockStorage.file = null;
        mockStorage.quarantined.length = 0;
      },
      async () => mockMedia.store.files.clear(),
      async () => mockNotifications.held.clear(),
      async () => {
        if (mockKeysLocked) throw new Error('locked');
        mockStorage.storedKey = null;
      },
    ],
  },
}));
jest.mock('../../../database/bootstrap/start-database', () => ({
  startDatabase: () => {
    const { startAfterDeletion } = jest.requireActual('../../../database/bootstrap/data-deletion');
    const { openEncryptedDatabase } = jest.requireActual(
      '../../../database/bootstrap/open-encrypted-database',
    );
    const { deviceData } = jest.requireMock('../../../services/data/device-data');
    return startAfterDeletion(deviceData, () =>
      openEncryptedDatabase({
        ...mockStorage.dependencies(jest.requireActual('node:crypto').randomBytes),
      }),
    );
  },
}));
jest.mock('../../../services/media/device-media', () => ({
  createDeviceMediaPorts: () => mockMedia.ports,
}));
jest.mock('../../../services/notifications/expo-notification-port', () => ({
  createExpoNotificationPort: () => mockNotifications,
}));

const START = 'Start using Memento';
const press = async (name: string) => fireEvent.press(await screen.findByRole('button', { name }));
const setting = (key: string) =>
  mockStorage.file!.db.get('SELECT value FROM app_settings WHERE key = ?', [key]);

describe('introduction and "Delete all data" (FR-001, FR-107, O-033)', () => {
  let alert: jest.SpyInstance;
  /** Presses the button at `index` (0: Cancel) in the newest dialog. */
  const answer = (index: number) => act(async () => alert.mock.lastCall[2][index].onPress?.());

  beforeEach(() => {
    mockStorage = new FakeEncryptedStorage();
    mockMedia = createFakeMediaPorts();
    mockNotifications = new FakeNotifications();
    mockPending = false;
    mockKeysLocked = false;
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  /** Opens the app past the introduction, with some data on the phone. */
  async function openDeleteScreen() {
    await renderRouter('./src/app', { initialUrl: '/' });
    await press(START);
    await screen.findByLabelText('Home');
    await mockStorage.file!.db.run(
      "INSERT INTO app_settings (key, value, updated_at) VALUES ('appearance', 'dark', '')",
    );
    mockMedia.store.files.set('media/a.enc', new Uint8Array(1));
    await fireEvent.press(screen.getByLabelText('Settings'));
    await press('Delete all data');
  }

  it('introduces the app, remembers that, and applies a language chosen there', async () => {
    await renderRouter('./src/app', { initialUrl: '/' });
    expect(await screen.findByRole('header', { name: 'Only on this phone' })).toBeOnTheScreen();
    expect(screen.getByText(/make a backup in Settings/)).toBeOnTheScreen();
    expect(screen.queryByLabelText('Home')).toBeNull();

    await fireEvent.press(screen.getByText('Türkçe'));
    await press("Memento'yu kullanmaya başla");
    expect(await screen.findByLabelText('Ana Sayfa')).toBeOnTheScreen();
    await waitFor(async () => expect(await setting('introduction')).toEqual({ value: 'seen' }));
  });

  it('changes nothing until the user confirms', async () => {
    await openDeleteScreen();
    const { file, storedKey } = mockStorage;
    await press('Delete everything');
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    expect(alert.mock.lastCall[0]).toBe('Delete everything?');
    await answer(0);
    expect(mockPending).toBe(false);
    expect(mockStorage).toMatchObject({ file, storedKey });
    expect(mockMedia.store.files.size).toBe(1);
  });

  it('deletes everything and starts again with the introduction', async () => {
    await openDeleteScreen();
    const { file, storedKey } = mockStorage;
    await press('Delete everything');
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    await answer(1);

    expect(await screen.findByRole('button', { name: START })).toBeOnTheScreen();
    expect(mockPending).toBe(false);
    expect(mockStorage.file).not.toBe(file);
    expect(mockStorage.storedKey).not.toBe(storedKey);
    expect(mockMedia.store.files.size).toBe(0);
    expect(await setting('appearance')).toBeUndefined();
    await press(START);
    expect(await screen.findByLabelText('Home')).toBeSelected();
  });

  it('asks separately before it deletes an older database that was kept', async () => {
    await openDeleteScreen();
    mockStorage.quarantined.push({ names: ['old'], file: mockStorage.file! });
    await press('Delete everything');
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    await answer(1);
    expect(alert.mock.lastCall[0]).toBe('Delete the older data too?');
    expect(mockPending).toBe(false);

    await answer(1);
    expect(await screen.findByRole('button', { name: START })).toBeOnTheScreen();
    expect(mockStorage.quarantined).toEqual([]);
  });

  it('says when the deletion is not finished, and finishes it on request', async () => {
    await openDeleteScreen();
    mockKeysLocked = true;
    await press('Delete everything');
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    await answer(1);
    expect(await screen.findByText(/could not finish deleting your data/)).toBeOnTheScreen();
    expect(mockPending).toBe(true);
    expect(mockStorage.file).toBeNull();

    mockKeysLocked = false;
    await press('Try again');
    expect(await screen.findByRole('button', { name: START })).toBeOnTheScreen();
    expect(mockPending).toBe(false);
  });
});
