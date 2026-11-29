import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ActionSheet, type SheetAction } from '@/components/action-sheet';
import { Button } from '@/components/button';
import { IconButton } from '@/components/icon-button';
import { OptionGroup } from '@/components/option-group';
import { EmptyState, ErrorState, LoadingState, SectionHeader } from '@/components/screen-states';
import { useToast } from '@/components/toast';
import { toIsoDate } from '@/domain/dates';
import { INBOX } from '@/domain/entry-placement';
import { templateRule } from '@/domain/entry-templates';
import { Icon } from '@/design-system/icons';
import { animateNextLayout, useReducedMotion } from '@/design-system/motion';
import { radius, spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { categoryIcon } from '@/features/catalog/catalog-display';
import { useCatalogData, useCatalogServices } from '@/features/catalog/catalog-services';
import { errorMessage } from '@/features/catalog/error-message';
import { PhotoSection } from '@/features/photos/photo-section';
import { categoryName } from '@/localization/catalog-names';
import { useTranslation } from '@/localization/localization-provider';

import { entryDetailItems, statusLabel, type DetailItem } from './entry-display';

/**
 * One entry (FR-040 to FR-047). Reading comes first: status, then the stored values as labeled
 * rows (shown even when the current template would not offer them, O-022), description, photos,
 * links, and tags. Pin and Edit are in the header; the rest is under "More". An Inbox entry's
 * main action is Assign.
 */
export function EntryDetailScreen({ id }: { id: string }) {
  const c = useThemeColors();
  const { t, language } = useTranslation();
  const toast = useToast();
  const reduced = useReducedMotion();
  const { entries, photos } = useCatalogServices();
  const [actionError, setActionError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const { data, failed, reload } = useCatalogData(async ({ entries, categories, collections }) => {
    const entry = await entries.get(id);
    const assigned = entry?.placement.kind === 'assigned' ? entry.placement : undefined;
    return {
      entry,
      links: entry ? await entries.links(entry.id) : [],
      tags: entry ? await entries.tags(entry.id) : [],
      category: assigned && (await categories.get(assigned.categoryId)),
      collection: assigned && (await collections.get(assigned.collectionId)),
    };
  });

  if (!data) return failed ? <ErrorState onRetry={reload} /> : <LoadingState />;
  const { entry, category, collection, links, tags } = data;
  if (!entry) {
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

  const isInbox = entry.placement.kind === 'inbox';
  const archived = Boolean(entry.archivedAt);

  const togglePin = () =>
    change(async () => {
      await entries.setPinned(entry.id, !entry.isPinned);
      toast.show(entry.isPinned ? t('entries.unpinnedToast') : t('entries.pinnedToast'));
    });

  const setArchived = (next: boolean) =>
    change(async () => {
      await entries.setArchived(entry.id, next);
      toast.show(
        next ? t('entries.archivedToast') : t('entries.restoredToast'),
        next ? { label: t('common.undo'), onPress: () => setArchived(false) } : undefined,
      );
    });

  // FR-033: back to the Inbox; the status is cleared (O-021), so ask first.
  const confirmMoveToInbox = () =>
    Alert.alert(
      t('entries.moveToInboxTitle'),
      t('entries.moveToInboxBody', { title: entry.title }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('entries.moveToInbox'),
          onPress: () =>
            change(async () => {
              await entries.update(entry.id, { placement: INBOX });
              toast.show(t('entries.movedToInboxToast'));
            }),
        },
      ],
    );

  const confirmDelete = () =>
    Alert.alert(t('entries.delete.title'), t('entries.delete.body', { title: entry.title }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () =>
          run(async () => {
            await photos.deleteEntry(entry.id);
            toast.show(t('entries.deletedToast'));
            router.back();
          }),
      },
    ]);

  const openAssign = () => router.push(`/entry/${entry.id}/assign`);
  const placementActions: SheetAction[] = isInbox
    ? []
    : [
        { label: t('entries.move'), icon: 'swap-horizontal-outline', onPress: openAssign },
        { label: t('entries.moveToInbox'), icon: 'file-tray-outline', onPress: confirmMoveToInbox },
      ];
  const sheetActions: SheetAction[] = [
    ...placementActions,
    archived
      ? {
          label: t('common.restore'),
          icon: 'arrow-undo-outline',
          onPress: () => setArchived(false),
        }
      : { label: t('common.archive'), icon: 'archive-outline', onPress: () => setArchived(true) },
    { label: t('common.delete'), icon: 'trash-outline', destructive: true, onPress: confirmDelete },
  ];

  const statuses = templateRule(category?.templateKey ?? null).statuses;
  const place = [collection?.name, category ? categoryName(category, t) : undefined]
    .filter(Boolean)
    .join(' · ');
  const details = entryDetailItems(
    entry,
    category?.templateKey ?? null,
    t,
    language,
    toIsoDate(new Date()),
  );

  return (
    <>
      <Stack.Screen
        options={{
          title: entry.title,
          headerRight: () => (
            <View style={styles.headerActions}>
              <IconButton
                icon={entry.isPinned ? 'pin' : 'pin-outline'}
                label={entry.isPinned ? t('entries.unpin') : t('entries.pin')}
                selected={entry.isPinned}
                onPress={togglePin}
              />
              <IconButton
                icon="create-outline"
                label={t('common.edit')}
                onPress={() => router.push(`/entry/${entry.id}/edit`)}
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
          <View style={[styles.iconBadge, { backgroundColor: c.surface }]}>
            <Icon
              name={category ? categoryIcon(category) : 'file-tray-outline'}
              size={28}
              color={c.primary}
            />
          </View>
          <View style={styles.headerText}>
            <Text accessibilityRole="header" style={[styles.title, { color: c.textPrimary }]}>
              {entry.title}
            </Text>
            <Text style={[styles.place, { color: c.textSecondary }]}>
              {place || t('entries.inbox')}
            </Text>
            {entry.isPinned ? (
              <Text style={[styles.badge, { color: c.primary, borderColor: c.primary }]}>
                {t('entries.pinned')}
              </Text>
            ) : null}
          </View>
        </View>

        {archived ? (
          <View style={[styles.notice, { borderColor: c.primary }]}>
            <Icon name="archive-outline" size={20} color={c.primary} />
            <Text style={[styles.noticeText, { color: c.textPrimary }]}>
              {t('entries.detail.archivedNotice')}
            </Text>
            <Button variant="text" label={t('common.restore')} onPress={() => setArchived(false)} />
          </View>
        ) : null}

        {isInbox ? (
          <Button
            variant="filled"
            icon="folder-open-outline"
            stretch
            label={t('entries.assignPrimary')}
            onPress={openAssign}
          />
        ) : null}

        {actionError ? (
          <Text accessibilityLiveRegion="polite" style={[styles.error, { color: c.primary }]}>
            {actionError}
          </Text>
        ) : null}

        {entry.status && statuses.length > 0 ? (
          <View style={styles.section}>
            <Text style={[styles.label, { color: c.textPrimary }]}>{t('entries.form.status')}</Text>
            <OptionGroup
              accessibilityLabel={t('entries.form.status')}
              options={statuses.map((status) => ({ value: status, label: statusLabel(status, t) }))}
              value={entry.status}
              onChange={(status) => change(() => entries.update(entry.id, { status }))}
            />
          </View>
        ) : null}

        {details.length > 0 ? (
          <View style={[styles.card, { backgroundColor: c.surface }]}>
            {details.map((item) => (
              <DetailRow key={item.key} item={item} />
            ))}
          </View>
        ) : null}

        {entry.description ? (
          <Text style={[styles.description, { color: c.textPrimary }]}>{entry.description}</Text>
        ) : null}

        <PhotoSection entryId={entry.id} />

        {links.length > 0 ? (
          <View style={styles.section}>
            <SectionHeader title={t('entries.detail.links')} />
            {links.map((link) => (
              <Text
                key={link.id}
                accessibilityRole="link"
                onPress={() => run(() => Linking.openURL(link.url))}
                style={[styles.link, { color: c.primary }]}>
                {link.title ?? link.url}
              </Text>
            ))}
          </View>
        ) : null}
        {tags.length > 0 ? (
          <View style={styles.section}>
            <SectionHeader title={t('entries.detail.tags')} />
            <View style={styles.tags}>
              {tags.map((tag) => (
                <Text
                  key={tag.id}
                  style={[styles.badge, { color: c.primary, borderColor: c.primary }]}>
                  {tag.name}
                </Text>
              ))}
            </View>
          </View>
        ) : null}
      </ScrollView>
      <ActionSheet
        visible={menuOpen}
        title={entry.title}
        actions={sheetActions}
        onClose={() => setMenuOpen(false)}
      />
    </>
  );
}

/** A stored value as one readable line for screen readers: "Due date: 31 Jan 2099". */
function DetailRow({ item }: { item: DetailItem }) {
  const c = useThemeColors();
  const { t } = useTranslation();
  return (
    <View
      accessible
      accessibilityLabel={t('entries.detail.field', { label: item.label, value: item.value })}
      style={styles.detailRow}>
      <Icon name={item.icon} size={20} color={c.primary} />
      <View style={styles.detailText}>
        <Text style={[styles.detailLabel, { color: c.textSecondary }]}>{item.label}</Text>
        <Text style={[styles.detailValue, { color: c.textPrimary }]}>{item.value}</Text>
      </View>
    </View>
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
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  iconBadge: {
    width: 52,
    height: 52,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  title: {
    ...typography.title,
  },
  place: {
    ...typography.caption,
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
  badge: {
    alignSelf: 'flex-start',
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginTop: spacing.xs,
  },
  label: {
    ...typography.label,
  },
  section: {
    gap: spacing.xs,
  },
  card: {
    borderRadius: radius.md,
    paddingVertical: spacing.xs,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  detailText: {
    flex: 1,
  },
  detailLabel: {
    ...typography.caption,
  },
  detailValue: {
    ...typography.bodyStrong,
  },
  link: {
    ...typography.body,
    textDecorationLine: 'underline',
    paddingVertical: spacing.sm,
  },
  tags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  description: {
    ...typography.body,
  },
  error: {
    ...typography.caption,
    fontWeight: '600',
  },
});
