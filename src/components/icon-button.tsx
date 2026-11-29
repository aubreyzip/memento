import { Pressable, StyleSheet } from 'react-native';

import { Icon, type IconName } from '@/design-system/icons';
import { TOUCH_TARGET } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';

/**
 * A 48 × 48 dp icon-only button for headers and rows. The label is required: it is what screen
 * readers announce, since the icon alone carries no text. `selected` reports a toggle's state
 * (for example Pin), so the state is not shown by the icon's fill alone.
 */
export function IconButton({
  icon,
  label,
  onPress,
  selected,
  role = 'button',
  disabled = false,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  selected?: boolean;
  role?: 'button' | 'checkbox';
  disabled?: boolean;
}) {
  const c = useThemeColors();
  const state = role === 'checkbox' ? { checked: selected, disabled } : { selected, disabled };
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={state}
      disabled={disabled}
      hitSlop={4}
      onPress={onPress}
      android_ripple={{ color: c.highlight, borderless: true, radius: TOUCH_TARGET / 2 }}
      style={({ pressed }) => [styles.button, (pressed || disabled) && styles.dimmed]}>
      <Icon name={icon} color={c.primary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dimmed: {
    opacity: 0.6,
  },
});
