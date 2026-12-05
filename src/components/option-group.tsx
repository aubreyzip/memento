import type { ReactNode } from 'react';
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
  return (
    <ChipRow role="radiogroup" accessibilityLabel={accessibilityLabel} layout={layout}>
      {options.map((option) => (
        <OptionChip
          key={option.value}
          role="radio"
          label={option.label}
          selected={option.value === value}
          onPress={() => onChange(option.value)}
        />
      ))}
    </ChipRow>
  );
}

/**
 * Multiple-choice option group (checkbox semantics), drawn like `OptionGroup`: each chosen chip
 * is filled, shows a check mark, and is announced as checked. Pressing a chip toggles it.
 */
export function MultiOptionGroup<T extends string>({
  accessibilityLabel,
  options,
  values,
  onChange,
  layout = 'wrap',
}: {
  accessibilityLabel: string;
  options: readonly Option<T>[];
  values: readonly T[];
  onChange: (next: T[]) => void;
  layout?: 'wrap' | 'scroll';
}) {
  return (
    <ChipRow accessibilityLabel={accessibilityLabel} layout={layout}>
      {options.map((option) => {
        const selected = values.includes(option.value);
        return (
          <OptionChip
            key={option.value}
            role="checkbox"
            label={option.label}
            selected={selected}
            onPress={() =>
              onChange(
                selected
                  ? values.filter((value) => value !== option.value)
                  : [...values, option.value],
              )
            }
          />
        );
      })}
    </ChipRow>
  );
}

function ChipRow({
  role,
  accessibilityLabel,
  layout,
  children,
}: {
  role?: 'radiogroup';
  accessibilityLabel: string;
  layout: 'wrap' | 'scroll';
  children: ReactNode;
}) {
  if (layout === 'scroll') {
    return (
      <View accessibilityRole={role} accessibilityLabel={accessibilityLabel}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.scrollRow}>
          {children}
        </ScrollView>
      </View>
    );
  }
  return (
    <View accessibilityRole={role} accessibilityLabel={accessibilityLabel} style={styles.row}>
      {children}
    </View>
  );
}

function OptionChip({
  role,
  label,
  selected,
  onPress,
}: {
  role: 'radio' | 'checkbox';
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const c = useThemeColors();
  return (
    <Pressable
      accessibilityRole={role}
      // Explicit, so the check-mark glyph never becomes part of the spoken name.
      accessibilityLabel={label}
      accessibilityState={role === 'radio' ? { selected } : { checked: selected }}
      hitSlop={4}
      onPress={onPress}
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
        {label}
      </Text>
    </Pressable>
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
