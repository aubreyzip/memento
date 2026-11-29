import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { SectionHeader } from '@/components/screen-states';
import { spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { QUICK_ADD_CLEARANCE, QuickAddButton } from '@/features/capture/quick-add-button';
import { useTranslation } from '@/localization/localization-provider';

import { AppearancePicker } from './appearance-picker';
import { CurrencyPicker } from './currency-picker';
import { LanguagePicker } from './language-picker';

/** Settings area: appearance, language, default currency; later phases add their own sections. */
export function SettingsScreen() {
  const c = useThemeColors();
  const { t } = useTranslation();

  return (
    <View style={[styles.fill, { backgroundColor: c.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.section}>
          <SectionHeader title={t('settings.appearance.label')} />
          <AppearancePicker />
        </View>
        <View style={styles.section}>
          <SectionHeader title={t('settings.language.label')} />
          <LanguagePicker />
        </View>
        <View style={styles.section}>
          <SectionHeader title={t('settings.currency.label')} />
          <Text style={[styles.hint, { color: c.textSecondary }]}>
            {t('settings.currency.hint')}
          </Text>
          <CurrencyPicker />
        </View>
      </ScrollView>
      <QuickAddButton />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  content: {
    padding: spacing.md,
    paddingBottom: QUICK_ADD_CLEARANCE,
    gap: spacing.xl,
  },
  section: {
    gap: spacing.sm,
  },
  hint: {
    ...typography.caption,
  },
});
