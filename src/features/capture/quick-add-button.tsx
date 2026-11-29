import { router } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';

import { Icon } from '@/design-system/icons';
import { useReducedMotion } from '@/design-system/motion';
import { radius, spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { useTranslation } from '@/localization/localization-provider';

/** Bottom padding for scrolling content on a screen with the Quick Add button, so it covers nothing. */
export const QUICK_ADD_CLEARANCE = 96;

/**
 * Global Quick Add entry point (B-008), shown on every primary area. An extended floating button
 * at the bottom right: within thumb reach, 56 dp tall, and labeled, not just "+". It opens
 * Quick Capture (UC-05).
 */
export function QuickAddButton() {
  const c = useThemeColors();
  const { t } = useTranslation();
  const reduced = useReducedMotion();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('quickAdd.label')}
      onPress={() => router.push('/capture')}
      android_ripple={{ color: c.highlight, foreground: true }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: c.primary },
        pressed && !reduced && styles.pressed,
      ]}>
      <Icon name="add" color={c.onPrimary} />
      <Text style={[styles.label, { color: c.onPrimary }]}>{t('quickAdd.label')}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    position: 'absolute',
    right: spacing.md,
    bottom: spacing.md,
    minHeight: 56,
    minWidth: 56,
    paddingHorizontal: spacing.md + spacing.xs,
    borderRadius: radius.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    overflow: 'hidden',
    elevation: 4,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
  label: {
    ...typography.label,
  },
});
