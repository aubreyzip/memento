import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ActionRow } from '@/components/action-row';
import { Button } from '@/components/button';
import { EmptyState, FadeIn, LoadingView } from '@/components/feedback';
import { Group, Screen, ScreenHeader, Section } from '@/components/layout';
import type { Collection, CollectionType } from '@/domain/catalog';
import { animateNextLayout, useReducedMotion } from '@/design-system/motion';
import { spacing } from '@/design-system/tokens';
import { collectionTypeName } from '@/localization/catalog-names';
import { useTranslation } from '@/localization/localization-provider';

import { collectionAccent, collectionIcon } from './catalog-display';
import { useCatalogData } from './catalog-services';
import { ListRow } from './list-row';

/**
 * The Collections area (FR-010): the system Inbox on top, then active collections with their
 * live entry counts; archived ones behind a quiet toggle at the end.
 */
export function CollectionsScreen() {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const [showArchived, setShowArchived] = useState(false);
  const { data } = useCatalogData(async ({ collections, collectionTypes, entries }) => {
    const activeCount = async (id: string) =>
      (await entries.listInCollection(id, { archived: false })).length;
    const withCounts = async (list: Collection[]) =>
      Promise.all(
        list.map(async (collection) => ({ collection, count: await activeCount(collection.id) })),
      );
    return {
      inboxCount: (await entries.listInbox({ archived: false })).length,
      active: await withCounts(await collections.list({ archived: false })),
      archived: await withCounts(await collections.list({ archived: true })),
      types: new Map((await collectionTypes.listAll()).map((type) => [type.id, type])),
    };
  });

  if (!data) return <LoadingView />;

  const row = ({ collection, count }: { collection: Collection; count: number }) => {
    const type: CollectionType | undefined = data.types.get(collection.typeId);
    return (
      <ListRow
        key={collection.id}
        icon={collectionIcon(collection, type)}
        title={collection.name}
        subtitle={type ? collectionTypeName(type, t) : undefined}
        meta={t('collections.entryCount', { count })}
        accent={collectionAccent(collection, type)}
        onPress={() => router.push(`/collection/${collection.id}`)}
      />
    );
  };

  const toggleArchived = () => {
    animateNextLayout(reduced);
    setShowArchived((shown) => !shown);
  };

  return (
    <Screen tab>
      <ScreenHeader title={t('nav.collections')} />
      <View style={styles.actions}>
        <Button
          variant="filled"
          icon="add"
          label={t('collections.new')}
          onPress={() => router.push('/collection/new')}
        />
      </View>

      <FadeIn>
        {/* The Inbox is system-managed: listed first, never edited or deleted (FR-035). */}
        <Group>
          <ListRow
            icon="file-tray-outline"
            title={t('inbox.title')}
            subtitle={t('inbox.count', { count: data.inboxCount })}
            onPress={() => router.push('/inbox')}
          />
        </Group>
      </FadeIn>

      <FadeIn delay={60}>
        {data.active.length === 0 ? (
          <EmptyState icon="albums-outline" title={t('collections.empty')} />
        ) : (
          <Group>{data.active.map(row)}</Group>
        )}
      </FadeIn>

      <Section>
        <Button
          variant="quiet"
          label={showArchived ? t('collections.hideArchived') : t('collections.showArchived')}
          icon={showArchived ? 'chevron-up' : 'chevron-down'}
          onPress={toggleArchived}
        />
        {showArchived ? (
          <Section label={t('collections.archivedHeading')}>
            {data.archived.length === 0 ? (
              <EmptyState compact icon="archive-outline" title={t('collections.noArchived')} />
            ) : (
              <Group>{data.archived.map(row)}</Group>
            )}
          </Section>
        ) : null}
      </Section>

      {/* Setting up types and categories is occasional housekeeping, kept apart from the list. */}
      <Section label={t('common.manage')}>
        <Group>
          <ActionRow
            icon="options-outline"
            label={t('collections.manageCatalog')}
            onPress={() => router.push('/catalog')}
          />
        </Group>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
});
