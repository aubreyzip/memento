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

/** Adds an entry from the open collection screen and comes back to it. */
async function addEntry(title: string, category = 'General Notes') {
  await fireEvent.press(screen.getByRole('button', { name: 'New entry' }));
  await fireEvent.changeText(await screen.findByLabelText('Title'), title);
  await fireEvent.press(screen.getByRole('radio', { name: category }));
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await screen.findByRole('header', { name: title });
  await act(() => router.back());
  await screen.findByRole('button', { name: 'New entry' });
}

async function collectionWithEntry(name: string, title: string) {
  await createCollection(name);
  await addEntry(title);
}

async function openSearch() {
  await act(() => router.navigate('/search'));
  await screen.findByRole('header', { name: 'Search' });
}

async function type(text: string) {
  await fireEvent.changeText(screen.getByLabelText('Search entries'), text);
}

describe('Search screen', () => {
  beforeEach(() => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  it('explains what it covers before anything is typed, and links to browsing', async () => {
    await renderApp();
    await openSearch();

    expect(screen.getByText('Find something you kept')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Open Quick notes' }));
    expect(screen).toHavePathname('/inbox');
  });

  it('finds entries in collections and the Inbox, says where each lives, and opens one', async () => {
    await renderApp();
    await capture('Teahouse, synthetic');
    await collectionWithEntry('Synthetic Garden', 'Synthetic Teapot');
    await openSearch();

    await type('TEA');

    expect(await screen.findByText('Matches: 2')).toBeOnTheScreen();
    // A title that starts with the word ranks above one where a later word does; each row says
    // where the entry lives.
    const rows = screen.getAllByRole('button', { name: /, (Quick notes|Synthetic Garden)/ });
    expect(rows.map((row) => row.props.accessibilityLabel)).toEqual([
      'Teahouse, synthetic, Quick notes',
      'Synthetic Teapot, Synthetic Garden · General Notes',
    ]);

    await fireEvent.press(rows[1]);
    expect(await screen.findByRole('header', { name: 'Synthetic Teapot' })).toBeOnTheScreen();
  });

  it('offers real ways out when nothing matches, including archived entries on request', async () => {
    await renderApp();
    await collectionWithEntry('Synthetic Attic', 'Synthetic tea chest');
    await fireEvent.press(screen.getByRole('button', { name: 'Archive' }));
    await screen.findByText(/This collection is archived/);
    await openSearch();

    await type('chest');

    expect(await screen.findByText('Nothing matches')).toBeOnTheScreen();
    expect(
      screen.getByText(
        'Every word has to appear in the title, description, location, or tags of an entry.',
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Include archived' }));

    expect(
      await screen.findByRole('button', {
        name: 'Synthetic tea chest, Synthetic Attic · General Notes, Archived collection',
      }),
    ).toBeOnTheScreen();
    expect(screen.getByText('Matches: 1')).toBeOnTheScreen();

    // With words and a filter, the message names both, and the filters can be cleared.
    await type('chest lid');
    expect(
      await screen.findByText('No entry fits these filters and has every word.'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Clear search' }));
    // Including archived entries is a filter, so the search still runs without words.
    expect(await screen.findByText('Matches: 1')).toBeOnTheScreen();
    expect(screen.getByLabelText('Search entries').props.value).toBe('');
  });

  it('narrows results with filters and offers only the filters that can apply', async () => {
    await renderApp();
    await capture('Synthetic inbox note');
    await createCollection('Synthetic House');
    await addEntry('Synthetic fix tap', 'Tasks & Repairs');
    await addEntry('Synthetic paint colours');
    await openSearch();
    await type('synthetic');
    expect(await screen.findByText('Matches: 3')).toBeOnTheScreen();

    // Inbox entries have no category or status, so those filters leave the bar.
    await fireEvent.press(screen.getByRole('button', { name: 'Where' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Quick notes' }));
    expect(await screen.findByText('Matches: 1')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Where: Quick notes' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Category' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Status' })).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Where: Quick notes' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Everywhere' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Status' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'To do' }));
    expect(await screen.findByRole('button', { name: 'Status: To do' })).toBeOnTheScreen();
    expect(await screen.findByText('Matches: 1')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Synthetic fix tap,/ })).toBeOnTheScreen();

    // A notes category has no statuses, so the status filter is dropped, not left hidden.
    await fireEvent.press(screen.getByRole('button', { name: 'Category' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'General Notes' }));
    expect(
      await screen.findByRole('button', { name: 'Category: General Notes' }),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Status/ })).toBeNull();
    expect(
      await screen.findByRole('button', { name: /^Synthetic paint colours,/ }),
    ).toBeOnTheScreen();

    // Clear all keeps the words.
    await fireEvent.press(screen.getByRole('button', { name: 'Clear all' }));
    expect(await screen.findByText('Matches: 3')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull();
    expect(screen.getByLabelText('Search entries').props.value).toBe('synthetic');
  });

  it('drops a tag filter once no entry has the tag, instead of showing "Tags: Tags"', async () => {
    await renderApp();
    await createCollection('Synthetic Shelf');
    await fireEvent.press(screen.getByRole('button', { name: 'New entry' }));
    await fireEvent.changeText(await screen.findByLabelText('Title'), 'Synthetic gift box');
    await fireEvent.press(screen.getByRole('radio', { name: 'General Notes' }));
    await fireEvent.changeText(screen.getByLabelText('New tags (separate with commas)'), 'gift');
    await fireEvent.press(screen.getByRole('button', { name: 'Add tags' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('header', { name: 'Synthetic gift box' });

    await openSearch();
    await type('synthetic');
    await fireEvent.press(await screen.findByRole('button', { name: 'Tags' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'gift' }));
    expect(await screen.findByRole('button', { name: 'Tags: gift' })).toBeOnTheScreen();

    // Remove the tag from its only entry, then come back to the search.
    await fireEvent.press(await screen.findByRole('button', { name: /^Synthetic gift box,/ }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Edit' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Remove tag gift' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('header', { name: 'Synthetic gift box' });
    await waitFor(() => expect(screen.queryByText('gift')).toBeNull());
    await act(() => router.back());
    await screen.findByRole('header', { name: 'Search' });

    await waitFor(() => expect(screen.queryByRole('button', { name: /^Tags/ })).toBeNull());
    expect(await screen.findByRole('button', { name: /^Synthetic gift box,/ })).toBeOnTheScreen();
    expect(screen.getByText('Matches: 1')).toBeOnTheScreen();
    expect(screen.getByLabelText('Search entries').props.value).toBe('synthetic');
  });
});
