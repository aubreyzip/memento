import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import type { createFakeBackupPorts } from '../testing/fake-backup';

jest.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'en' }] }));

// The real layout runs the encrypted startup; tests use the fake device storage instead.
jest.mock('../../../database/bootstrap/start-database', () => {
  const { FakeEncryptedStorage } = jest.requireActual(
    '../../../database/testing/fake-encrypted-storage',
  );
  const { openEncryptedDatabase } = jest.requireActual(
    '../../../database/bootstrap/open-encrypted-database',
  );
  return { startDatabase: () => openEncryptedDatabase(new FakeEncryptedStorage().dependencies()) };
});

// Real cryptography (Node) with files in memory and a scripted share sheet and folder picker.
let mockPorts: ReturnType<typeof createFakeBackupPorts>;
jest.mock('../../../services/backup/device-backup', () => ({
  createDeviceBackupPorts: () => {
    const { createFakeBackupPorts } = jest.requireActual('../testing/fake-backup');
    mockPorts = createFakeBackupPorts();
    return mockPorts;
  },
}));

const PASS = 'synthetic passphrase';
const PASSWORD = 'Backup password (at least 10 characters)';
const REPEAT = 'Repeat the password';

async function openBackupScreen() {
  await renderRouter('./src/app', { initialUrl: '/settings' });
  await fireEvent.press(await screen.findByRole('button', { name: 'Back up everything' }));
  await screen.findByLabelText(PASSWORD);
}

async function submit(passphrase: string, repeated = passphrase) {
  await fireEvent.changeText(screen.getByLabelText(PASSWORD), passphrase);
  await fireEvent.changeText(screen.getByLabelText(REPEAT), repeated);
  await fireEvent.press(screen.getByRole('button', { name: 'Create backup' }));
}

describe('backup screen (UC-14)', () => {
  it('refuses short and mismatched passwords without writing anything', async () => {
    await openBackupScreen();
    await submit('short');
    expect(await screen.findByText('Use 10 characters or more.')).toBeOnTheScreen();
    await submit(PASS, `${PASS}!`);
    expect(await screen.findByText('The two passwords are not the same.')).toBeOnTheScreen();
    expect(screen.queryByText('Use 10 characters or more.')).toBeNull();
    expect(mockPorts.files.files.size).toBe(0);
  });

  it('hides the password unless asked to show it', async () => {
    await openBackupScreen();
    expect(screen.getByLabelText(PASSWORD)).toHaveProp('secureTextEntry', true);
    await fireEvent(screen.getByLabelText('Show password'), 'valueChange', true);
    expect(screen.getByLabelText(PASSWORD)).toHaveProp('secureTextEntry', false);
    expect(screen.getByLabelText(PASSWORD)).toHaveProp('keyboardType', 'visible-password');
  });

  it('creates a backup, then saves it to a folder or shares it', async () => {
    await openBackupScreen();
    await submit(PASS);
    expect(
      await screen.findByRole('header', { name: 'Now put it somewhere safe' }),
    ).toBeOnTheScreen();
    expect(screen.getByText('Collections: 0 · Entries: 0 · Photos: 0')).toBeOnTheScreen();
    const [name] = [...mockPorts.files.files.keys()];

    mockPorts.files.folder = 'cancelled';
    await fireEvent.press(screen.getByRole('button', { name: 'Save to a folder' }));
    expect(screen.queryByText('Saved to the folder you chose.')).toBeNull();

    mockPorts.files.folder = 'fails';
    await fireEvent.press(await screen.findByRole('button', { name: 'Save to a folder' }));
    expect(
      await screen.findByText('The backup could not be saved there. Try another folder.'),
    ).toBeOnTheScreen();

    mockPorts.files.folder = 'picked';
    await fireEvent.press(screen.getByRole('button', { name: 'Save to a folder' }));
    expect(await screen.findByText('Saved to the folder you chose.')).toBeOnTheScreen();
    expect(mockPorts.files.saved.has(name)).toBe(true);

    await fireEvent.press(screen.getByRole('button', { name: 'Share' }));
    expect(mockPorts.files.shared).toEqual([name]);
  });

  it('says so when the backup cannot be created, and allows another try', async () => {
    await openBackupScreen();
    mockPorts.files.capacity = 10;
    await submit(PASS);
    expect(await screen.findByText(/^The backup could not be created\./)).toBeOnTheScreen();
    mockPorts.files.capacity = Infinity;
    await fireEvent.press(screen.getByRole('button', { name: 'Create backup' }));
    expect(
      await screen.findByRole('header', { name: 'Now put it somewhere safe' }),
    ).toBeOnTheScreen();
  });
});
