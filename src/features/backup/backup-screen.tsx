import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { InlineMessage } from '@/components/feedback';
import { Group, Screen, Section } from '@/components/layout';
import { TextField } from '@/components/text-field';
import { ToggleRow } from '@/components/toggle';
import { spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { BACKUP_PASSPHRASE_MIN, validateNewPassphrase } from '@/domain/backup';
import { DomainError } from '@/domain/errors';
import { errorMessage } from '@/features/catalog/error-message';
import type { Translate } from '@/localization/i18n';
import { useTranslation } from '@/localization/localization-provider';

import { BackupProgressView } from './backup-progress-view';
import type { BackupProgress, CreatedBackup } from './backup-service';
import { useBackupService } from './backup-services';

/**
 * A backup of everything (FR-100), or of one collection (FR-101): set a password, create the
 * file, then save or share it (UC-14).
 */
export function BackupScreen({ collectionId }: { collectionId?: string }) {
  const [backup, setBackup] = useState<CreatedBackup | null>(null);
  return backup ? (
    <BackupReady backup={backup} oneCollection={collectionId !== undefined} />
  ) : (
    <CreateBackup collectionId={collectionId} onCreated={setBackup} />
  );
}

function progressText(progress: BackupProgress, t: Translate): string {
  if (progress.step === 'photos') {
    return t('backup.progress.photos', { done: progress.done + 1, total: progress.total });
  }
  return t(`backup.progress.${progress.step}`);
}

function CreateBackup({
  collectionId,
  onCreated,
}: {
  collectionId: string | undefined;
  onCreated: (backup: CreatedBackup) => void;
}) {
  const c = useThemeColors();
  const { t } = useTranslation();
  const service = useBackupService();
  const [passphrase, setPassphrase] = useState('');
  const [repeated, setRepeated] = useState('');
  const [shown, setShown] = useState(false);
  const [progress, setProgress] = useState<BackupProgress | null>(null);
  const [error, setError] = useState<{ field: 'new' | 'repeat' | 'form'; text: string } | null>(
    null,
  );
  const running = useRef<AbortController | null>(null);
  // Leaving the screen stops the export; the service then removes the unfinished file.
  useEffect(() => () => running.current?.abort(), []);

  const create = async () => {
    setError(null);
    try {
      validateNewPassphrase(passphrase, repeated);
    } catch (caught) {
      const mismatch = caught instanceof DomainError && caught.code === 'passphrase-mismatch';
      setError({ field: mismatch ? 'repeat' : 'new', text: errorMessage(caught, t) });
      return;
    }
    const controller = new AbortController();
    running.current = controller;
    setProgress({ step: 'preparing' });
    try {
      const { signal } = controller;
      const onProgress = (next: BackupProgress) => {
        if (!signal.aborted) setProgress(next);
      };
      const options = { signal, onProgress };
      const backup =
        collectionId === undefined
          ? await service.createFull(passphrase, options)
          : await service.createCollection(collectionId, passphrase, options);
      if (!signal.aborted) onCreated(backup);
    } catch {
      if (controller.signal.aborted) return;
      setProgress(null);
      setError({ field: 'form', text: t('backup.failed') });
    }
  };

  if (progress) {
    return <BackupProgressView text={progressText(progress, t)} hint={t('backup.keepOpen')} />;
  }

  const secret = shown ? 'shown' : 'hidden';
  const fieldError = (field: 'new' | 'repeat') => (error?.field === field ? error.text : null);
  return (
    <Screen
      footer={
        <Button
          stretch
          variant="filled"
          icon="lock-closed-outline"
          label={t('backup.create')}
          onPress={create}
        />
      }>
      <Text style={[typography.body, { color: c.textPrimary }]}>
        {t(collectionId === undefined ? 'backup.intro' : 'exportCollection.intro')}
      </Text>
      <Section>
        <TextField
          label={t('backup.password', { min: BACKUP_PASSPHRASE_MIN })}
          value={passphrase}
          onChangeText={setPassphrase}
          secret={secret}
          error={fieldError('new')}
        />
        <TextField
          label={t('backup.repeat')}
          value={repeated}
          onChangeText={setRepeated}
          secret={secret}
          error={fieldError('repeat')}
        />
        <Group>
          <ToggleRow label={t('backup.show')} value={shown} onChange={setShown} />
        </Group>
      </Section>
      <InlineMessage tone="notice" message={t('backup.unrecoverable')} />
      {error?.field === 'form' ? <InlineMessage message={error.text} /> : null}
    </Screen>
  );
}

const KILOBYTE = 1024;
const MEGABYTE = KILOBYTE * KILOBYTE;

/** "1.4 MB" or "12 KB"; the number follows the app language. */
function fileSize(bytes: number, t: Translate): string {
  return bytes >= MEGABYTE
    ? t('backup.megabytes', { size: Math.round((bytes / MEGABYTE) * 10) / 10 })
    : t('backup.kilobytes', { size: Math.ceil(bytes / KILOBYTE) });
}

function BackupReady({ backup, oneCollection }: { backup: CreatedBackup; oneCollection: boolean }) {
  const c = useThemeColors();
  const { t } = useTranslation();
  const service = useBackupService();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'error' | 'notice'; text: string } | null>(null);

  const run = async (task: () => Promise<typeof message>, failure: string) => {
    setBusy(true);
    setMessage(null);
    try {
      setMessage(await task());
    } catch {
      setMessage({ tone: 'error', text: failure });
    } finally {
      setBusy(false);
    }
  };
  const save = () =>
    run(
      async () =>
        (await service.saveToFolder(backup)) ? { tone: 'notice', text: t('backup.saved') } : null,
      t('backup.saveFailed'),
    );
  const share = () =>
    run(async () => {
      await service.share(backup);
      return null;
    }, t('backup.shareFailed'));

  return (
    <Screen>
      <View style={styles.summary}>
        <Text
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
          style={[typography.title, { color: c.textPrimary }]}>
          {t('backup.readyTitle')}
        </Text>
        <Text style={[typography.body, { color: c.textPrimary }]}>{t('backup.readyBody')}</Text>
        <Text style={[typography.bodySmall, { color: c.textSecondary }]}>
          {t(oneCollection ? 'exportCollection.contents' : 'backup.contents', {
            collections: backup.collections,
            entries: backup.entries,
            photos: backup.photos,
          })}
        </Text>
        <Text style={[typography.bodySmall, { color: c.textSecondary }]}>
          {`${backup.fileName} · ${fileSize(backup.sizeBytes, t)}`}
        </Text>
      </View>
      {oneCollection ? (
        <InlineMessage tone="notice" message={t('exportCollection.sharing')} />
      ) : null}
      {backup.skippedPhotos > 0 ? (
        <InlineMessage message={t('backup.skippedPhotos', { count: backup.skippedPhotos })} />
      ) : null}
      <View style={styles.actions}>
        <Button
          variant="filled"
          icon="download-outline"
          label={t('backup.saveToPhone')}
          onPress={save}
          disabled={busy}
        />
        <Button
          icon="share-social-outline"
          label={t('backup.share')}
          onPress={share}
          disabled={busy}
        />
      </View>
      {message ? <InlineMessage tone={message.tone} message={message.text} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  summary: {
    gap: spacing.sm,
  },
  actions: {
    gap: spacing.sm,
  },
});
