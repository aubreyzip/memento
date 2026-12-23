import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ActionRow } from '@/components/action-row';
import { InlineMessage } from '@/components/feedback';
import { Group } from '@/components/layout';
import { OptionGroup } from '@/components/option-group';
import { ToggleRow } from '@/components/toggle';
import { spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { AUTO_LOCK_PREFERENCES } from '@/domain/app-lock';
import type { ChangeResult } from '@/features/app-lock/app-lock';
import { useAppLockSettings } from '@/features/app-lock/app-lock-context';
import { useTranslation } from '@/localization/localization-provider';

/** App lock on or off, when it locks by itself, and "Lock now" (O-013, FR-090 to FR-092). */
export function AppLockSettings() {
  const c = useThemeColors();
  const { t } = useTranslation();
  const { lock, enabled, autoLock, setAutoLock } = useAppLockSettings();
  const [problem, setProblem] = useState<Exclude<ChangeResult, 'success' | 'cancelled'> | null>(
    null,
  );

  const change = async (on: boolean) => {
    setProblem(null);
    try {
      const result = on
        ? await lock.enable(t('appLock.enablePrompt'))
        : await lock.disable(t('appLock.disablePrompt'));
      if (result !== 'success' && result !== 'cancelled') setProblem(result);
    } catch {
      setProblem('failed');
    }
  };

  return (
    <>
      <Group>
        <ToggleRow
          label={t('appLock.toggle')}
          hint={t('appLock.toggleHint')}
          value={enabled}
          onChange={(on) => void change(on)}
        />
        {enabled ? (
          <ActionRow
            icon="lock-closed-outline"
            label={t('appLock.lockNow')}
            onPress={() => lock.lockNow()}
          />
        ) : null}
      </Group>
      {problem ? <InlineMessage message={t(`appLock.problem.${problem}`)} /> : null}
      {enabled ? (
        <View style={styles.autoLock}>
          <Text style={[typography.bodySmall, { color: c.textSecondary }]}>
            {t('appLock.auto.hint')}
          </Text>
          <OptionGroup
            accessibilityLabel={t('appLock.auto.label')}
            options={AUTO_LOCK_PREFERENCES.map((value) => ({
              value,
              label: t(`appLock.auto.${value}`),
            }))}
            value={autoLock}
            onChange={(next) => {
              // On a save failure the controller restores the previous value.
              setAutoLock(next).catch(() => {});
            }}
          />
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  autoLock: {
    gap: spacing.sm,
    paddingTop: spacing.sm,
  },
});
