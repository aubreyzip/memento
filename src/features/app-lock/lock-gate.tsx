import { useEffect, type ReactNode } from 'react';
import { AppState, BackHandler, Keyboard, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { replaceOpenDialog, showDialog } from '@/components/dialog';
import { InlineMessage } from '@/components/feedback';
import { Icon } from '@/design-system/icons';
import { radius, spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { useTranslation } from '@/localization/localization-provider';
import { dismissDateTimePickers } from '@/services/pickers/pick-date-time';

import { useAppLock } from './app-lock-context';

/**
 * Covers the app while it is locked (O-013). The screens stay mounted underneath, so an unsaved
 * form survives a lock, but they cannot be seen, touched, or read by a screen reader.
 */
export function LockGate({ children }: { children: ReactNode }) {
  const c = useThemeColors();
  const { t } = useTranslation();
  const { lock, state } = useAppLock();
  const { phase, turnedOff } = state;
  const hidden = phase !== 'open';

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'background') lock.onBackground();
      else if (next === 'active') lock.onForeground();
    });
    return () => subscription.remove();
  }, [lock]);

  // The keyboard and native dialogs are drawn above the app, so the cover does not hide them.
  useEffect(() => {
    if (phase !== 'locked') return;
    Keyboard.dismiss();
    replaceOpenDialog(t('appLock.locked'), t('appLock.dialogClosed'), t('common.close'));
    dismissDateTimePickers();
  }, [phase, t]);

  useEffect(() => {
    if (!turnedOff) return;
    lock.acknowledgeTurnedOff();
    showDialog(t('appLock.turnedOffTitle'), t('appLock.turnedOffBody'), [
      { text: t('common.close') },
    ]);
  }, [lock, turnedOff, t]);

  return (
    <View style={styles.fill}>
      <View
        style={styles.fill}
        pointerEvents={hidden ? 'none' : 'auto'}
        importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}>
        {children}
      </View>
      {hidden ? (
        <View style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor: c.background }]}>
          {phase === 'locked' ? <LockScreen /> : null}
        </View>
      ) : null}
    </View>
  );
}

function LockScreen() {
  const c = useThemeColors();
  const { t } = useTranslation();
  const { lock, state } = useAppLock();
  const { promptWanted, problem } = state;

  useEffect(() => {
    if (promptWanted) void lock.unlock(t('appLock.unlockPrompt'));
  }, [lock, promptWanted, t]);

  // Back leaves the app instead of moving through the screens underneath.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      BackHandler.exitApp();
      return true;
    });
    return () => subscription.remove();
  }, []);

  return (
    <>
      <View style={[styles.emblem, { backgroundColor: c.surface }]}>
        <Icon name="lock-closed-outline" size={30} color={c.primary} />
      </View>
      <Text accessibilityRole="header" style={[typography.title, { color: c.textPrimary }]}>
        {t('appLock.locked')}
      </Text>
      {problem ? <InlineMessage message={t(`appLock.problem.${problem}`)} /> : null}
      <Button
        variant="filled"
        label={t('appLock.unlock')}
        onPress={() => void lock.unlock(t('appLock.unlockPrompt'))}
      />
    </>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  cover: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
    padding: spacing.lg,
  },
  emblem: {
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
