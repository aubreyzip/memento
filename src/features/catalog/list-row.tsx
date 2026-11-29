import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Chip } from '@/components/chip';
import { IconTile } from '@/design-system/icon-tile';
import { Icon, type IconName } from '@/design-system/icons';
import { spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';

/**
 * One row in a list of collections, entries, types, or categories, meant to sit inside a `Group`:
 * an icon tile (in the item's decorative accent), the title, a quiet detail line, state chips,
 * and optional trailing controls. Pressing the row opens it.
 *
 * Screen readers hear one sentence: title, subtitle (or `context` when the subtitle is not shown,
 * e.g. the category heading above a grouped list), detail, then the chips.
 */
export function ListRow({
  icon,
  title,
  subtitle,
  meta,
  context,
  badges = [],
  accent,
  onPress,
  trailing,
}: {
  icon: IconName;
  title: string;
  subtitle?: string;
  /** Short factual detail, e.g. a date or a count. */
  meta?: string;
  /** Read to screen readers in the subtitle's place when no subtitle is shown. */
  context?: string;
  badges?: string[];
  accent?: string | null;
  onPress: () => void;
  trailing?: ReactNode;
}) {
  const c = useThemeColors();
  const spoken = [title, subtitle ?? context, meta, ...badges].filter(Boolean).join(', ');
  const detail = [subtitle, meta].filter(Boolean).join(' · ');

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={spoken}
        onPress={onPress}
        style={({ pressed }) => [styles.main, pressed && styles.pressed]}>
        <IconTile icon={icon} accent={accent} size={40} />
        <View style={styles.text}>
          <Text style={[styles.title, { color: c.textPrimary }]} numberOfLines={2}>
            {title}
          </Text>
          {detail ? (
            <Text style={[styles.detail, { color: c.textSecondary }]} numberOfLines={1}>
              {detail}
            </Text>
          ) : null}
          {badges.length > 0 ? (
            <View style={styles.badges}>
              {badges.map((badge) => (
                <Chip key={badge} label={badge} />
              ))}
            </View>
          ) : null}
        </View>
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
  },
  main: {
    flex: 1,
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm + 4,
    paddingLeft: spacing.md,
    paddingRight: spacing.sm + 4,
  },
  pressed: {
    opacity: 0.6,
  },
  text: {
    flex: 1,
    gap: 3,
  },
  title: {
    ...typography.rowTitle,
  },
  detail: {
    ...typography.caption,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: 2,
  },
});
