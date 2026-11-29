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

const radio = (name: string) => screen.getByRole('radio', { name });

async function renderApp(initialUrl = '/') {
  await renderRouter('./src/app', { initialUrl });
  await screen.findByLabelText('Home');
}

/** Opens Quick Capture, types a title, and saves with the current destination. */
async function capture(title: string, choose?: () => Promise<void>) {
  await fireEvent.press(screen.getByRole('button', { name: 'Quick Add' }));
  await fireEvent.changeText(await screen.findByLabelText('Title'), title);
  await choose?.();
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
}

/** Creates a collection from the Collections tab and returns to the list. */
async function createCollection(name: string) {
  await fireEvent.press(screen.getByLabelText('Collections'));
  await fireEvent.press(await screen.findByRole('button', { name: 'New collection' }));
  await fireEvent.changeText(await screen.findByLabelText('Name'), name);
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await screen.findByRole('header', { name });
  await act(() => router.back());
}

describe('Quick Capture and the Inbox (UC-05, FR-030 to FR-035)', () => {
  beforeEach(() => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  it('captures to the Inbox in two taps, confirms with a toast, and lists it there', async () => {
    await renderApp();

    await capture('Synthetic thought');

    // Save closes the sheet and returns to where Quick Add was pressed.
    expect(await screen.findByText('Saved to the Inbox.')).toBeOnTheScreen();
    await waitFor(() => expect(screen).toHavePathname('/'));

    await fireEvent.press(
      await screen.findByRole('button', { name: 'Sort the Inbox, to sort: 1' }),
    );
    expect(await screen.findByRole('button', { name: 'Synthetic thought' })).toBeOnTheScreen();
  });

  it('focuses the title when Quick Capture opens', async () => {
    await renderApp();
    await fireEvent.press(screen.getByRole('button', { name: 'Quick Add' }));
    expect(await screen.findByLabelText('Title')).toHaveProp('autoFocus', true);
  });

  it('saves and stays open for the next thought', async () => {
    await renderApp();
    await fireEvent.press(screen.getByRole('button', { name: 'Quick Add' }));
    await fireEvent.changeText(await screen.findByLabelText('Title'), 'First thought');
    await fireEvent.press(screen.getByRole('button', { name: 'Save and add another' }));

    expect(await screen.findByLabelText('Title')).toHaveDisplayValue('');
    expect(screen).toHavePathname('/capture');
    await fireEvent.changeText(screen.getByLabelText('Title'), 'Second thought');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen).toHavePathname('/'));
    expect(
      await screen.findByRole('button', { name: 'Sort the Inbox, to sort: 2' }),
    ).toBeOnTheScreen();
  });

  it('asks for a title', async () => {
    await renderApp();
    await capture('   ');
    expect(await screen.findByText('Enter a title.')).toBeOnTheScreen();
  });

  it('asks before discarding a typed thought', async () => {
    await renderApp();
    await fireEvent.press(screen.getByRole('button', { name: 'Quick Add' }));
    await fireEvent.changeText(await screen.findByLabelText('Title'), 'Half a thought');
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
    expect(jest.mocked(Alert.alert).mock.calls.at(-1)?.[0]).toBe('Discard your changes?');
    expect(screen).toHavePathname('/capture');
    const buttons = jest.mocked(Alert.alert).mock.calls.at(-1)?.[2] ?? [];
    await act(async () => buttons.find((button) => button.text === 'Discard')?.onPress?.());
    await waitFor(() => expect(screen).toHavePathname('/'));
  });

  it('can capture straight into a collection and category', async () => {
    await renderApp();
    await createCollection('Synthetic Home');

    await capture('Synthetic leak', async () => {
      await fireEvent.press(
        screen.getByRole('button', { name: 'Choose where to save (optional), Inbox' }),
      );
      await fireEvent.press(radio('Synthetic Home'));
      await fireEvent.press(radio('Tasks & Repairs'));
    });

    expect(await screen.findByText('Saved to Synthetic Home.')).toBeOnTheScreen();
    expect(await screen.findByRole('button', { name: 'Inbox, Nothing to sort' })).toBeOnTheScreen();
  });

  it('assigns an Inbox entry, then moves it back (FR-032, FR-033, O-021)', async () => {
    await renderApp();
    await createCollection('Synthetic Home');
    await capture('Synthetic lamp');

    await fireEvent.press(await screen.findByRole('button', { name: 'Inbox, To sort: 1' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Synthetic lamp' }));
    expect(await screen.findByText('Inbox')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Assign to a collection' }));
    await fireEvent.press(await screen.findByRole('radio', { name: 'Wishlist' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Synthetic Home · Wishlist')).toBeOnTheScreen();
    expect(screen.getByText('Moved to Synthetic Home.')).toBeOnTheScreen();
    expect(radio('Saved')).toBeSelected();

    await fireEvent.press(screen.getByRole('button', { name: 'More actions' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Move to Inbox' }));
    await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
    const buttons = jest.mocked(Alert.alert).mock.calls.at(-1)?.[2] ?? [];
    buttons.find((button) => button.text === 'Move to Inbox')?.onPress?.();

    expect(await screen.findByRole('button', { name: 'Assign to a collection' })).toBeOnTheScreen();
    expect(screen.queryByRole('radiogroup', { name: 'Status' })).toBeNull();
  });

  it('offers to create a collection before assigning when there is none', async () => {
    await renderApp();
    await capture('Synthetic idea');
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Sort the Inbox, to sort: 1' }),
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'Synthetic idea' }));

    await fireEvent.press(await screen.findByRole('button', { name: 'Assign to a collection' }));

    expect(await screen.findByText('Create a collection first.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'New collection' })).toBeOnTheScreen();
  });
});

describe('default currency setting (O-010)', () => {
  it('prefills new prices with the chosen currency', async () => {
    await renderApp('/settings');
    expect(radio('Device region (none)')).toBeSelected();

    await fireEvent.press(radio('USD'));
    await waitFor(() => expect(radio('USD')).toBeSelected());

    await createCollection('Synthetic Home');
    await fireEvent.press(await screen.findByRole('button', { name: /^Synthetic Home/ }));
    await fireEvent.press(await screen.findByRole('button', { name: 'New entry' }));
    expect(await screen.findByLabelText('Currency')).toHaveDisplayValue('USD');
  });

  it('accepts any other currency code', async () => {
    await renderApp('/settings');

    await fireEvent.press(radio('Other'));
    await fireEvent.changeText(await screen.findByLabelText('Currency code'), 'chf');
    await fireEvent.press(screen.getByRole('button', { name: 'Save currency code' }));
    expect(screen.getByLabelText('Currency code')).toHaveDisplayValue('CHF');

    await fireEvent.changeText(screen.getByLabelText('Currency code'), 'C1');
    await fireEvent.press(screen.getByRole('button', { name: 'Save currency code' }));
    expect(await screen.findByText(/three-letter currency code/)).toBeOnTheScreen();
  });
});
