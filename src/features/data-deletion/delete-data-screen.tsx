import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { InlineMessage } from '@/components/feedback';
import { Screen } from '@/components/layout';
import { spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { useTranslation } from '@/localization/localization-provider';

import { useDataDeletion } from './data-deletion-services';

/** What is deleted, in the user's words (O-033). */
const DELETED = ['entries', 'photos', 'reminders', 'settings'] as const;

/**
 * "Delete all data" (FR-107, UC-16): says what goes and what stays, offers a backup first, and
 * asks for confirmation. An older database that could not be opened (O-019) is deleted too, but
 * only after a confirmation of its own.
 */
export function DeleteDataScreen() {
  const c = useThemeColors();
  const { t } = useTranslation();
  const { hasQuarantinedDatabase, deleteAll } = useDataDeletion();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  /** Runs one step at a time. After `deleteAll` this screen is gone. */
  const run = async (step: () => Promise<void>) => {
    setBusy(true);
    setFailed(false);
    try {
      await step();
    } catch {
      setFailed(true);
    }
    setBusy(false);
  };

  const ask = (title: string, body: string, onConfirm: () => void) =>
    Alert.alert(title, body, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('deleteData.delete'), style: 'destructive', onPress: onConfirm },
    ]);

  const confirm = () =>
    run(async () => {
      const older = await hasQuarantinedDatabase();
      const start = () => run(deleteAll);
      ask(
        t('deleteData.confirmTitle'),
        t('deleteData.confirmBody'),
        older ? () => ask(t('deleteData.olderTitle'), t('deleteData.olderBody'), start) : start,
      );
    });

  const text = [typography.body, { color: c.textPrimary }];
  return (
    <Screen
      footer={
        <Button
          stretch
          variant="filled"
          icon="trash-outline"
          label={t('deleteData.delete')}
          disabled={busy}
          onPress={confirm}
        />
      }>
      <View style={styles.part}>
        <Text style={text}>{t('deleteData.intro')}</Text>
        {DELETED.map((key) => (
          <View key={key} style={styles.item}>
            <Text
              style={text}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants">
              •
            </Text>
            <Text style={[...text, styles.grow]}>{t(`deleteData.items.${key}`)}</Text>
          </View>
        ))}
        <Text style={text}>{t('deleteData.after')}</Text>
      </View>
      <View style={styles.part}>
        <InlineMessage tone="notice" message={t('deleteData.backups')} />
        <Button
          icon="archive-outline"
          label={t('deleteData.backUpFirst')}
          disabled={busy}
          onPress={() => router.push('/backup')}
        />
      </View>
      {failed ? <InlineMessage message={t('deleteData.failed')} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  part: {
    gap: spacing.sm + spacing.xs,
  },
  item: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingLeft: spacing.sm,
  },
  grow: {
    flex: 1,
  },
});
