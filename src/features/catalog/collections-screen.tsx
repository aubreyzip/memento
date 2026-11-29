import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { EmptyState, ErrorState, LoadingState, SectionHeader } from '@/components/screen-states';
import type { Collection, CollectionType } from '@/domain/catalog';
import { animateNextLayout, useReducedMotion } from '@/design-system/motion';
import { spacing } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { QUICK_ADD_CLEARANCE, QuickAddButton } from '@/features/capture/quick-add-button';
import { collectionTypeName } from '@/localization/catalog-names';
import { useTranslation } from '@/localization/localization-provider';

import { collectionAccent, collectionIcon } from './catalog-display';
import { useCatalogData } from './catalog-services';
import { ListRow } from './list-row';

/**
 * The Collections area (FR-010). The Inbox comes first, then the collections; creating one is
 * next to the list heading. Archived collections and the rarely used catalog management sit
 * below as quiet actions.
 */
export function CollectionsScreen() {
  const c = useThemeColors();
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const [showArchived, setShowArchived] = useState(false);
  const { data, failed, reload } = useCatalogData(
    async ({ collections, collectionTypes, entries }) => ({
      inboxCount: (await entries.listInbox({ archived: false })).length,
      active: await collections.list({ archived: false }),
      archived: await collections.list({ archived: true }),
      types: new Map((await collectionTypes.listAll()).map((type) => [type.id, type])),
    }),
  );

  if (!data) return failed ? <ErrorState onRetry={reload} /> : <LoadingState />;

  const row = (collection: Collection, type: CollectionType | undefined) => (
    <ListRow
      key={collection.id}
      icon={collectionIcon(collection, type)}
      title={collection.name}
      subtitle={type ? collectionTypeName(type, t) : undefined}
      accent={collectionAccent(collection, type)}
      onPress={() => router.push(`/collection/${collection.id}`)}
    />
  );
  const newCollection = () => router.push('/collection/new');

  return (
    <View style={[styles.fill, { backgroundColor: c.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* The Inbox is system-managed: listed first, never edited or deleted (FR-035). */}
        <ListRow
          icon={data.inboxCount > 0 ? 'file-tray-full-outline' : 'file-tray-outline'}
          title={t('inbox.title')}
          subtitle={
            data.inboxCount > 0 ? t('inbox.toSort', { count: data.inboxCount }) : t('inbox.clear')
          }
          onPress={() => router.push('/inbox')}
        />

        <View style={styles.list}>
          <SectionHeader
            title={t('collections.heading')}
            action={
              data.active.length > 0 ? (
                <Button
                  variant="text"
                  icon="add"
                  label={t('collections.new')}
                  onPress={newCollection}
                />
              ) : undefined
            }
          />
          {data.active.length === 0 ? (
            <EmptyState
              compact
              icon="albums-outline"
              title={t('collections.emptyTitle')}
              body={t('collections.empty')}>
              <Button
                variant="filled"
                icon="add"
                label={t('collections.new')}
                onPress={newCollection}
              />
            </EmptyState>
          ) : (
            data.active.map((collection) => row(collection, data.types.get(collection.typeId)))
          )}
        </View>

        {showArchived ? (
          <View style={styles.list}>
            <SectionHeader title={t('collections.archivedHeading')} />
            {data.archived.length === 0 ? (
              <EmptyState compact icon="archive-outline" title={t('collections.noArchived')} />
            ) : (
              data.archived.map((collection) => row(collection, data.types.get(collection.typeId)))
            )}
          </View>
        ) : null}

        <View style={styles.quiet}>
          <Button
            variant="text"
            label={showArchived ? t('collections.hideArchived') : t('collections.showArchived')}
            icon={showArchived ? 'chevron-up' : 'archive-outline'}
            onPress={() => {
              animateNextLayout(reduced);
              setShowArchived((shown) => !shown);
            }}
          />
          <Button
            variant="text"
            icon="options-outline"
            label={t('collections.manageCatalog')}
            onPress={() => router.push('/catalog')}
          />
        </View>
      </ScrollView>
      <QuickAddButton />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  content: {
    padding: spacing.md,
    paddingBottom: QUICK_ADD_CLEARANCE,
    gap: spacing.lg,
  },
  list: {
    gap: spacing.sm,
  },
  quiet: {
    alignItems: 'flex-start',
  },
});
