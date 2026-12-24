import Constants from 'expo-constants';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { ActionRow } from '@/components/action-row';
import { FadeIn } from '@/components/feedback';
import { Group, Screen, ScreenHeader, Section } from '@/components/layout';
import { ToggleRow } from '@/components/toggle';
import { Icon } from '@/design-system/icons';
import { fonts, radius, spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { useReminderContent } from '@/features/reminders/reminder-services';
import { useTranslation } from '@/localization/localization-provider';

import { AppearancePicker } from './appearance-picker';
import { CurrencyPicker } from './currency-picker';
import { LanguagePicker } from './language-picker';

/**
 * Settings: appearance, language, default currency, reminder privacy (O-070), and a plain
 * statement of where the data lives (PRD §11). Backup, restore,
 * collection import, and "Delete all data" open from there.
 */
export function SettingsScreen() {
  const c = useThemeColors();
  const { t } = useTranslation();
  const version = Constants.expoConfig?.version;
  const reminderContent = useReminderContent();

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
          <Section label={t('settings.reminders.label')}>
            <Group>
              <ToggleRow
                label={t('settings.reminders.hide')}
                hint={t('settings.reminders.hideHint')}
                value={reminderContent.preference === 'hidden'}
                onChange={(hide) => {
                  // On a save failure the controller restores the previous value.
                  reminderContent.setPreference(hide ? 'hidden' : 'shown').catch(() => {});
                }}
              />
            </Group>
          </Section>
          <Section label={t('settings.data.label')}>
            <View style={[styles.data, { backgroundColor: c.surface }]}>
              <Icon name="lock-closed-outline" size={22} color={c.primary} />
              <Text style={[typography.bodySmall, styles.grow, { color: c.textPrimary }]}>
                {t('settings.data.body')}
              </Text>
            </View>
            <Group>
              <ActionRow
                icon="archive-outline"
                label={t('settings.backup.open')}
                hint={t('settings.backup.hint')}
                onPress={() => router.push('/backup')}
              />
              <ActionRow
                icon="refresh-outline"
                label={t('settings.restore.open')}
                hint={t('settings.restore.hint')}
                onPress={() => router.push('/restore')}
              />
              <ActionRow
                icon="add-circle-outline"
                label={t('importCollection.title')}
                hint={t('settings.importCollection.hint')}
                onPress={() => router.push('/import')}
              />
            </Group>
            <Group>
              <ActionRow
                icon="trash-outline"
                label={t('deleteData.title')}
                hint={t('settings.deleteData.hint')}
                onPress={() => router.push('/delete-data')}
              />
            </Group>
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
