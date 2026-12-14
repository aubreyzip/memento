import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';

/**
 * An on/off switch in the theme colors: `primary` when on. The switch is announced with its
 * checked state, so the state never depends on color alone (O-042).
 */
export function Toggle({
  value,
  onChange,
  accessibilityLabel,
  accessibilityHint,
  disabled = false,
}: {
  value: boolean;
  onChange: (next: boolean) => void;
  accessibilityLabel: string;
  accessibilityHint?: string;
  disabled?: boolean;
}) {
  const c = useThemeColors();
  return (
    <Switch
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      value={value}
      onValueChange={onChange}
      disabled={disabled}
      trackColor={{ false: c.textSecondary, true: c.primary }}
      thumbColor={c.onPrimary}
    />
  );
}

/** A full-width setting row inside a `Group`: a label, an optional hint, and a switch. */
export function ToggleRow({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (next: boolean) => void;
}) {
  const c = useThemeColors();
  return (
    <Pressable
      accessible={false}
      onPress={() => onChange(!value)}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.text}>
        <Text style={[styles.label, { color: c.textPrimary }]}>{label}</Text>
        {hint ? <Text style={[styles.hint, { color: c.textSecondary }]}>{hint}</Text> : null}
      </View>
      <Toggle
        value={value}
        onChange={onChange}
        accessibilityLabel={label}
        accessibilityHint={hint}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  pressed: {
    opacity: 0.6,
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
