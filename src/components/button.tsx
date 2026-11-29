import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import { Icon, type IconName } from '@/design-system/icons';
import { radius, spacing, TOUCH_TARGET, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';

export type ButtonVariant = 'filled' | 'outline' | 'text';

/**
 * Text button, at least 48 dp tall. One `filled` button per screen marks its main action;
 * `outline` is for secondary actions and `text` for quiet ones (toggles, links, "see all").
 * All use `primary` (O-042). Destructive actions are marked by their label, an icon, their
 * separate place, and a confirmation, never by color alone.
 */
export function Button({
  label,
  onPress,
  variant = 'outline',
  icon,
  disabled = false,
  busy = false,
  accessibilityLabel,
  stretch = false,
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  disabled?: boolean;
  /** Shows a spinner and blocks presses while an action runs (no double submission). */
  busy?: boolean;
  accessibilityLabel?: string;
  /** Fills the available width. */
  stretch?: boolean;
}) {
  const c = useThemeColors();
  const filled = variant === 'filled';
  const foreground = filled ? c.onPrimary : c.primary;
  const inactive = disabled || busy;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      android_ripple={{ color: filled ? c.highlight : c.surface, foreground: true }}
      style={({ pressed }) => [
        styles.button,
        variant === 'text' ? styles.text : { borderColor: c.primary },
        filled && { backgroundColor: c.primary },
        stretch && styles.stretch,
        inactive && styles.dimmed,
        pressed && styles.pressed,
      ]}>
      {busy ? (
        <ActivityIndicator size="small" color={foreground} />
      ) : icon ? (
        <Icon name={icon} size={20} color={foreground} />
      ) : null}
      <Text style={[styles.label, { color: foreground }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: TOUCH_TARGET,
    minWidth: TOUCH_TARGET,
    paddingHorizontal: spacing.md,
    borderWidth: 2,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    overflow: 'hidden',
  },
  text: {
    borderWidth: 0,
    paddingHorizontal: spacing.sm,
  },
  stretch: {
    alignSelf: 'stretch',
  },
  dimmed: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.85,
  },
  label: {
    ...typography.label,
    flexShrink: 1,
    textAlign: 'center',
  },
});
