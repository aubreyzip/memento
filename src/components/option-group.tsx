import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/design-system/icons';
import { radius, spacing, TOUCH_TARGET, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';

export type Option<T extends string> = { value: T; label: string };

/**
 * Single-choice option group (radio semantics). The selected option is a filled `primary` pill
 * with a check mark and the others are outlined, plus the accessibility "selected" state, so the
 * state is never conveyed by color alone (O-042). Touch targets are at least 48 dp. Options are
 * left-aligned under their label, so long lists read in order.
 */
export function OptionGroup<T extends string>({
  accessibilityLabel,
  options,
  value,
  onChange,
}: {
  accessibilityLabel: string;
  options: readonly Option<T>[];
  value: T;
  onChange: (next: T) => void;
}) {
  const c = useThemeColors();

  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel} style={styles.row}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            android_ripple={{ color: c.highlight, foreground: true }}
            style={({ pressed }) => [
              styles.option,
              { borderColor: c.primary },
              selected && { backgroundColor: c.primary },
              pressed && styles.pressed,
            ]}>
            {selected ? <Icon name="checkmark" size={18} color={c.onPrimary} /> : null}
            <Text
              style={[
                styles.label,
                { color: selected ? c.onPrimary : c.primary },
                selected && styles.labelSelected,
              ]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
    gap: spacing.sm,
  },
  option: {
    minHeight: TOUCH_TARGET,
    minWidth: TOUCH_TARGET,
    paddingHorizontal: spacing.md,
    borderWidth: 2,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    overflow: 'hidden',
  },
  pressed: {
    opacity: 0.85,
  },
  label: {
    ...typography.body,
  },
  labelSelected: {
    fontWeight: '600',
  },
});
