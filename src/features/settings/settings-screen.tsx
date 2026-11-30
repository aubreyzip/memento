import Constants from 'expo-constants';
import { StyleSheet, Text, View } from 'react-native';

import { FadeIn } from '@/components/feedback';
import { Screen, ScreenHeader, Section } from '@/components/layout';
import { Icon } from '@/design-system/icons';
import { fonts, radius, spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { useTranslation } from '@/localization/localization-provider';

import { AppearancePicker } from './appearance-picker';
import { CurrencyPicker } from './currency-picker';
import { LanguagePicker } from './language-picker';

/**
 * Settings: appearance, language, default currency, and a plain statement of where the data
 * lives (PRD §11). Later phases add their sections (app lock, backup, delete all data).
 */
export function SettingsScreen() {
  const c = useThemeColors();
  const { t } = useTranslation();
  const version = Constants.expoConfig?.version;

  return (
    <Screen tab>
      <ScreenHeader title={t('nav.settings')} />
      <FadeIn>
        <View style={styles.sections}>
          <Section label={t('settings.appearance.label')}>
            <AppearancePicker />
          </Section>
          <Section label={t('settings.language.label')}>
            <LanguagePicker />
          </Section>
          <Section label={t('settings.currency.label')}>
            <Text style={[typography.bodySmall, { color: c.textSecondary }]}>
              {t('settings.currency.hint')}
            </Text>
            <CurrencyPicker />
          </Section>
          <Section label={t('settings.data.label')}>
            <View style={[styles.data, { backgroundColor: c.surface }]}>
              <Icon name="lock-closed-outline" size={22} color={c.primary} />
              <Text style={[typography.bodySmall, styles.grow, { color: c.textPrimary }]}>
                {t('settings.data.body')}
              </Text>
            </View>
          </Section>
          <View style={styles.colophon}>
            <Text style={[typography.heading, styles.wordmark, { color: c.textPrimary }]}>
              Memento
            </Text>
            <Text style={[typography.caption, { color: c.textSecondary }]}>
              {[t('app.tagline'), version ? t('settings.version', { version }) : null]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
        </View>
      </FadeIn>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sections: {
    gap: spacing.xl,
  },
  data: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
  },
  grow: {
    flex: 1,
  },
  colophon: {
    alignItems: 'center',
    gap: 2,
    paddingTop: spacing.md,
  },
  wordmark: {
    fontFamily: fonts.display,
  },
});
