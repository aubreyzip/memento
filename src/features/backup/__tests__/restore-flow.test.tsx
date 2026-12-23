import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert } from 'react-native';

import type { FakeEncryptedStorage } from '@/database/testing/fake-encrypted-storage';

import type { createFakeBackupPorts } from '../testing/fake-backup';
import {
  backupBytes,
  createSamplePhone,
  fillSamplePhone,
  SAMPLE_PASS,
} from '../testing/sample-phone';

jest.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'en' }] }));

// The real layout runs the encrypted startup; tests use the fake device storage instead.
let mockStorage: FakeEncryptedStorage;
jest.mock('../../../database/bootstrap/start-database', () => {
  const { openEncryptedDatabase } = jest.requireActual(
    '../../../database/bootstrap/open-encrypted-database',
  );
  return { startDatabase: () => openEncryptedDatabase(mockStorage.dependencies()) };
});

let mockPorts: ReturnType<typeof createFakeBackupPorts>;
jest.mock('../../../services/backup/device-backup', () => ({
  createDeviceBackupPorts: () => mockPorts,
  openStagingDatabase: () => jest.requireActual('../testing/sample-phone').openMemoryDatabase(),
}));

jest.mock('../../../services/media/device-media', () => {
  const { createFakeMediaPorts } = jest.requireActual('../../photos/testing/fake-media');
  return { createDeviceMediaPorts: () => createFakeMediaPorts().ports };
});

jest.mock('../../../services/ids/random-uuid', () => ({
  randomUUID: () => jest.requireActual('node:crypto').randomUUID(),
}));

const press = async (name: string) => fireEvent.press(await screen.findByRole('button', { name }));

async function enterPassword(passphrase: string) {
  await fireEvent.changeText(await screen.findByLabelText('Backup password'), passphrase);
  await press('Open backup');
}

describe('restore screen (UC-15)', () => {
  let backup: Uint8Array;
  let alert: jest.SpyInstance;

  beforeAll(async () => {
    const phone = await createSamplePhone();
    await fillSamplePhone(phone, 'Synthetic flat');
    // The restored language shows that the app starts again with the restored settings.
    await phone.settings.set('language', 'tr');
    backup = await backupBytes(phone);
    phone.db.close();
  });
  beforeEach(() => {
    const { FakeEncryptedStorage: Storage } = jest.requireActual(
      '../../../database/testing/fake-encrypted-storage',
    );
    mockStorage = new Storage();
    mockPorts = jest.requireActual('../testing/fake-backup').createFakeBackupPorts();
    mockPorts.files.picked = backup;
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  it('previews, asks for confirmation, and starts again on the restored data', async () => {
    await renderRouter('./src/app', { initialUrl: '/settings' });
    await press('Restore a backup');
    await press('Choose a backup file');
    expect(await screen.findByText('My backup.memento')).toBeOnTheScreen();

    await enterPassword('not the password');
    expect(await screen.findByText(/^The backup did not open\./)).toBeOnTheScreen();
    await enterPassword(SAMPLE_PASS);
    expect(
      await screen.findByRole('header', { name: 'This backup can be restored' }),
    ).toBeOnTheScreen();
    expect(screen.getByText('Collections: 1 · Entries: 2 · Photos: 2')).toBeOnTheScreen();

    await press('Restore this backup');
    const [title, , buttons] = alert.mock.calls[0];
    expect(title).toBe('Replace everything on this phone?');
    expect(await mockStorage.file!.db.all('SELECT id FROM entries')).toEqual([]);
    await act(async () => buttons[1].onPress());

    expect(
      await screen.findByRole('header', { name: 'Yedeğiniz geri yüklendi' }),
    ).toBeOnTheScreen();
    expect(await mockStorage.file!.db.all('SELECT id FROM entries')).toHaveLength(2);
    await press("Memento'yu aç");
    expect(await screen.findByText('Synthetic flat entry')).toBeOnTheScreen();
    await waitFor(() => expect(screen).toHavePathname('/'));
    // The temporary copy is gone and no file is left open.
    expect(mockPorts.files.files.size).toBe(0);
    expect(mockPorts.files.openHandles).toBe(0);
  });

  it('says so when the chosen file is not a backup', async () => {
    mockPorts.files.picked = new Uint8Array(100);
    await renderRouter('./src/app', { initialUrl: '/restore' });
    await press('Choose a backup file');
    expect(await screen.findByText(/is not a Memento backup/)).toBeOnTheScreen();
  });

  it('changes nothing when the confirmation is cancelled', async () => {
    await renderRouter('./src/app', { initialUrl: '/restore' });
    await press('Choose a backup file');
    await enterPassword(SAMPLE_PASS);
    await press('Restore this backup');
    expect(alert.mock.calls[0][2][0]).toMatchObject({ text: 'Cancel', style: 'cancel' });
    expect(screen.getByRole('button', { name: 'Restore this backup' })).toBeOnTheScreen();
    expect(await mockStorage.file!.db.all('SELECT id FROM entries')).toEqual([]);
  });

  it('opens from the recovery screen and keeps the unreadable data (O-019)', async () => {
    mockStorage.createEmptyFile();
    mockStorage.file!.hasData = true;
    mockStorage.file!.boundKey = 'a'.repeat(64);
    await renderRouter('./src/app', { initialUrl: '/' });
    await press('Restore from a backup');
    await press('Choose a backup file');
    expect(await screen.findByText('My backup.memento')).toBeOnTheScreen();
    expect(mockStorage.quarantined).toHaveLength(1);
  });
});
