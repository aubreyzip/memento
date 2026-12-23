import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/layout';
import { spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';

/** What a running backup or restore is doing, and what leaving the screen would do. */
export function BackupProgressView({ text, hint }: { text: string; hint: string }) {
  const c = useThemeColors();
  return (
    <Screen>
      <View style={styles.working}>
        <ActivityIndicator size="large" color={c.primary} />
        <Text
          accessibilityLiveRegion="polite"
          style={[typography.rowTitle, styles.centered, { color: c.textPrimary }]}>
          {text}
        </Text>
        <Text style={[typography.bodySmall, styles.centered, { color: c.textSecondary }]}>
          {hint}
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  working: {
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xl,
  },
  centered: {
    textAlign: 'center',
  },
});
