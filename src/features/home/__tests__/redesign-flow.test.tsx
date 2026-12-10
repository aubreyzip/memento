import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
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

async function renderApp(initialUrl = '/') {
  await renderRouter('./src/app', { initialUrl });
  await screen.findByLabelText('Home');
}

/** Saves a title through Quick Capture, to the Inbox, and closes the confirmation. */
async function capture(title: string) {
  await fireEvent.press(screen.getByRole('button', { name: 'Quick Add' }));
  await fireEvent.changeText(await screen.findByLabelText('Title'), title);
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await fireEvent.press(await screen.findByRole('button', { name: 'Done' }));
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

describe('redesigned Home, Inbox, collection, and Search screens', () => {
  beforeEach(() => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  it('Home starts with an empty Inbox and a way to create the first collection', async () => {
    await renderApp();

    expect(screen.getByRole('header', { name: 'Memento' })).toBeOnTheScreen();
    expect(screen.getByText('Nothing is waiting to be sorted.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Quick notes (0)' })).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Create a collection' }));
    expect(screen).toHavePathname('/collection/new');
  });

  it('Home previews the newest Inbox entries and opens one', async () => {
    await renderApp();
    await capture('Synthetic first');
    await capture('Synthetic second');

    expect(await screen.findByRole('button', { name: 'Quick notes (2)' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: /^Synthetic second, Captured / }));
    expect(await screen.findByRole('header', { name: 'Synthetic second' })).toBeOnTheScreen();
  });

  it('Home shelves collections with their live entry counts', async () => {
    await renderApp();
    await createCollection('Synthetic Mum');
    await addEntry('Synthetic scarf', 'Wishlist');
    await act(() => router.back());
    await fireEvent.press(screen.getByLabelText('Home'));

    await fireEvent.press(
      await screen.findByRole('button', { name: 'Synthetic Mum, Person, Entries: 1' }),
    );
    expect(await screen.findByRole('header', { name: 'Synthetic Mum' })).toBeOnTheScreen();
  });

  it('the Inbox assigns an entry straight from its row', async () => {
    await renderApp();
    await createCollection('Synthetic Home');
    await act(() => router.back());
    await capture('Synthetic bulb');

    await fireEvent.press(screen.getByLabelText('Home'));
    await fireEvent.press(await screen.findByRole('button', { name: 'Quick notes (1)' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Assign Synthetic bulb' }));
    expect(screen).toHavePathname(expect.stringMatching(/^\/entry\/[0-9a-f-]{36}\/assign$/));

    await fireEvent.press(await screen.findByRole('radio', { name: 'Tasks & Repairs' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/No quick notes yet/)).toBeOnTheScreen();
  });

  it('a collection groups its entries: pinned first, then by category', async () => {
    await renderApp();
    await createCollection('Synthetic Flat');
    await addEntry('Synthetic shelf', 'Tasks & Repairs');
    await addEntry('Synthetic lamp', 'Wishlist');

    expect(await screen.findByRole('header', { name: 'Wishlist' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Tasks & Repairs' })).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: 'Pinned' })).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Synthetic lamp, Wishlist, Saved' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Pin' }));
    await screen.findByRole('button', { name: 'Unpin' });
    await act(() => router.back());

    expect(await screen.findByRole('header', { name: 'Pinned' })).toBeOnTheScreen();
    // A pinned row names its category itself, since it is not under the category heading.
    expect(
      screen.getByRole('button', { name: 'Synthetic lamp, Wishlist, Pinned, Saved' }),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: 'Wishlist' })).toBeNull();
  });

  it('Search explains itself and links to what exists today', async () => {
    await renderApp('/search');

    expect(screen.getByText('Find something you kept')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Browse collections' }));
    expect(screen).toHavePathname('/collections');
  });
});
