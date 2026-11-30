import { Pressable, StyleSheet, Text } from 'react-native';

import { Icon, type IconName } from '@/design-system/icons';
import { motion } from '@/design-system/motion';
import { radius, spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';

export type ButtonVariant = 'filled' | 'outline' | 'quiet';

/**
 * Text button, at least 48 dp tall. `filled` is the one main action on a screen, `outline` a
 * secondary action, `quiet` a low-emphasis one (text only). All use `primary` (O-042);
 * destructive actions are marked by their label and a confirmation, not by color.
 */
export function Button({
  label,
  onPress,
  variant = 'outline',
  icon,
  disabled = false,
  accessibilityLabel,
  stretch = false,
  size = 'regular',
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  disabled?: boolean;
  accessibilityLabel?: string;
  /** Fill the available width (footer actions). */
  stretch?: boolean;
  /** `small` is for links beside a section label; hit slop keeps the target at 48 dp. */
  size?: 'regular' | 'small';
}) {
  const c = useThemeColors();
  const filled = variant === 'filled';
  const small = size === 'small';
  const foreground = filled ? c.onPrimary : c.primary;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={small ? 4 : undefined}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        variant === 'outline' && [styles.outline, { borderColor: c.primary }],
        filled && { backgroundColor: c.primary },
        variant === 'quiet' && styles.quiet,
        small && styles.small,
        stretch && styles.stretch,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}>
      {icon && <Icon name={icon} size={small ? 16 : 20} color={foreground} />}
      <Text style={[small ? styles.smallLabel : styles.label, { color: foreground }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    minWidth: 48,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  outline: {
    borderWidth: 1.5,
  },
  quiet: {
    paddingHorizontal: spacing.md,
  },
  small: {
    minHeight: 40,
    minWidth: 40,
    paddingHorizontal: spacing.sm,
    gap: spacing.xs,
  },
  smallLabel: {
    ...typography.bodySmall,
    fontWeight: '700',
  },
  stretch: {
    flex: 1,
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: motion.pressedScale }],
  },
  disabled: {
    opacity: 0.45,
  },
  label: {
    ...typography.rowTitle,
  },
});
