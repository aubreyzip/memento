import { router } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';

import { Icon } from '@/design-system/icons';
import { motion } from '@/design-system/motion';
import { radius, spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { useTranslation } from '@/localization/localization-provider';

/**
 * Global Quick Add (B-008, PRD §5.2 "Capture first"): an extended floating button above the tab
 * bar on every primary area, in thumb reach, that opens Quick Capture (UC-05). Its visible
 * label is its accessible name.
 */
export function QuickAddButton({ bottom }: { bottom: number }) {
  const c = useThemeColors();
  const { t } = useTranslation();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('quickAdd.label')}
      onPress={() => router.push('/capture')}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: c.primary, bottom },
        pressed && styles.pressed,
      ]}>
      <Icon name="add" size={24} color={c.onPrimary} />
      <Text style={[styles.label, { color: c.onPrimary }]}>{t('quickAdd.label')}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    position: 'absolute',
    right: spacing.md,
    minHeight: 56,
    paddingLeft: spacing.md,
    paddingRight: spacing.lg,
    borderRadius: radius.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    // Android elevation is a shadow, the one depth cue in the app: the button floats over lists.
    elevation: 4,
  },
  pressed: {
    transform: [{ scale: motion.pressedScale }],
    opacity: 0.9,
  },
  label: {
    ...typography.rowTitle,
  },
});
