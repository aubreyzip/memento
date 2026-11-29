import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { EmptyState, ErrorState, LoadingState, SectionHeader } from '@/components/screen-states';
import type { Entry } from '@/domain/entries';
import { animateNextLayout, useReducedMotion } from '@/design-system/motion';
import { spacing } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { useCatalogData } from '@/features/catalog/catalog-services';
import { ListRow } from '@/features/catalog/list-row';
import { useTranslation } from '@/localization/localization-provider';

import { entryBadges } from './entry-display';

/**
 * The Quick Capture Inbox (B-007, FR-031, FR-035): system-managed, so it cannot be renamed,
 * archived, or deleted. Entries leave it by being assigned from their entry screen.
 */
export function InboxScreen() {
  const c = useThemeColors();
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const [showArchived, setShowArchived] = useState(false);
  const { data, failed, reload } = useCatalogData(async ({ entries }) => ({
    active: await entries.listInbox({ archived: false }),
    archived: await entries.listInbox({ archived: true }),
  }));

  if (!data) return failed ? <ErrorState onRetry={reload} /> : <LoadingState />;

  const row = (entry: Entry) => (
    <ListRow
      key={entry.id}
      icon="document-text-outline"
      title={entry.title}
      badges={entryBadges(entry, t)}
      onPress={() => router.push(`/entry/${entry.id}`)}
    />
  );

  return (
    <ScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.content}>
      {data.active.length === 0 ? (
        <EmptyState
          icon="file-tray-outline"
          title={t('inbox.emptyTitle')}
          body={t('inbox.emptyBody')}>
          <Button
            variant="filled"
            icon="add"
            label={t('quickAdd.label')}
            onPress={() => router.push('/capture')}
          />
        </EmptyState>
      ) : (
        <View style={styles.list}>
          <SectionHeader title={t('inbox.toSort', { count: data.active.length })} />
          {data.active.map(row)}
        </View>
      )}
      {showArchived ? (
        <View style={styles.list}>
          <SectionHeader title={t('entries.archivedHeading')} />
          {data.archived.length === 0 ? (
            <EmptyState compact icon="archive-outline" title={t('entries.noArchived')} />
          ) : (
            data.archived.map(row)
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
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.lg,
  },
  list: {
    gap: spacing.sm,
  },
  quiet: {
    alignItems: 'flex-start',
  },
});
