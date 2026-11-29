import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { Disclosure } from '@/components/disclosure';
import { OptionGroup } from '@/components/option-group';
import { ErrorState, LoadingState } from '@/components/screen-states';
import { TextField } from '@/components/text-field';
import { useToast } from '@/components/toast';
import { useDiscardGuard } from '@/components/use-discard-guard';
import type { Category, Collection } from '@/domain/catalog';
import { assignedTo, INBOX } from '@/domain/entry-placement';
import { DomainError } from '@/domain/errors';
import { LIMITS } from '@/domain/limits';
import { spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { useCatalogData, useCatalogServices } from '@/features/catalog/catalog-services';
import { errorMessage } from '@/features/catalog/error-message';
import { categoryName } from '@/localization/catalog-names';
import { useTranslation } from '@/localization/localization-provider';

/** The Inbox choice in the destination group; collections use their IDs. */
const INBOX_CHOICE = 'inbox';

/**
 * Quick Capture (UC-05, FR-030): write first, organize later. The title is focused on open;
 * Save files the entry in the Inbox (B-007) unless a place was chosen under the optional
 * "Choose where to save" step. Save closes the sheet and confirms with a toast; "Save and add
 * another" keeps it open for the next thought.
 */
export function CaptureScreen() {
  const { data, failed, reload } = useCatalogData(async ({ collections, categories }) => ({
    collections: await collections.list({ archived: false }),
    categories: (await categories.listAll()).filter((category) => !category.archivedAt),
  }));

  if (!data) return failed ? <ErrorState onRetry={reload} /> : <LoadingState />;
  return <CaptureForm collections={data.collections} categories={data.categories} />;
}

function CaptureForm({
  collections,
  categories,
}: {
  collections: Collection[];
  categories: Category[];
}) {
  const c = useThemeColors();
  const { t } = useTranslation();
  const { entries } = useCatalogServices();
  const toast = useToast();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [destination, setDestination] = useState(INBOX_CHOICE);
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? '');
  const [titleError, setTitleError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  // Remounts the title field after "Save and add another", so it takes focus again.
  const [round, setRound] = useState(0);

  const dirty = title.trim() !== '' || description.trim() !== '';
  const guard = useDiscardGuard(dirty && !saving);

  const collection = collections.find((item) => item.id === destination);
  const placeName = collection?.name ?? t('inbox.title');

  const save = async (another: boolean) => {
    setSaving(true);
    setTitleError(null);
    setFormError(null);
    try {
      const placement = collection ? assignedTo(collection.id, categoryId) : INBOX;
      await entries.create({ placement, title, description });
      const message = collection
        ? t('capture.savedCollection', { name: collection.name })
        : t('capture.savedInbox');
      toast.show(message);
      if (another) {
        setTitle('');
        setDescription('');
        setLastSaved(message);
        setRound((current) => current + 1);
        setSaving(false);
      } else {
        guard.allowLeave();
        router.back();
      }
    } catch (error) {
      const message = errorMessage(error, t);
      if (error instanceof DomainError && error.code.startsWith('title-')) setTitleError(message);
      else setFormError(message);
      setSaving(false);
    }
  };

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled">
      {lastSaved ? (
        <Text accessibilityLiveRegion="polite" style={[styles.saved, { color: c.textSecondary }]}>
          {lastSaved}
        </Text>
      ) : null}
      <TextField
        key={round}
        label={t('entries.form.title')}
        value={title}
        onChangeText={setTitle}
        error={titleError}
        maxLength={LIMITS.title}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={() => save(false)}
      />
      <TextField
        label={t('entries.form.description')}
        value={description}
        onChangeText={setDescription}
        multiline
        maxLength={LIMITS.description}
      />
      {collections.length > 0 ? (
        <Disclosure label={t('capture.chooseWhere')} summary={placeName}>
          <View style={styles.group}>
            <Text style={[styles.label, { color: c.textPrimary }]}>{t('capture.destination')}</Text>
            <OptionGroup
              accessibilityLabel={t('capture.destination')}
              options={[
                { value: INBOX_CHOICE, label: t('inbox.title') },
                ...collections.map((item) => ({ value: item.id, label: item.name })),
              ]}
              value={destination}
              onChange={setDestination}
            />
          </View>
          {collection ? (
            <View style={styles.group}>
              <Text style={[styles.label, { color: c.textPrimary }]}>{t('capture.category')}</Text>
              <OptionGroup
                accessibilityLabel={t('capture.category')}
                options={categories.map((category) => ({
                  value: category.id,
                  label: categoryName(category, t),
                }))}
                value={categoryId}
                onChange={setCategoryId}
              />
            </View>
          ) : null}
        </Disclosure>
      ) : (
        <Text style={[styles.hint, { color: c.textSecondary }]}>{t('capture.inboxHint')}</Text>
      )}
      {formError ? (
        <Text accessibilityLiveRegion="polite" style={[styles.error, { color: c.primary }]}>
          {formError}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button
          variant="filled"
          stretch
          label={collection ? t('capture.saveTo', { name: placeName }) : t('common.save')}
          accessibilityLabel={t('common.save')}
          onPress={() => save(false)}
          busy={saving}
        />
        <Button
          stretch
          icon="add"
          label={t('capture.saveAndAnother')}
          onPress={() => save(true)}
          disabled={saving}
        />
        <Button variant="text" label={t('common.cancel')} onPress={() => router.back()} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.lg,
  },
  group: {
    gap: spacing.xs,
  },
  label: {
    ...typography.label,
  },
  hint: {
    ...typography.caption,
  },
  saved: {
    ...typography.caption,
  },
  error: {
    ...typography.caption,
    fontWeight: '600',
  },
  actions: {
    gap: spacing.sm,
  },
});
