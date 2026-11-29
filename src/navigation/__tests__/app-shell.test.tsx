import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

// Device primary language: English.
jest.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'en' }] }));

// The real layout runs the encrypted startup; tests use the fake device storage instead.
jest.mock('../../database/bootstrap/start-database', () => {
  const { FakeEncryptedStorage } = jest.requireActual(
    '../../database/testing/fake-encrypted-storage',
  );
  const { openEncryptedDatabase } = jest.requireActual(
    '../../database/bootstrap/open-encrypted-database',
  );
  return { startDatabase: () => openEncryptedDatabase(new FakeEncryptedStorage().dependencies()) };
});

jest.mock('../../services/ids/random-uuid', () => ({
  randomUUID: () => jest.requireActual('node:crypto').randomUUID(),
}));

/** Renders the real route tree in src/app. */
async function renderApp(initialUrl = '/') {
  const result = await renderRouter('./src/app', { initialUrl });
  // Wait for the database startup and settings load before the app shell appears.
  await screen.findByLabelText('Home');
  return result;
}

const TAB_LABELS = ['Home', 'Collections', 'Search', 'Settings'];

describe('navigation shell (B-008)', () => {
  it('opens on Home with the four primary areas', async () => {
    await renderApp();

    expect(screen).toHavePathname('/');
    for (const label of TAB_LABELS) {
      expect(screen.getByLabelText(label)).toBeOnTheScreen();
    }
    expect(screen.getByText('Remember the little things.')).toBeOnTheScreen();
  });

  it.each([
    ['Collections', '/collections'],
    ['Search', '/search'],
    ['Settings', '/settings'],
    ['Home', '/'],
  ])('the %s tab navigates to %s', async (label, path) => {
    await renderApp(label === 'Home' ? '/settings' : '/');

    await fireEvent.press(screen.getByLabelText(label));

    expect(screen).toHavePathname(path);
    expect(screen.getByLabelText(label)).toBeSelected();
  });

  it('Settings contains the appearance, language, and currency settings', async () => {
    await renderApp('/settings');

    expect(screen.getByLabelText('Appearance')).toBeOnTheScreen();
    expect(screen.getByLabelText('Language')).toBeOnTheScreen();
    expect(screen.getByLabelText('Default currency')).toBeOnTheScreen();
  });

  it.each(['/', '/collections', '/search', '/settings'])(
    'Quick Add on %s opens the capture modal, and Cancel returns',
    async (path) => {
      await renderApp(path);

      await fireEvent.press(screen.getByRole('button', { name: 'Quick Add' }));
      expect(screen).toHavePathname('/capture');
      // The native stack renders the modal title natively, so it is not text in tests.
      expect(await screen.findByLabelText('Title')).toBeOnTheScreen();

      await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
      expect(screen).toHavePathname(path);
    },
  );

  it('switching to Türkçe relabels the navigation immediately (O-034)', async () => {
    await renderApp('/settings');

    await fireEvent.press(screen.getByRole('radio', { name: 'Türkçe' }));

    for (const label of ['Ana Sayfa', 'Koleksiyonlar', 'Ara', 'Ayarlar']) {
      expect(screen.getByLabelText(label)).toBeOnTheScreen();
    }
    expect(screen.getByRole('button', { name: 'Hızlı Ekle' })).toBeOnTheScreen();
  });
});

describe('Home (O-060)', () => {
  it('welcomes a first-time user with one obvious first step', async () => {
    await renderApp();

    expect(screen.getByRole('header', { name: 'Welcome to Memento' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Capture a thought' }));
    expect(screen).toHavePathname('/capture');
  });

  it('offers creating a collection from the welcome', async () => {
    await renderApp();
    await fireEvent.press(screen.getByRole('button', { name: 'Create a collection' }));
    expect(screen).toHavePathname('/collection/new');
  });

  it('shows the Inbox status and collection shortcuts once there is data', async () => {
    await renderApp('/collections');
    await fireEvent.press(screen.getByRole('button', { name: 'New collection' }));
    await fireEvent.changeText(await screen.findByLabelText('Name'), 'Synthetic Mum');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('header', { name: 'Synthetic Mum' });
    await act(() => router.navigate('/'));

    expect(await screen.findByRole('header', { name: 'Your collections' })).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: 'Welcome to Memento' })).toBeNull();
    expect(screen.getByText('Nothing to sort')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Synthetic Mum, Person' }));
    expect(screen).toHavePathname(expect.stringMatching(/^\/collection\/[0-9a-f-]{36}$/));
  });
});

describe('Search placeholder (O-060)', () => {
  it('explains that search comes later and offers a way forward', async () => {
    await renderApp('/search');

    expect(screen.getByRole('header', { name: 'Search is on its way' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Browse collections' }));
    expect(screen).toHavePathname('/collections');
  });
});
