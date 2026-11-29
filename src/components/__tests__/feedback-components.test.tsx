import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { AccessibilityInfo, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ActionSheet } from '../action-sheet';
import { Button } from '../button';
import { Disclosure } from '../disclosure';
import { IconButton } from '../icon-button';
import { EmptyState, ErrorState, LoadingState } from '../screen-states';
import { ToastProvider, useToast } from '../toast';

jest.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'en' }] }));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 800 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};
const withSafeArea = (children: ReactNode) => (
  <SafeAreaProvider initialMetrics={metrics}>{children}</SafeAreaProvider>
);

describe('Button', () => {
  it('blocks presses and reports busy while an action runs', async () => {
    const onPress = jest.fn();
    await render(<Button label="Save" onPress={onPress} busy />);

    const button = screen.getByRole('button', { name: 'Save' });
    expect(button).toBeDisabled();
    expect(button).toBeBusy();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe('IconButton', () => {
  it('announces its label and a checkbox state, since the icon carries no text', async () => {
    await render(
      <IconButton
        role="checkbox"
        icon="square-outline"
        label="Completed: Fix tap"
        selected={false}
        onPress={jest.fn()}
      />,
    );
    expect(screen.getByRole('checkbox', { name: 'Completed: Fix tap' })).not.toBeChecked();
  });
});

describe('screen states', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('shows a spinner only after a short delay, so fast loads do not flash', async () => {
    await render(<LoadingState />);
    expect(screen.queryByLabelText('Loading')).toBeNull();
    await act(() => jest.advanceTimersByTime(400));
    expect(screen.getByLabelText('Loading')).toBeOnTheScreen();
  });

  it('offers a retry when loading fails', async () => {
    const onRetry = jest.fn();
    await render(<ErrorState onRetry={onRetry} />);
    expect(screen.getByText('This could not be loaded. Nothing was changed.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('gives an empty state a heading and its next action', async () => {
    await render(
      <EmptyState icon="albums-outline" title="No collections yet" body="Create one.">
        <Button label="New collection" onPress={jest.fn()} />
      </EmptyState>,
    );
    expect(screen.getByRole('header', { name: 'No collections yet' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'New collection' })).toBeOnTheScreen();
  });
});

describe('Disclosure', () => {
  it('hides optional fields until opened and reports its expanded state', async () => {
    await render(
      <Disclosure label="Links and tags" summary="Links: 1, tags: 0">
        <Text>Inside</Text>
      </Disclosure>,
    );
    const toggle = screen.getByRole('button', { name: 'Links and tags, Links: 1, tags: 0' });
    expect(toggle).not.toBeExpanded();
    expect(screen.queryByText('Inside')).toBeNull();

    await fireEvent.press(toggle);
    expect(screen.getByRole('button', { name: 'Links and tags' })).toBeExpanded();
    expect(screen.getByText('Inside')).toBeOnTheScreen();
  });

  it('starts open when its fields hold values', async () => {
    await render(
      <Disclosure label="Links and tags" initiallyOpen>
        <Text>Inside</Text>
      </Disclosure>,
    );
    expect(screen.getByText('Inside')).toBeOnTheScreen();
  });
});

describe('ActionSheet', () => {
  it('runs a chosen action, closes, and lists destructive actions last', async () => {
    const onClose = jest.fn();
    const archive = jest.fn();
    const remove = jest.fn();
    await render(
      withSafeArea(
        <ActionSheet
          visible
          title="Synthetic Home"
          onClose={onClose}
          actions={[
            { label: 'Delete', icon: 'trash-outline', destructive: true, onPress: remove },
            { label: 'Archive', icon: 'archive-outline', onPress: archive },
          ]}
        />,
      ),
    );

    const labels = screen
      .getAllByRole('button')
      .map((button) => button.props.accessibilityLabel)
      .filter((label) => label !== 'Close');
    expect(labels).toEqual(['Archive', 'Delete']);

    await fireEvent.press(screen.getByRole('button', { name: 'Archive' }));
    expect(onClose).toHaveBeenCalled();
    expect(archive).toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });
});

describe('toast', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  function Trigger({ onUndo }: { onUndo?: () => void }) {
    const toast = useToast();
    return (
      <Button
        label="Archive"
        onPress={() =>
          toast.show('Entry archived.', onUndo ? { label: 'Undo', onPress: onUndo } : undefined)
        }
      />
    );
  }

  it('confirms an action, announces it, and disappears on its own', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await render(
      withSafeArea(
        <ToastProvider>
          <Trigger />
        </ToastProvider>,
      ),
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Archive' }));
    expect(screen.getByText('Entry archived.')).toBeOnTheScreen();
    expect(announce).toHaveBeenCalledWith('Entry archived.');

    await act(() => jest.advanceTimersByTime(4000));
    expect(screen.queryByText('Entry archived.')).toBeNull();
  });

  it('offers Undo and runs it once', async () => {
    const onUndo = jest.fn();
    await render(
      withSafeArea(
        <ToastProvider>
          <Trigger onUndo={onUndo} />
        </ToastProvider>,
      ),
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Archive' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Undo' }));

    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Entry archived.')).toBeNull();
  });

  it('shows the toast without motion when the system reduces motion', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await render(
      withSafeArea(
        <ToastProvider>
          <Trigger />
        </ToastProvider>,
      ),
    );
    await act(async () => {});

    await fireEvent.press(screen.getByRole('button', { name: 'Archive' }));
    expect(screen.getByText('Entry archived.')).toBeOnTheScreen();
  });
});
