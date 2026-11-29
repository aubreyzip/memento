import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon, type IconName } from '@/design-system/icons';
import { radius, spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';

/**
 * One row in a collection, entry, type, or category list: icon, title, optional subtitle and
 * badges, an optional decorative accent swatch, and trailing controls (for example a task
 * checkbox). Pressing the row opens it.
 */
export function ListRow({
  icon,
  title,
  subtitle,
  badges = [],
  accent,
  onPress,
  trailing,
  done = false,
}: {
  icon: IconName;
  title: string;
  subtitle?: string;
  badges?: string[];
  accent?: string | null;
  onPress: () => void;
  trailing?: ReactNode;
  /** Finished items (for example a completed task): the title is struck through; a badge says why. */
  done?: boolean;
}) {
  const c = useThemeColors();
  const details = [subtitle, ...badges].filter(Boolean).join(', ');

  return (
    <View style={[styles.row, { backgroundColor: c.surface }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={details ? `${title}, ${details}` : title}
        onPress={onPress}
        android_ripple={{ color: c.highlight }}
        style={({ pressed }) => [styles.main, pressed && styles.pressed]}>
        <Icon name={icon} color={c.primary} />
        <View style={styles.text}>
          <Text
            style={[styles.title, { color: c.textPrimary }, done && styles.done]}
            numberOfLines={2}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={[styles.subtitle, { color: c.textSecondary }]} numberOfLines={2}>
              {subtitle}
            </Text>
          ) : null}
          {badges.length > 0 ? (
            <View style={styles.badges}>
              {badges.map((badge) => (
                <Text
                  key={badge}
                  style={[styles.badge, { color: c.primary, borderColor: c.primary }]}>
                  {badge}
                </Text>
              ))}
            </View>
          ) : null}
        </View>
        {accent ? (
          <View style={[styles.swatch, { backgroundColor: accent, borderColor: c.border }]} />
        ) : null}
        {trailing ? null : <Icon name="chevron-forward" size={18} color={c.textSecondary} />}
      </Pressable>
      {trailing}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    paddingRight: spacing.xs,
    overflow: 'hidden',
  },
  main: {
    flex: 1,
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    paddingLeft: spacing.md,
    paddingRight: spacing.sm,
  },
  pressed: {
    opacity: 0.85,
  },
  text: {
    flex: 1,
    gap: 2,
  },
  // Struck through, not faded, so the text keeps its contrast.
  done: {
    textDecorationLine: 'line-through',
  },
  title: {
    ...typography.bodyStrong,
  },
  subtitle: {
    ...typography.caption,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: 2,
  },
  badge: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  swatch: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1,
  },
});
