import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { InlineMessage } from '@/components/feedback';
import { Group, Screen, Section } from '@/components/layout';
import { TextField } from '@/components/text-field';
import { ToggleRow } from '@/components/toggle';
import { spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import type { BackupScope } from '@/domain/backup';
import { formatDay, formatTime } from '@/features/entries/entry-format';
import { useReminderServices } from '@/features/reminders/reminder-services';
import type { Translate } from '@/localization/i18n';
import { useTranslation } from '@/localization/localization-provider';

import { BackupFormatError } from './backup-format';
import { BackupProgressView } from './backup-progress-view';
import type { PickedBackup } from './ports';
import type { BackupSummary, CheckedBackup, RestoreProgress } from './restore-service';
import { useRestoreServices } from './restore-services';

function progressText(progress: RestoreProgress, t: Translate): string {
  if (progress.step === 'opening') return t('restore.progress.opening');
  const { step, done, total } = progress;
  return t(`restore.progress.${step}`, { done: done + 1, total });
}

const problemText = (error: unknown, t: Translate, fallback: string) =>
  error instanceof BackupFormatError ? t(`restore.problem.${error.problem}`) : fallback;

/**
 * Full restore (FR-104, FR-105, UC-15): choose a file, enter its password, look at what it
 * holds, and confirm. Nothing on the phone changes before the confirmation.
 *
 * With `scope` `collection` the same steps import one collection (FR-106, O-029): it is added
 * and nothing is replaced, so its review needs no second confirmation.
 */
export function RestoreScreen({ scope = 'full' }: { scope?: BackupScope }) {
  const { t } = useTranslation();
  const { service, onRestored } = useRestoreServices();
  const { requestSync } = useReminderServices();
  const importing = scope === 'collection';
  const [picked, setPicked] = useState<PickedBackup | null>(null);
  const [checked, setChecked] = useState<CheckedBackup | null>(null);
  const [progress, setProgress] = useState<RestoreProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  // What to stop and clean up when the user leaves; state is not readable then.
  const held = useRef<{
    run: AbortController | null;
    picked: PickedBackup | null;
    checked: CheckedBackup | null;
  }>({ run: null, picked: null, checked: null });
  const left = useRef(false);
  useEffect(() => {
    const { current } = held;
    left.current = false;
    return () => {
      left.current = true;
      current.run?.abort();
      current.checked?.close();
      if (current.picked) void service.discard(current.picked);
    };
  }, [service]);

  const choose = async () => {
    setError(null);
    try {
      const next = await service.pick();
      if (!next) return;
      if (left.current) {
        await service.discard(next);
        return;
      }
      held.current.checked?.close();
      held.current.checked = null;
      held.current.picked = next;
      setChecked(null);
      setPicked(next);
    } catch (caught) {
      // The previous choice, if any, shared the same temporary copy.
      held.current.picked = null;
      setPicked(null);
      setChecked(null);
      setError(problemText(caught, t, t('restore.pickFailed')));
    }
  };

  const run = async (
    task: (options: {
      signal: AbortSignal;
      onProgress: (progress: RestoreProgress) => void;
    }) => Promise<void>,
    failure: string,
  ) => {
    const controller = new AbortController();
    held.current.run = controller;
    setError(null);
    setProgress({ step: 'opening' });
    try {
      await task({
        signal: controller.signal,
        onProgress: (next) => {
          if (!controller.signal.aborted) setProgress(next);
        },
      });
    } catch (caught) {
      if (!controller.signal.aborted) setError(problemText(caught, t, failure));
    } finally {
      if (!controller.signal.aborted) setProgress(null);
    }
  };

  const check = (backup: PickedBackup, passphrase: string) =>
    run(async (options) => {
      const result = await service.check(backup, passphrase, { ...options, scope });
      if (options.signal.aborted) {
        result.close();
        return;
      }
      held.current.checked = result;
      setChecked(result);
    }, t('restore.checkFailed'));

  const apply = (backup: CheckedBackup) =>
    run(async (options) => {
      await service.apply(backup, options);
      // Also when the user has just left: the data is replaced, so the app must start again.
      onRestored(backup.summary);
    }, t('restore.failed'));

  const importCollection = (backup: CheckedBackup) =>
    run(async (options) => {
      const id = await service.importCollection(backup, options);
      requestSync();
      if (!options.signal.aborted) router.replace(`/collection/${id}`);
    }, t('importCollection.failed'));

  if (progress) {
    const hint = t(importing ? 'importCollection.keepOpen' : 'restore.keepOpen');
    return <BackupProgressView text={progressText(progress, t)} hint={hint} />;
  }
  if (checked?.summary.collection) {
    return (
      <ReviewCollection
        summary={checked.summary}
        collection={checked.summary.collection}
        error={error}
        onImport={() => importCollection(checked)}
      />
    );
  }
  if (checked) {
    return <ReviewBackup summary={checked.summary} error={error} onApply={() => apply(checked)} />;
  }
  if (picked) {
    return (
      <EnterPassword
        fileName={picked.displayName}
        error={error}
        onSubmit={(passphrase) => check(picked, passphrase)}
        onChooseAnother={choose}
      />
    );
  }
  return <ChooseFile importing={importing} error={error} onChoose={choose} />;
}

function ChooseFile({
  importing,
  error,
  onChoose,
}: {
  importing: boolean;
  error: string | null;
  onChoose: () => void;
}) {
  const c = useThemeColors();
  const { t } = useTranslation();
  return (
    <Screen
      footer={
        <Button
          stretch
          variant="filled"
          icon="document-outline"
          label={t('restore.choose')}
          onPress={onChoose}
        />
      }>
      <Text style={[typography.body, { color: c.textPrimary }]}>
        {t(importing ? 'importCollection.intro' : 'restore.intro')}
      </Text>
      <InlineMessage
        tone="notice"
        message={t(importing ? 'importCollection.keeps' : 'restore.replaces')}
      />
      {error ? <InlineMessage message={error} /> : null}
    </Screen>
  );
}

function EnterPassword({
  fileName,
  error,
  onSubmit,
  onChooseAnother,
}: {
  fileName: string;
  error: string | null;
  onSubmit: (passphrase: string) => void;
  onChooseAnother: () => void;
}) {
  const c = useThemeColors();
  const { t } = useTranslation();
  const [passphrase, setPassphrase] = useState('');
  const [shown, setShown] = useState(false);
  return (
    <Screen
      footer={
        <Button
          stretch
          variant="filled"
          icon="lock-open-outline"
          label={t('restore.check')}
          onPress={() => onSubmit(passphrase)}
          disabled={passphrase === ''}
        />
      }>
      <Text style={[typography.body, { color: c.textPrimary }]}>{t('restore.passwordIntro')}</Text>
      <Text style={[typography.bodySmall, { color: c.textSecondary }]}>{fileName}</Text>
      <Section>
        <TextField
          label={t('restore.password')}
          value={passphrase}
          onChangeText={setPassphrase}
          secret={shown ? 'shown' : 'hidden'}
        />
        <Group>
          <ToggleRow label={t('backup.show')} value={shown} onChange={setShown} />
        </Group>
      </Section>
      {error ? <InlineMessage message={error} /> : null}
      <Button variant="quiet" label={t('restore.chooseAnother')} onPress={onChooseAnother} />
    </Screen>
  );
}

/** When the backup was made and how much it holds; a collection's own count says nothing. */
function SummaryLines({ summary }: { summary: BackupSummary }) {
  const c = useThemeColors();
  const { t, language } = useTranslation();
  const { createdAt, collections, entries, photos } = summary;
  const line = [typography.bodySmall, { color: c.textSecondary }];
  return (
    <>
      <Text style={line}>
        {t('restore.createdAt', {
          date: formatDay(createdAt, language),
          time: formatTime(createdAt, language),
        })}
      </Text>
      <Text style={line}>
        {t(summary.collection ? 'exportCollection.contents' : 'backup.contents', {
          collections,
          entries,
          photos,
        })}
      </Text>
    </>
  );
}

function ReviewBackup({
  summary,
  error,
  onApply,
}: {
  summary: BackupSummary;
  error: string | null;
  onApply: () => void;
}) {
  const c = useThemeColors();
  const { t } = useTranslation();
  const confirm = () =>
    Alert.alert(t('restore.confirmTitle'), t('restore.confirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('restore.confirm'), style: 'destructive', onPress: onApply },
    ]);
  return (
    <Screen
      footer={
        <Button
          stretch
          variant="filled"
          icon="refresh-outline"
          label={t('restore.apply')}
          onPress={confirm}
        />
      }>
      <View style={styles.summary}>
        <Text
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
          style={[typography.title, { color: c.textPrimary }]}>
          {t('restore.reviewTitle')}
        </Text>
        <SummaryLines summary={summary} />
      </View>
      <InlineMessage tone="notice" message={t('restore.replaces')} />
      {error ? <InlineMessage message={error} /> : null}
    </Screen>
  );
}

function ReviewCollection({
  summary,
  collection,
  error,
  onImport,
}: {
  summary: BackupSummary;
  collection: { name: string; exists: boolean };
  error: string | null;
  onImport: () => void;
}) {
  const c = useThemeColors();
  const { t } = useTranslation();
  return (
    <Screen
      footer={
        <Button
          stretch
          variant="filled"
          icon="add"
          label={t(collection.exists ? 'importCollection.applyCopy' : 'importCollection.apply')}
          onPress={onImport}
        />
      }>
      <View style={styles.summary}>
        <Text
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
          style={[typography.title, { color: c.textPrimary }]}>
          {collection.name}
        </Text>
        <SummaryLines summary={summary} />
      </View>
      <InlineMessage
        tone="notice"
        message={t(collection.exists ? 'importCollection.copy' : 'importCollection.keeps')}
      />
      {error ? <InlineMessage message={error} /> : null}
    </Screen>
  );
}

/** Shown once the app runs on the restored data, in its language and appearance. */
export function RestoredScreen({
  summary,
  onContinue,
}: {
  summary: BackupSummary;
  onContinue: () => void;
}) {
  const c = useThemeColors();
  const { t } = useTranslation();
  return (
    <Screen
      tab
      footer={
        <Button stretch variant="filled" label={t('restore.continue')} onPress={onContinue} />
      }>
      <View style={styles.summary}>
        <Text
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
          style={[typography.title, { color: c.textPrimary }]}>
          {t('restore.doneTitle')}
        </Text>
        <Text style={[typography.body, { color: c.textPrimary }]}>{t('restore.doneBody')}</Text>
        <SummaryLines summary={summary} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  summary: {
    gap: spacing.sm,
  },
});
