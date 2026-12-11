import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert } from 'react-native';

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

jest.mock('../../../services/ids/random-uuid', () => ({
  randomUUID: () => jest.requireActual('node:crypto').randomUUID(),
}));

async function renderApp() {
  await renderRouter('./src/app', { initialUrl: '/' });
  await screen.findByLabelText('Home');
}

/** Creates a collection from the Collections tab; leaves its screen open. */
async function createCollection(name: string) {
  await fireEvent.press(screen.getByLabelText('Collections'));
  await fireEvent.press(await screen.findByRole('button', { name: 'New collection' }));
  await fireEvent.changeText(await screen.findByLabelText('Name'), name);
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await screen.findByRole('header', { name });
}

/** Adds an entry with `title` in `category` from the open collection screen. */
async function addEntry(title: string, category: string) {
  await fireEvent.press(screen.getByRole('button', { name: 'New entry' }));
  await fireEvent.changeText(await screen.findByLabelText('Title'), title);
  await fireEvent.press(screen.getByRole('radio', { name: category }));
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await screen.findByRole('header', { name: title });
  await act(() => router.back());
}

async function goHome() {
  await act(() => router.back());
  await fireEvent.press(screen.getByLabelText('Home'));
}

describe('Home dashboard (FR-070, FR-076, O-067)', () => {
  beforeEach(() => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  it('explains what fills Home when every section is empty', async () => {
    await renderApp();

    expect(screen.getByText('Home fills in as you add things')).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: 'Needs attention' })).toBeNull();
    expect(screen.queryByRole('header', { name: 'Coming up' })).toBeNull();
  });

  it('shows an open task under Needs attention and Recently added, and hides empty sections', async () => {
    await renderApp();
    await createCollection('Synthetic Flat');
    await addEntry('Synthetic shelf', 'Tasks & Repairs');
    await addEntry('Synthetic recipe', 'General Notes');
    await goHome();

    expect(await screen.findByRole('header', { name: 'Needs attention' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Recently added' })).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: 'Coming up' })).toBeNull();
    expect(screen.queryByRole('header', { name: 'Pinned' })).toBeNull();
    expect(screen.queryByText('Home fills in as you add things')).toBeNull();
    // The task is pending and recent; the note is only recent.
    expect(screen.getAllByRole('button', { name: /^Synthetic shelf, / })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: /^Synthetic recipe, / })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /^See all/ })).toBeNull();

    await fireEvent.press(screen.getAllByRole('button', { name: /^Synthetic shelf, / })[0]);
    expect(await screen.findByRole('header', { name: 'Synthetic shelf' })).toBeOnTheScreen();
  });

  it('offers See all when a section has more than five entries', async () => {
    await renderApp();
    await createCollection('Synthetic Notes');
    for (let i = 1; i <= 6; i++) await addEntry(`Synthetic note ${i}`, 'General Notes');
    await goHome();

    expect(await screen.findByRole('header', { name: 'Recently added' })).toBeOnTheScreen();
    expect(screen.getAllByRole('button', { name: /^Synthetic note \d, / })).toHaveLength(5);
    await fireEvent.press(screen.getByRole('button', { name: 'See all: Recently added' }));

    expect(screen).toHavePathname('/home/recent');
    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: /^Synthetic note \d, / })).toHaveLength(6),
    );
  });

  it('shows a safe fallback for an unknown section', async () => {
    await renderRouter('./src/app', { initialUrl: '/home/nonsense' });
    expect(await screen.findByText('This item no longer exists.')).toBeOnTheScreen();
  });
});
