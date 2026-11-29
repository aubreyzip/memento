import { StyleSheet, Text, View } from 'react-native';

import { Icon, type IconName } from '@/design-system/icons';
import { radius, spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';

/**
 * A small, non-interactive label: a state badge or a tag. Its text carries the meaning (O-042).
 * `on` is the surface it sits on, so it always contrasts with it.
 */
export function Chip({
  label,
  icon,
  on = 'surface',
}: {
  label: string;
  icon?: IconName;
  on?: 'surface' | 'background';
}) {
  const c = useThemeColors();
  return (
    <View style={[styles.chip, { backgroundColor: on === 'surface' ? c.background : c.surface }]}>
      {icon ? <Icon name={icon} size={12} color={c.primary} /> : null}
      <Text style={[styles.label, { color: c.textPrimary }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
  },
  label: {
    ...typography.caption,
    fontWeight: '600',
  },
});
