import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert } from 'react-native';

import { pickDateTime } from '@/services/pickers/pick-date-time';

import type { FakeNotifications } from '../testing/fake-notifications';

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

// The Android dialog is native; tests choose the value it reports.
jest.mock('../../../services/pickers/pick-date-time', () => ({ pickDateTime: jest.fn() }));

// The OS notification schedule, in memory; each app start creates a new one.
let mockNotifications: FakeNotifications;
let mockLaunchedFrom: string | null = null;
let mockSetUp: (notifications: FakeNotifications) => void = () => {};
jest.mock('../../../services/notifications/expo-notification-port', () => ({
  createExpoNotificationPort: () => {
    const { FakeNotifications } = jest.requireActual('../testing/fake-notifications');
    mockNotifications = new FakeNotifications();
    mockNotifications.launchedFrom = mockLaunchedFrom;
    mockSetUp(mockNotifications);
    return mockNotifications;
  },
}));

const DAY = 24 * 60 * 60 * 1000;

/** Makes the next date or time dialog report `value`. */
function nextPick(value: Date) {
  jest.mocked(pickDateTime).mockImplementationOnce((_mode, _initial, onPicked) => onPicked(value));
}

/** Presses the button with `label` in the most recent Alert. */
async function confirmAlert(label: string) {
  await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
  const buttons = jest.mocked(Alert.alert).mock.calls.at(-1)?.[2] ?? [];
  const button = buttons.find((b) => b.text === label);
  if (!button?.onPress) throw new Error(`No "${label}" button in the alert`);
  await act(async () => {
    await button.onPress?.();
  });
}

/** The answer to the exact-alarm explanation shown after the first save. */
let exactAnswer = 'Not now';

/** Creates a Wishlist entry, dated `inDays` from today unless null, and opens it. */
async function createEntry(title: string, inDays: number | null = 10) {
  await renderRouter('./src/app', { initialUrl: '/collections' });
  await fireEvent.press(await screen.findByRole('button', { name: 'New collection' }));
  await fireEvent.changeText(await screen.findByLabelText('Name'), 'Synthetic Home');
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await screen.findByRole('header', { name: 'Synthetic Home' });
  await fireEvent.press(screen.getByRole('button', { name: 'New entry' }));
  await fireEvent.changeText(await screen.findByLabelText('Title'), title);
  if (inDays !== null) {
    nextPick(new Date(Date.now() + inDays * DAY));
    await fireEvent.press(screen.getByRole('button', { name: 'Target date, Not set' }));
  }
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await screen.findByRole('header', { name: title });
}

/** From the entry screen: adds a reminder with the form's choices, then saves. */
async function addReminder(choose: () => Promise<void> = async () => {}) {
  await fireEvent.press(screen.getByRole('button', { name: 'Add reminder' }));
  await screen.findByRole('button', { name: 'Save' });
  await choose();
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await screen.findByRole('button', { name: /, Next: / });
}

describe('reminder screens (FR-080 to FR-084, O-068 to O-071)', () => {
  beforeEach(() => {
    mockLaunchedFrom = null;
    mockSetUp = () => {};
    exactAnswer = 'Not now';
    jest.spyOn(Alert, 'alert').mockImplementation((title, _message, buttons) => {
      if (title === 'Get reminders on time?') {
        buttons?.find((button) => button.text === exactAnswer)?.onPress?.();
      }
    });
  });
  afterEach(() => jest.restoreAllMocks());

  it('adds a reminder before the date and asks for access on the first save', async () => {
    mockSetUp = (notifications) => {
      notifications.permissionState = 'undetermined';
      notifications.exactAllowed = false;
    };
    exactAnswer = 'Allow';
    await createEntry('Synthetic gift');
    expect(screen.getByText('No reminders yet.')).toBeOnTheScreen();

    await addReminder(async () => {
      expect(screen.getByRole('radio', { name: "Before the entry's date" })).toBeSelected();
      await fireEvent.press(screen.getByRole('radio', { name: '3 days before' }));
      expect(screen.getByText(/^Next alert: /)).toBeOnTheScreen();
    });

    expect(
      screen.getByRole('button', { name: /^3 days before, 9:00\sAM, Next: / }),
    ).toBeOnTheScreen();
    expect(mockNotifications.permissionState).toBe('granted');
    expect(mockNotifications.exactRequests).toBe(1);
    await waitFor(() =>
      expect(mockNotifications.summary()).toEqual([
        [expect.any(String), expect.any(String), 'Synthetic gift', 'In 3 days'],
      ]),
    );
  });

  it('turns a reminder off and on; an off reminder is not scheduled', async () => {
    await createEntry('Synthetic gift');
    await addReminder();
    await waitFor(() => expect(mockNotifications.held.size).toBe(1));

    const toggle = () => screen.getByRole('switch', { name: /^Reminder On the day/ });
    await fireEvent(toggle(), 'valueChange', false);

    expect(await screen.findByRole('button', { name: /, Off · Next: / })).toBeOnTheScreen();
    await waitFor(() => expect(mockNotifications.held.size).toBe(0));

    await fireEvent(toggle(), 'valueChange', true);
    await waitFor(() => expect(mockNotifications.held.size).toBe(1));
  });

  it('edits and deletes a reminder', async () => {
    await createEntry('Synthetic gift');
    await addReminder();

    await fireEvent.press(screen.getByRole('button', { name: /^On the day, / }));
    await fireEvent.press(await screen.findByRole('radio', { name: '7 days before' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('button', { name: /^7 days before, / })).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: /^7 days before, / }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Delete reminder' }));
    await confirmAlert('Delete');

    expect(await screen.findByText('No reminders yet.')).toBeOnTheScreen();
    await waitFor(() => expect(mockNotifications.held.size).toBe(0));
  });

  it('offers only a date and time on an entry without a date', async () => {
    await createEntry('Synthetic note', null);

    await addReminder(async () => {
      expect(
        screen.getByText("To be reminded before this entry's date, give the entry a date first."),
      ).toBeOnTheScreen();
      expect(screen.queryByRole('radiogroup', { name: 'Remind me' })).toBeNull();
    });

    await waitFor(() =>
      expect(mockNotifications.summary()).toEqual([
        [expect.any(String), expect.any(String), 'Synthetic note', 'Reminder'],
      ]),
    );
  });

  it('refuses a time that has passed', async () => {
    await createEntry('Synthetic note', null);
    await fireEvent.press(screen.getByRole('button', { name: 'Add reminder' }));
    nextPick(new Date(Date.now() - 2 * DAY));
    await fireEvent.press(await screen.findByRole('button', { name: /^Date, / }));

    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByText('That time has already passed. Pick a later one.'),
    ).toBeOnTheScreen();
  });

  it('says when notifications are off, and schedules nothing (FR-082)', async () => {
    mockSetUp = (notifications) => {
      notifications.permissionState = 'denied';
    };
    await createEntry('Synthetic gift');
    await addReminder();

    expect(
      await screen.findByText("Notifications are off for Memento, so reminders can't alert you."),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Open settings' })).toBeOnTheScreen();
    expect(mockNotifications.held.size).toBe(0);
  });

  it('says reminders may be late and offers exact timing (O-069)', async () => {
    mockSetUp = (notifications) => {
      notifications.exactAllowed = false;
    };
    await createEntry('Synthetic gift');
    await addReminder();

    const late =
      'Reminders may arrive a few minutes late, because Memento may not set exact alarms.';
    expect(await screen.findByText(late)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Allow exact timing' }));

    await waitFor(() => expect(screen.queryByText(late)).toBeNull());
    expect(mockNotifications.exactRequests).toBe(1);
  });

  it('pauses reminders while the entry is archived (O-025)', async () => {
    await createEntry('Synthetic gift');
    await addReminder();
    await waitFor(() => expect(mockNotifications.held.size).toBe(1));

    await fireEvent.press(screen.getByRole('button', { name: 'Archive' }));

    expect(
      await screen.findByText("Reminders don't alert while this entry is archived."),
    ).toBeOnTheScreen();
    await waitFor(() => expect(mockNotifications.held.size).toBe(0));
  });

  it('hides the entry title from notifications when asked (O-070)', async () => {
    await createEntry('Synthetic gift');
    await addReminder();
    await waitFor(() => expect(mockNotifications.summary()[0]?.[2]).toBe('Synthetic gift'));

    await act(() => router.navigate('/settings'));
    await fireEvent(
      await screen.findByRole('switch', { name: 'Hide reminder content' }),
      'valueChange',
      true,
    );

    await waitFor(() =>
      expect(mockNotifications.summary()).toEqual([
        [expect.any(String), expect.any(String), 'Memento reminder', null],
      ]),
    );
  });

  it('opens the entry when its notification is tapped (SDD §11)', async () => {
    await createEntry('Synthetic gift');
    await addReminder();
    await waitFor(() => expect(mockNotifications.held.size).toBe(1));
    const { entryId } = [...mockNotifications.held.values()][0];

    await act(() => router.navigate('/settings'));
    await screen.findByRole('switch', { name: 'Hide reminder content' });
    await act(async () => mockNotifications.tap(entryId));

    expect(await screen.findByRole('header', { name: 'Synthetic gift' })).toBeOnTheScreen();
  });

  it('shows a safe screen when a tapped reminder belongs to a deleted entry', async () => {
    mockLaunchedFrom = 'f3d6b0f8-0000-4000-8000-000000000000';
    await renderRouter('./src/app', { initialUrl: '/' });

    expect(await screen.findByText('This item no longer exists.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Go back' }));
    expect(await screen.findByLabelText('Home')).toBeOnTheScreen();
  });
});
