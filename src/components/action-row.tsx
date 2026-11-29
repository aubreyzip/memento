import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon, type IconName } from '@/design-system/icons';
import { spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';

/**
 * A full-width action inside a `Group`: housekeeping such as Archive or Delete, kept apart from
 * a screen's main actions. Destructive actions are marked by their label and a confirmation
 * dialog, not by color (O-042).
 */
export function ActionRow({
  icon,
  label,
  hint,
  onPress,
  disabled = false,
}: {
  icon: IconName;
  label: string;
  hint?: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const c = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.row, (pressed || disabled) && styles.dimmed]}>
      <Icon name={icon} size={22} color={c.primary} />
      <View style={styles.text}>
        <Text style={[styles.label, { color: c.textPrimary }]}>{label}</Text>
        {hint ? <Text style={[styles.hint, { color: c.textSecondary }]}>{hint}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  dimmed: {
    opacity: 0.55,
  },
  text: {
    flex: 1,
    gap: 2,
  },
  label: {
    ...typography.rowTitle,
    fontWeight: '500',
  },
  hint: {
    ...typography.caption,
  },
});
