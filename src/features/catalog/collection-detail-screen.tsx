import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ActionSheet } from '@/components/action-sheet';
import { Button } from '@/components/button';
import { IconButton } from '@/components/icon-button';
import { EmptyState, ErrorState, LoadingState, SectionHeader } from '@/components/screen-states';
import { useToast } from '@/components/toast';
import type { Category } from '@/domain/catalog';
import type { Entry } from '@/domain/entries';
import { Icon } from '@/design-system/icons';
import { animateNextLayout, useReducedMotion } from '@/design-system/motion';
import { radius, spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { entryBadges, taskCompletion } from '@/features/entries/entry-display';
import { categoryName, collectionTypeName } from '@/localization/catalog-names';
import { useTranslation } from '@/localization/localization-provider';

import { categoryIcon, collectionAccent, collectionIcon } from './catalog-display';
import { useCatalogData, useCatalogServices } from './catalog-services';
import { errorMessage } from './error-message';
import { ListRow } from './list-row';

/**
 * One collection (FR-010, FR-016, FR-040). Adding an entry is the main action. Edit is in the
 * header; archive and delete are under "More", with delete set apart and confirmed. Tasks can be
 * completed from the list, with Undo.
 */
export function CollectionDetailScreen({ id }: { id: string }) {
  const c = useThemeColors();
  const { t } = useTranslation();
  const toast = useToast();
  const reduced = useReducedMotion();
  const { collections, entries, photos } = useCatalogServices();
  const [actionError, setActionError] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const { data, failed, reload } = useCatalogData(
    async ({ collections, collectionTypes, entries, categories }) => {
      const collection = await collections.get(id);
      return {
        collection,
        type: collection && (await collectionTypes.get(collection.typeId)),
        entries: await entries.listInCollection(id, { archived: false }),
        archivedEntries: await entries.listInCollection(id, { archived: true }),
        categories: new Map((await categories.listAll()).map((cat) => [cat.id, cat])),
      };
    },
  );

  if (!data) return failed ? <ErrorState onRetry={reload} /> : <LoadingState />;
  const { collection, type, categories } = data;
  if (!collection) {
    return (
      <EmptyState icon="help-circle-outline" title={t('errors.not-found')}>
        <Button label={t('common.goBack')} onPress={() => router.back()} />
      </EmptyState>
    );
  }

  const run = async (action: () => Promise<void>) => {
    setActionError(null);
    try {
      await action();
    } catch (error) {
      setActionError(errorMessage(error, t));
    }
  };
  const change = (action: () => Promise<unknown>) =>
    run(async () => {
      await action();
      animateNextLayout(reduced);
      reload();
    });

  const setArchived = (archived: boolean) =>
    change(async () => {
      await collections.setArchived(collection.id, archived);
      toast.show(
        archived ? t('collections.archivedToast') : t('collections.restoredToast'),
        archived ? { label: t('common.undo'), onPress: () => setArchived(false) } : undefined,
      );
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
                toast.show(t('collections.deletedToast', { name: collection.name }));
                router.back();
              }),
          },
        ],
      );
    });

  const toggleTask = (entry: Entry, category: Category | undefined) => {
    const task = taskCompletion(entry, category?.templateKey ?? null);
    if (!task) return;
    const previous = entry.status;
    change(async () => {
      await entries.update(entry.id, { status: task.next });
      toast.show(
        task.done
          ? t('entries.reopenedToast')
          : t('entries.completedToast', { title: entry.title }),
        {
          label: t('common.undo'),
          onPress: () => change(() => entries.update(entry.id, { status: previous })),
        },
      );
    });
  };

  const entryRow = (entry: Entry) => {
    const category =
      entry.placement.kind === 'assigned' ? categories.get(entry.placement.categoryId) : undefined;
    const task = taskCompletion(entry, category?.templateKey ?? null);
    return (
      <ListRow
        key={entry.id}
        icon={category ? categoryIcon(category) : 'document-text-outline'}
        title={entry.title}
        subtitle={category ? categoryName(category, t) : undefined}
        badges={entryBadges(entry, t)}
        done={task?.done ?? false}
        onPress={() => router.push(`/entry/${entry.id}`)}
        trailing={
          task ? (
            <IconButton
              role="checkbox"
              icon={task.done ? 'checkbox' : 'square-outline'}
              selected={task.done}
              label={t('entries.completeCheckbox', { title: entry.title })}
              onPress={() => toggleTask(entry, category)}
            />
          ) : undefined
        }
      />
    );
  };

  const accent = collectionAccent(collection, type);
  const archived = Boolean(collection.archivedAt);
  return (
    <>
      <Stack.Screen
        options={{
          title: collection.name,
          headerRight: () => (
            <View style={styles.headerActions}>
              <IconButton
                icon="create-outline"
                label={t('common.edit')}
                onPress={() => router.push(`/collection/${collection.id}/edit`)}
              />
              <IconButton
                icon="ellipsis-vertical"
                label={t('common.moreActions')}
                onPress={() => setMenuOpen(true)}
              />
            </View>
          ),
        }}
      />
      <ScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View style={[styles.badge, { backgroundColor: c.surface }]}>
            <Icon name={collectionIcon(collection, type)} size={28} color={c.primary} />
          </View>
          <View style={styles.headerText}>
            <Text accessibilityRole="header" style={[styles.name, { color: c.textPrimary }]}>
              {collection.name}
            </Text>
            {type ? (
              <Text style={[styles.type, { color: c.textSecondary }]}>
                {collectionTypeName(type, t)}
              </Text>
            ) : null}
          </View>
          {accent ? (
            <View style={[styles.swatch, { backgroundColor: accent, borderColor: c.border }]} />
          ) : null}
        </View>

        {archived ? (
          <View style={[styles.notice, { borderColor: c.primary }]}>
            <Icon name="archive-outline" size={20} color={c.primary} />
            <Text style={[styles.noticeText, { color: c.textPrimary }]}>
              {t('collections.detail.archivedNotice')}
            </Text>
            <Button variant="text" label={t('common.restore')} onPress={() => setArchived(false)} />
          </View>
        ) : null}
        {collection.description ? (
          <Text style={[styles.description, { color: c.textPrimary }]}>
            {collection.description}
          </Text>
        ) : null}

        {actionError ? (
          <Text accessibilityLiveRegion="polite" style={[styles.error, { color: c.primary }]}>
            {actionError}
          </Text>
        ) : null}

        {archived ? null : (
          <Button
            variant="filled"
            icon="add"
            stretch
            label={t('entries.new')}
            onPress={() =>
              router.push({ pathname: '/entry/new', params: { collectionId: collection.id } })
            }
          />
        )}

        <View style={styles.list}>
          <SectionHeader title={t('entries.heading')} />
          {data.entries.length === 0 ? (
            <EmptyState
              compact
              icon="document-text-outline"
              title={t('entries.emptyTitle')}
              body={archived ? undefined : t('entries.emptyBody')}
            />
          ) : (
            data.entries.map(entryRow)
          )}
        </View>

        {showArchived ? (
          <View style={styles.list}>
            <SectionHeader title={t('entries.archivedHeading')} />
            {data.archivedEntries.length === 0 ? (
              <EmptyState compact icon="archive-outline" title={t('entries.noArchived')} />
            ) : (
              data.archivedEntries.map(entryRow)
            )}
          </View>
        ) : null}
        <View style={styles.quiet}>
          <Button
            variant="text"
            label={showArchived ? t('entries.hideArchived') : t('entries.showArchived')}
            icon={showArchived ? 'chevron-up' : 'archive-outline'}
            onPress={() => {
              animateNextLayout(reduced);
              setShowArchived((shown) => !shown);
            }}
          />
        </View>
      </ScrollView>
      <ActionSheet
        visible={menuOpen}
        title={collection.name}
        onClose={() => setMenuOpen(false)}
        actions={[
          archived
            ? {
                label: t('common.restore'),
                icon: 'arrow-undo-outline',
                onPress: () => setArchived(false),
              }
            : {
                label: t('common.archive'),
                icon: 'archive-outline',
                onPress: () => setArchived(true),
              },
          {
            label: t('common.delete'),
            icon: 'trash-outline',
            destructive: true,
            onPress: confirmDelete,
          },
        ]}
      />
    </>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.lg,
  },
  headerActions: {
    flexDirection: 'row',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  badge: {
    width: 52,
    height: 52,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
  },
  name: {
    ...typography.title,
  },
  type: {
    ...typography.caption,
  },
  swatch: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingLeft: spacing.md,
    paddingVertical: spacing.xs,
  },
  noticeText: {
    ...typography.caption,
    flex: 1,
  },
  description: {
    ...typography.body,
  },
  list: {
    gap: spacing.sm,
  },
  quiet: {
    alignItems: 'flex-start',
  },
  error: {
    ...typography.caption,
    fontWeight: '600',
  },
});
