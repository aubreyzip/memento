import { act, render, screen } from '@testing-library/react-native';
import { Keyboard, StyleSheet, Text, View } from 'react-native';

import { Screen, TAB_BAR_HEIGHT } from '../layout';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 30, bottom: 20, left: 0, right: 0 }),
}));
jest.mock('@/design-system/use-theme-colors', () => ({
  useThemeColors: () => jest.requireActual('@/design-system/tokens').colors.light,
}));

const listeners = new Map<string, (event: never) => void>();
const keyboard = (event: string, height: number) =>
  act(async () => listeners.get(event)?.({ endCoordinates: { height } } as never));

/** Space the screen leaves free at its bottom edge. */
function freeSpace() {
  const root = screen.getByTestId('root').children[0];
  if (typeof root === 'string') throw new Error('The screen is not a view');
  return StyleSheet.flatten(root.props.style).paddingBottom;
}

describe('screens and the on-screen keyboard', () => {
  beforeEach(() => {
    listeners.clear();
    jest.spyOn(Keyboard, 'metrics').mockReturnValue(undefined);
    jest.spyOn(Keyboard, 'addListener').mockImplementation((event, listener) => {
      listeners.set(event, listener);
      return { remove: () => listeners.delete(event) } as never;
    });
  });
  afterEach(() => jest.restoreAllMocks());

  it.each([
    ['a form', false, 300 + 20],
    ['a tab screen', true, 300 - TAB_BAR_HEIGHT],
  ])('%s ends where the keyboard begins', async (_name, tab, expected) => {
    await render(
      <View testID="root">
        <Screen tab={tab} footer={<Text>Save</Text>}>
          <Text>Content</Text>
        </Screen>
      </View>,
    );
    expect(freeSpace()).toBe(0);
    await keyboard('keyboardDidShow', 300);
    expect(freeSpace()).toBe(expected);
    await keyboard('keyboardDidHide', 0);
    expect(freeSpace()).toBe(0);
  });
});
