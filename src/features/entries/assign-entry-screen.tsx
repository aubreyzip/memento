import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { Button } from '@/components/button';
import { EmptyState, InlineMessage, LoadingView } from '@/components/feedback';
import { Screen, Section } from '@/components/layout';
import { OptionGroup } from '@/components/option-group';
import type { Category, Collection } from '@/domain/catalog';
import type { Entry } from '@/domain/entries';
import { assignedTo } from '@/domain/entry-placement';
import { typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { useCatalogData, useCatalogServices } from '@/features/catalog/catalog-services';
import { errorMessage } from '@/features/catalog/error-message';
import { categoryName } from '@/localization/catalog-names';
import { useTranslation } from '@/localization/localization-provider';

/**
 * Assigns an Inbox entry to a collection and category in one step (FR-032), or moves an
 * assigned entry to another one. The repository writes both together, so the entry is never
 * half-assigned (B-006); the status follows O-021.
 */
export function AssignEntryScreen({ id }: { id: string }) {
  const { t } = useTranslation();
  const { data } = useCatalogData(async ({ entries, collections, categories }) => ({
    entry: await entries.get(id),
    collections: await collections.list({ archived: false }),
    categories: await categories.listAll(),
  }));

  const isInbox = data?.entry?.placement.kind !== 'assigned';
  const title = isInbox ? t('entries.assignTitle') : t('entries.moveTitle');
  return (
    <>
      <Stack.Screen options={{ title }} />
      {!data ? (
        <LoadingView />
      ) : !data.entry ? (
        <Screen>
          <EmptyState icon="help-circle-outline" title={t('errors.not-found')} />
        </Screen>
      ) : data.collections.length === 0 ? (
        <Screen>
          <EmptyState icon="albums-outline" title={t('entries.noCollections')}>
            <Button
              variant="filled"
              icon="add"
              label={t('collections.new')}
              onPress={() => router.push('/collection/new')}
            />
          </EmptyState>
        </Screen>
      ) : (
        <AssignForm
          entry={data.entry}
          collections={data.collections}
          categories={data.categories}
        />
      )}
    </>
  );
}

function AssignForm({
  entry,
  collections,
  categories,
}: {
  entry: Entry;
  collections: Collection[];
  categories: Category[];
}) {
  const c = useThemeColors();
  const { t } = useTranslation();
  const { entries } = useCatalogServices();
  const current = entry.placement.kind === 'assigned' ? entry.placement : undefined;

  // Archived categories are not offered, except the one the entry already has (O-025).
  const offered = categories.filter((cat) => !cat.archivedAt || cat.id === current?.categoryId);
  const [collectionId, setCollectionId] = useState(
    current && collections.some((item) => item.id === current.collectionId)
      ? current.collectionId
      : collections[0].id,
  );
  const [categoryId, setCategoryId] = useState(current?.categoryId ?? offered[0]?.id ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await entries.update(entry.id, { placement: assignedTo(collectionId, categoryId) });
      router.back();
    } catch (caught) {
      setError(errorMessage(caught, t));
      setSaving(false);
    }
  };

  return (
    <Screen
      footer={
        <Button
          stretch
          variant="filled"
          icon="checkmark"
          label={t('common.save')}
          onPress={save}
          disabled={saving}
        />
      }>
      {/* What is being placed, so the choice below has its subject in view. */}
      <Text style={[typography.title, { color: c.textPrimary }]} numberOfLines={3}>
        {entry.title}
      </Text>
      <Section label={t('entries.collection')}>
        <OptionGroup
          accessibilityLabel={t('entries.collection')}
          options={collections.map((item) => ({ value: item.id, label: item.name }))}
          value={collectionId}
          onChange={setCollectionId}
        />
      </Section>
      <Section label={t('entries.form.category')}>
        <OptionGroup
          accessibilityLabel={t('entries.form.category')}
          options={offered.map((cat) => ({ value: cat.id, label: categoryName(cat, t) }))}
          value={categoryId}
          onChange={setCategoryId}
        />
        {current ? (
          <Text style={[styles.hint, { color: c.textSecondary }]}>
            {t('entries.statusResetHint')}
          </Text>
        ) : null}
      </Section>
      {error ? <InlineMessage message={error} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hint: {
    ...typography.caption,
  },
});
