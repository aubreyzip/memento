import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import type { DatabaseStartResult } from '@/database/bootstrap/open-encrypted-database';
import { Icon, type IconName } from '@/design-system/icons';
import { radius, spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import type { TranslationKey } from '@/localization/i18n';
import { useTranslation } from '@/localization/localization-provider';

/*
 * These screens render before the database is open, so they use the System appearance and the
 * System language with English fallback (O-044): they run outside the settings providers.
 */

type ErrorReason = Extract<DatabaseStartResult, { status: 'error' }>['reason'];

function ScreenFrame({
  children,
  centered = false,
}: {
  children: React.ReactNode;
  centered?: boolean;
}) {
  const c = useThemeColors();
  return (
    <View style={[styles.frame, centered && styles.centered, { backgroundColor: c.background }]}>
      {/* `auto` follows the System appearance these screens use, so icons stay readable. */}
      <StatusBar style="auto" />
      {children}
    </View>
  );
}

/** The icon above a startup problem: decorative, the title says what happened. */
function Emblem({ icon }: { icon: IconName }) {
  const c = useThemeColors();
  return (
    <View style={[styles.emblem, { backgroundColor: c.surface }]}>
      <Icon name={icon} size={30} color={c.primary} />
    </View>
  );
}

function StartupButton({
  label,
  onPress,
  secondary = false,
}: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
}) {
  const c = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { borderColor: c.primary, backgroundColor: secondary ? c.background : c.primary },
        pressed && styles.pressed,
      ]}>
      <Text style={[styles.buttonLabel, { color: secondary ? c.primary : c.onPrimary }]}>
        {label}
      </Text>
    </Pressable>
  );
}

/** The wordmark while the encrypted database opens. */
export function StartupLoadingScreen() {
  const c = useThemeColors();
  const { t } = useTranslation();
  return (
    <ScreenFrame centered>
      <Text style={[typography.display, { color: c.textPrimary }]}>Memento</Text>
      <ActivityIndicator accessibilityLabel={t('startup.loading')} color={c.primary} />
    </ScreenFrame>
  );
}

/** O-019 recovery screen. The unreadable database has already been quarantined, not deleted. */
export function RecoveryScreen({
  onRestore,
  onStartFresh,
}: {
  onRestore: () => void;
  onStartFresh: () => void;
}) {
  const c = useThemeColors();
  const { t } = useTranslation();

  const confirmStartFresh = () =>
    Alert.alert(t('startup.recovery.confirmTitle'), t('startup.recovery.confirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('startup.recovery.startFresh'), onPress: onStartFresh },
    ]);

  return (
    <ScreenFrame>
      <Emblem icon="lock-closed-outline" />
      <Text accessibilityRole="header" style={[typography.title, { color: c.textPrimary }]}>
        {t('startup.recovery.title')}
      </Text>
      <Text style={[typography.body, { color: c.textPrimary }]}>{t('startup.recovery.body')}</Text>
      <Text style={[typography.bodySmall, { color: c.textSecondary }]}>
        {t('startup.recovery.restoreNote')}
      </Text>
      <StartupButton label={t('startup.recovery.restore')} onPress={onRestore} />
      <StartupButton
        secondary
        label={t('startup.recovery.startFresh')}
        onPress={confirmStartFresh}
      />
    </ScreenFrame>
  );
}

/** Startup failures where nothing was created or changed; the user can only retry or update. */
export function StartupErrorScreen({
  reason,
  onRetry,
}: {
  reason: ErrorReason;
  onRetry: () => void;
}) {
  const c = useThemeColors();
  const { t } = useTranslation();
  const message: TranslationKey = `startup.error.${reason}`;

  return (
    <ScreenFrame>
      <Emblem icon="alert-circle-outline" />
      <Text accessibilityRole="header" style={[typography.title, { color: c.textPrimary }]}>
        {t('startup.error.title')}
      </Text>
      <Text style={[typography.body, { color: c.textPrimary }]}>{t(message)}</Text>
      <StartupButton label={t('startup.error.retry')} onPress={onRetry} />
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  frame: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.lg,
    gap: spacing.md,
  },
  centered: {
    alignItems: 'center',
    gap: spacing.lg,
  },
  emblem: {
    width: 64,
    height: 64,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  button: {
    minHeight: 52,
    marginTop: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.85,
  },
  buttonLabel: {
    ...typography.rowTitle,
  },
});
