import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { Button } from '@/components/button';
import { EmptyState, FadeIn, LoadingView } from '@/components/feedback';
import { Group, Screen, Section } from '@/components/layout';
import type { Entry } from '@/domain/entries';
import { Icon } from '@/design-system/icons';
import { animateNextLayout, useReducedMotion } from '@/design-system/motion';
import { radius, spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { useCatalogData } from '@/features/catalog/catalog-services';
import { ListRow } from '@/features/catalog/list-row';
import { useTranslation } from '@/localization/localization-provider';

import { entryBadges } from './entry-display';
import { formatDay } from './entry-format';

/**
 * The Quick Capture Inbox (B-007, FR-031, FR-035): system-managed, so it cannot be renamed,
 * archived, or deleted. Each row says when it was captured and has its own Assign shortcut, so
 * sorting a pile takes one tap per entry (FR-032).
 */
export function InboxScreen() {
  const c = useThemeColors();
  const { t, language } = useTranslation();
  const reduced = useReducedMotion();
  const [showArchived, setShowArchived] = useState(false);
  const { data } = useCatalogData(async ({ entries }) => ({
    active: await entries.listInbox({ archived: false }),
    archived: await entries.listInbox({ archived: true }),
  }));

  if (!data) return <LoadingView />;

  const row = (entry: Entry, sortable: boolean) => (
    <ListRow
      key={entry.id}
      icon="file-tray-outline"
      title={entry.title}
      meta={t('inbox.capturedOn', { date: formatDay(entry.createdAt, language) })}
      badges={entryBadges(entry, t)}
      onPress={() => router.push(`/entry/${entry.id}`)}
      trailing={sortable ? <AssignShortcut entry={entry} /> : undefined}
    />
  );

  return (
    <Screen>
      <Text style={[typography.body, { color: c.textSecondary }]}>{t('inbox.intro')}</Text>
      <FadeIn>
        {data.active.length === 0 ? (
          <EmptyState icon="file-tray-outline" title={t('inbox.empty')} />
        ) : (
          <Group>{data.active.map((entry) => row(entry, true))}</Group>
        )}
      </FadeIn>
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
          data.archived.length === 0 ? (
            <EmptyState compact icon="archive-outline" title={t('entries.noArchived')} />
          ) : (
            <Group>{data.archived.map((entry) => row(entry, false))}</Group>
          )
        ) : null}
      </Section>
    </Screen>
  );
}

/** Opens Assign for one entry straight from the list. */
function AssignShortcut({ entry }: { entry: Entry }) {
  const c = useThemeColors();
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('inbox.assignEntry', { title: entry.title })}
      hitSlop={4}
      onPress={() => router.push(`/entry/${entry.id}/assign`)}
      style={({ pressed }) => [
        styles.assign,
        { borderColor: c.primary },
        pressed && styles.pressed,
      ]}>
      <Icon name="folder-open-outline" size={18} color={c.primary} />
      <Text style={[styles.assignLabel, { color: c.primary }]}>{t('entries.assign')}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  assign: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm + 4,
    marginRight: spacing.sm + 4,
    borderWidth: 1.5,
    borderRadius: radius.pill,
  },
  assignLabel: {
    ...typography.caption,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.6,
  },
});
