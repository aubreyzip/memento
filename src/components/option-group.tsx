import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/design-system/icons';
import { radius, spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';

export type Option<T extends string> = { value: T; label: string };

/**
 * Single-choice option group (radio semantics), as chips. The selected chip is filled with
 * `primary` and shows a check mark, plus the accessibility "selected" state, so the state is never
 * conveyed by color alone (O-042). Chips are 40 dp tall with hit slop, so targets are 48 dp.
 *
 * `layout`: `wrap` for short fixed lists (statuses, appearance); `scroll` keeps long or
 * user-made lists (collections, categories) on one horizontally scrolling line.
 */
export function OptionGroup<T extends string>({
  accessibilityLabel,
  options,
  value,
  onChange,
  layout = 'wrap',
}: {
  accessibilityLabel: string;
  options: readonly Option<T>[];
  value: T;
  onChange: (next: T) => void;
  layout?: 'wrap' | 'scroll';
}) {
  const c = useThemeColors();

  const chips = options.map((option) => {
    const selected = option.value === value;
    return (
      <Pressable
        key={option.value}
        accessibilityRole="radio"
        // Explicit, so the check-mark glyph never becomes part of the spoken name.
        accessibilityLabel={option.label}
        accessibilityState={{ selected }}
        hitSlop={4}
        onPress={() => onChange(option.value)}
        style={({ pressed }) => [
          styles.option,
          selected
            ? { backgroundColor: c.primary, borderColor: c.primary }
            : { backgroundColor: c.background, borderColor: c.primary },
          pressed && styles.pressed,
        ]}>
        {selected ? <Icon name="checkmark" size={16} color={c.onPrimary} /> : null}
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
  });

  if (layout === 'scroll') {
    return (
      <View accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.scrollRow}>
          {chips}
        </ScrollView>
      </View>
    );
  }

  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel} style={styles.row}>
      {chips}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  scrollRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
    paddingRight: spacing.md,
  },
  option: {
    minHeight: 40,
    paddingHorizontal: spacing.md,
    borderWidth: 1.5,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  pressed: {
    opacity: 0.8,
  },
  label: {
    ...typography.bodySmall,
    fontWeight: '500',
  },
  labelSelected: {
    fontWeight: '700',
  },
});
