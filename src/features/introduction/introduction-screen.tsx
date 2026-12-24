import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { Screen, Section } from '@/components/layout';
import { Icon, type IconName } from '@/design-system/icons';
import { spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { AppearancePicker } from '@/features/settings/appearance-picker';
import { LanguagePicker } from '@/features/settings/language-picker';
import { useTranslation } from '@/localization/localization-provider';

/** What a new user should know before saving anything, in reading order. */
const POINTS = [
  { key: 'purpose', icon: 'albums-outline' },
  { key: 'local', icon: 'lock-closed-outline' },
  { key: 'backup', icon: 'archive-outline' },
] as const satisfies readonly { key: string; icon: IconName }[];

/**
 * The first-run introduction (FR-001, UC-01): what Memento is for, that everything stays on
 * this phone, and that backups are up to the user (O-018). Language and appearance can be chosen
 * right here and apply at once. Shown again after "Delete all data" (O-033).
 */
export function IntroductionScreen({ onDone }: { onDone: () => void }) {
  const c = useThemeColors();
  const { t } = useTranslation();
  return (
    <Screen
      tab
      footer={<Button stretch variant="filled" label={t('introduction.start')} onPress={onDone} />}>
      <View>
        <Text accessibilityRole="header" style={[typography.display, { color: c.textPrimary }]}>
          Memento
        </Text>
        <Text style={[typography.body, { color: c.textSecondary }]}>{t('app.tagline')}</Text>
      </View>
      <View style={styles.points}>
        {POINTS.map(({ key, icon }) => (
          <View key={key} style={styles.point}>
            <Icon name={icon} size={24} color={c.primary} />
            <View style={styles.text}>
              <Text
                accessibilityRole="header"
                style={[typography.heading, { color: c.textPrimary }]}>
                {t(`introduction.${key}.title`)}
              </Text>
              <Text style={[typography.body, { color: c.textPrimary }]}>
                {t(`introduction.${key}.body`)}
              </Text>
            </View>
          </View>
        ))}
      </View>
      <Section label={t('settings.language.label')}>
        <LanguagePicker />
      </Section>
      <Section label={t('settings.appearance.label')}>
        <AppearancePicker />
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  points: {
    gap: spacing.lg,
  },
  point: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  text: {
    flex: 1,
    gap: spacing.xs,
  },
});
