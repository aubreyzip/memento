import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { ActionRow } from '@/components/action-row';
import { Button } from '@/components/button';
import { EmptyState, FadeIn, InlineMessage, LoadingView } from '@/components/feedback';
import { Group, Screen, ScreenHeader, Section } from '@/components/layout';
import type { Category } from '@/domain/catalog';
import type { Entry } from '@/domain/entries';
import { IconTile } from '@/design-system/icon-tile';
import { animateNextLayout, useReducedMotion } from '@/design-system/motion';
import { spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { entryBadges, entryRowMeta } from '@/features/entries/entry-display';
import { categoryName, collectionTypeName } from '@/localization/catalog-names';
import { useTranslation } from '@/localization/localization-provider';

import { categoryIcon, collectionAccent, collectionIcon } from './catalog-display';
import { useCatalogData, useCatalogServices } from './catalog-services';
import { errorMessage } from './error-message';
import { ListRow } from './list-row';

/**
 * One collection (FR-010, FR-016, FR-040): who or what it is, then its entries grouped the way
 * people look for them: pinned first, then by category in the catalog's order. Housekeeping
 * (Archive, Export, Delete) sits apart, under "Manage".
 */
export function CollectionDetailScreen({ id }: { id: string }) {
  const c = useThemeColors();
  const { t, language } = useTranslation();
  const reduced = useReducedMotion();
  const { collections, photos } = useCatalogServices();
  const [actionError, setActionError] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const { data, reload } = useCatalogData(
    async ({ collections, collectionTypes, entries, categories }) => {
      const collection = await collections.get(id);
      return {
        collection,
        type: collection && (await collectionTypes.get(collection.typeId)),
        entries: await entries.listInCollection(id, { archived: false }),
        archivedEntries: await entries.listInCollection(id, { archived: true }),
        categories: await categories.listAll(),
      };
    },
  );

  if (!data) return <LoadingView />;
  const { collection, type } = data;
  if (!collection) {
    return (
      <Screen>
        <EmptyState icon="help-circle-outline" title={t('errors.not-found')}>
          <Button label={t('common.goBack')} onPress={() => router.back()} />
        </EmptyState>
      </Screen>
    );
  }
  const categories = new Map(data.categories.map((category) => [category.id, category]));
  const categoryOf = (entry: Entry): Category | undefined =>
    entry.placement.kind === 'assigned' ? categories.get(entry.placement.categoryId) : undefined;

  const run = async (action: () => Promise<void>) => {
    setActionError(null);
    try {
      await action();
    } catch (error) {
      setActionError(errorMessage(error, t));
    }
  };

  const toggleArchived = () =>
    run(async () => {
      await collections.setArchived(collection.id, !collection.archivedAt);
      reload();
    });

  const confirmDelete = () =>
    run(async () => {
      const count = await collections.entryCount(collection.id);
      Alert.alert(
        t('collections.delete.title'),
        t('collections.delete.body', { name: collection.name, count }),
        [
          { text: t('common.cancel'), style: 'cancel' },
          {
            text: t('common.delete'),
            style: 'destructive',
            onPress: () =>
              run(async () => {
                await photos.deleteCollection(collection.id);
                router.back();
              }),
          },
        ],
      );
    });

  /** A row; `grouped` rows sit under their category heading, so the category is only spoken. */
  const entryRow = (entry: Entry, grouped: boolean) => {
    const category = categoryOf(entry);
    const name = category ? categoryName(category, t) : undefined;
    return (
      <ListRow
        key={entry.id}
        icon={category ? categoryIcon(category) : 'document-text-outline'}
        accent={category?.color}
        title={entry.title}
        subtitle={grouped ? undefined : name}
        context={grouped ? name : undefined}
        meta={entryRowMeta(entry, language) ?? undefined}
        badges={entryBadges(entry, t)}
        onPress={() => router.push(`/entry/${entry.id}`)}
      />
    );
  };

  // Pinned entries first; the rest under their category, in the catalog's order (FR-027).
  const pinned = data.entries.filter((entry) => entry.isPinned);
  const byCategory = data.categories
    .map((category) => ({
      category,
      entries: data.entries.filter(
        (entry) => !entry.isPinned && categoryOf(entry)?.id === category.id,
      ),
    }))
    .filter((group) => group.entries.length > 0);
  // Defensive: an entry whose category is not in the catalog list still shows, at the end.
  const unlisted = data.entries.filter((entry) => !entry.isPinned && !categoryOf(entry));

  const typeName = type ? collectionTypeName(type, t) : undefined;
  return (
    <Screen>
      {/* The large title below is the page title; the header keeps only the back button. */}
      <Stack.Screen options={{ title: collection.name, headerTitle: '' }} />
      <FadeIn>
        <View style={styles.hero}>
          <IconTile
            icon={collectionIcon(collection, type)}
            accent={collectionAccent(collection, type)}
            size={64}
          />
          <View style={styles.heroText}>
            <ScreenHeader size="title" title={collection.name} eyebrow={typeName} />
            <Text style={[typography.caption, { color: c.textSecondary }]}>
              {t('collections.entryCount', { count: data.entries.length })}
            </Text>
          </View>
        </View>
      </FadeIn>

      {collection.description ? (
        <Text style={[typography.body, { color: c.textPrimary }]}>{collection.description}</Text>
      ) : null}
      {collection.archivedAt ? (
        <InlineMessage tone="notice" message={t('collections.detail.archivedNotice')} />
      ) : null}
      {actionError ? <InlineMessage message={actionError} /> : null}

      <View style={styles.actions}>
        {collection.archivedAt ? null : (
          <Button
            variant="filled"
            icon="add"
            label={t('entries.new')}
            onPress={() =>
              router.push({ pathname: '/entry/new', params: { collectionId: collection.id } })
            }
          />
        )}
        <Button
          icon="create-outline"
          label={t('common.edit')}
          onPress={() => router.push(`/collection/${collection.id}/edit`)}
        />
      </View>

      {data.entries.length === 0 ? (
        <EmptyState
          icon="document-text-outline"
          title={t('entries.empty')}
          body={collection.archivedAt ? undefined : t('entries.emptyBody')}
        />
      ) : (
        <FadeIn delay={60}>
          <View style={styles.groups}>
            {pinned.length > 0 ? (
              <Section label={t('entries.pinned')}>
                <Group>{pinned.map((entry) => entryRow(entry, false))}</Group>
              </Section>
            ) : null}
            {byCategory.map(({ category, entries }) => (
              <Section
                key={category.id}
                label={categoryName(category, t)}
                trailing={
                  <Text style={[typography.caption, { color: c.textSecondary }]}>
                    {entries.length}
                  </Text>
                }>
                <Group>{entries.map((entry) => entryRow(entry, true))}</Group>
              </Section>
            ))}
            {unlisted.length > 0 ? (
              <Group>{unlisted.map((entry) => entryRow(entry, false))}</Group>
            ) : null}
          </View>
        </FadeIn>
      )}

      <Section>
        <Button
          variant="quiet"
          label={showArchived ? t('entries.hideArchived') : t('entries.showArchived')}
          icon={showArchived ? 'chevron-up' : 'chevron-down'}
          onPress={() => {
            animateNextLayout(reduced);
            setShowArchived((shown) => !shown);
          }}
        />
        {showArchived ? (
          data.archivedEntries.length === 0 ? (
            <EmptyState compact icon="archive-outline" title={t('entries.noArchived')} />
          ) : (
            <Group>{data.archivedEntries.map((entry) => entryRow(entry, false))}</Group>
          )
        ) : null}
      </Section>

      <Section label={t('common.manage')}>
        <Group>
          <ActionRow
            icon={collection.archivedAt ? 'arrow-undo-outline' : 'archive-outline'}
            label={collection.archivedAt ? t('common.restore') : t('common.archive')}
            onPress={toggleArchived}
          />
          <ActionRow
            icon="share-outline"
            label={t('exportCollection.title')}
            onPress={() => router.push(`/collection/${collection.id}/export`)}
          />
          <ActionRow icon="trash-outline" label={t('common.delete')} onPress={confirmDelete} />
        </Group>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  heroText: {
    flex: 1,
    gap: spacing.xs,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  groups: {
    gap: spacing.lg,
  },
});
