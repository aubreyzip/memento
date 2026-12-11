import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { EmptyState, FadeIn, LoadingView } from '@/components/feedback';
import { Group, Screen, Section } from '@/components/layout';
import type { Collection, CollectionType } from '@/domain/catalog';
import { DASHBOARD } from '@/domain/dashboard';
import { toIsoDate } from '@/domain/dates';
import type { Entry } from '@/domain/entries';
import { IconTile } from '@/design-system/icon-tile';
import { Icon } from '@/design-system/icons';
import { radius, spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { collectionAccent, collectionIcon } from '@/features/catalog/catalog-display';
import { useCatalogData } from '@/features/catalog/catalog-services';
import { formatDay } from '@/features/entries/entry-format';
import { loadLookup } from '@/features/search/search-lookup';
import { collectionTypeName } from '@/localization/catalog-names';
import { useTranslation } from '@/localization/localization-provider';

import { loadDashboardSection } from './dashboard-data';
import { DashboardSectionView } from './dashboard-section';

/** How many of the newest Inbox entries Home shows before "open the Inbox". */
const INBOX_PREVIEW = 3;

type ShelfItem = { collection: Collection; type: CollectionType | undefined; count: number };

/**
 * Home (FR-070, O-067): the wordmark, what is waiting in Quick notes, the dashboard sections
 * (Coming up, Needs attention, Pinned, Recently added), and a shelf of collections. A section
 * with nothing in it is hidden; when all are empty, one note says what fills them and points to Quick Add (FR-071, FR-076).
 */
export function HomeScreen() {
  const { t } = useTranslation();
  const c = useThemeColors();
  const { data } = useCatalogData(async (services) => {
    const { entries, collections, collectionTypes, dashboard } = services;
    const today = toIsoDate(new Date());
    const [types, active, counts, inbox, lookup, sections] = await Promise.all([
      collectionTypes.listAll(),
      collections.list({ archived: false }),
      dashboard.activeCountsByCollection(),
      entries.listInbox({ archived: false }),
      loadLookup(services),
      Promise.all(
        DASHBOARD.sections.map((section) =>
          loadDashboardSection(services, section, DASHBOARD.previewLimit, today),
        ),
      ),
    ]);
    const typeById = new Map(types.map((type) => [type.id, type]));
    const shelf: ShelfItem[] = active.map((collection) => ({
      collection,
      type: typeById.get(collection.typeId),
      count: counts.get(collection.id) ?? 0,
    }));
    return { inbox, shelf, lookup, sections, today };
  });

  if (!data) return <LoadingView />;
  const filled = data.sections.filter((section) => section.items.length > 0);

  return (
    <Screen tab>
      <FadeIn>
        <View style={styles.masthead}>
          <Text accessibilityRole="header" style={[typography.display, { color: c.textPrimary }]}>
            Memento
          </Text>
          <Text style={[styles.tagline, { color: c.textSecondary }]}>{t('app.tagline')}</Text>
        </View>
      </FadeIn>

      <FadeIn delay={60}>
        <InboxSection entries={data.inbox} />
      </FadeIn>

      <FadeIn delay={90}>
        {filled.length === 0 ? (
          <Group>
            <EmptyState
              compact
              icon="sparkles-outline"
              title={t('home.emptyTitle')}
              body={t('home.emptyBody')}
            />
          </Group>
        ) : (
          <View style={styles.sections}>
            {filled.map((section) => (
              <DashboardSectionView
                key={section.section}
                data={section}
                lookup={data.lookup}
                today={data.today}
              />
            ))}
          </View>
        )}
      </FadeIn>

      <FadeIn delay={120}>
        <Section
          label={t('home.yourCollections')}
          trailing={
            data.shelf.length > 0 ? (
              <Button
                variant="quiet"
                size="small"
                label={t('home.allCollections')}
                onPress={() => router.navigate('/collections')}
              />
            ) : null
          }>
          {data.shelf.length === 0 ? (
            <Group>
              <EmptyState compact icon="albums-outline" title={t('home.noCollections')}>
                <Button
                  icon="add"
                  label={t('home.createCollection')}
                  onPress={() => router.push('/collection/new')}
                />
              </EmptyState>
            </Group>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.shelfScroll}
              contentContainerStyle={styles.shelf}>
              {data.shelf.map((item) => (
                <CollectionCard key={item.collection.id} item={item} />
              ))}
            </ScrollView>
          )}
        </Section>
      </FadeIn>
    </Screen>
  );
}

/** The Inbox header (opens the Inbox) and its newest entries, or a calm "all sorted" line. */
function InboxSection({ entries }: { entries: Entry[] }) {
  const c = useThemeColors();
  const { t, language } = useTranslation();

  return (
    <Group>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('inbox.open', { count: entries.length })}
        onPress={() => router.push('/inbox')}
        style={({ pressed }) => [styles.inboxHeader, pressed && styles.pressed]}>
        <IconTile icon="file-tray-outline" size={40} />
        <Text style={[typography.heading, styles.grow, { color: c.textPrimary }]}>
          {t('inbox.title')}
        </Text>
        {/* The count only appears when something is waiting; "0" in a filled badge is noise. */}
        {entries.length > 0 ? (
          <View style={[styles.count, { backgroundColor: c.primary }]}>
            <Text style={[styles.countText, { color: c.onPrimary }]}>{entries.length}</Text>
          </View>
        ) : null}
        <Icon name="chevron-forward" size={18} color={c.textSecondary} />
      </Pressable>
      {entries.length === 0 ? (
        <Text style={[styles.inboxClear, { color: c.textSecondary }]}>{t('home.inboxClear')}</Text>
      ) : null}
      {entries.slice(0, INBOX_PREVIEW).map((entry) => {
        const captured = t('inbox.capturedOn', { date: formatDay(entry.createdAt, language) });
        return (
          <Pressable
            key={entry.id}
            accessibilityRole="button"
            accessibilityLabel={`${entry.title}, ${captured}`}
            onPress={() => router.push(`/entry/${entry.id}`)}
            style={({ pressed }) => [styles.preview, pressed && styles.pressed]}>
            <View style={[styles.bullet, { backgroundColor: c.primary }]} />
            <Text
              numberOfLines={1}
              style={[typography.body, styles.grow, { color: c.textPrimary }]}>
              {entry.title}
            </Text>
            <Text style={[typography.caption, { color: c.textSecondary }]}>
              {formatDay(entry.createdAt, language)}
            </Text>
          </Pressable>
        );
      })}
    </Group>
  );
}

/** A collection on the Home shelf: its face, name, type, and how many active entries it holds. */
function CollectionCard({ item }: { item: ShelfItem }) {
  const c = useThemeColors();
  const { t } = useTranslation();
  const { collection, type, count } = item;
  const typeName = type ? collectionTypeName(type, t) : undefined;
  const countText = t('collections.entryCount', { count });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[collection.name, typeName, countText].filter(Boolean).join(', ')}
      onPress={() => router.push(`/collection/${collection.id}`)}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: c.surface },
        pressed && styles.pressed,
      ]}>
      <IconTile
        icon={collectionIcon(collection, type)}
        accent={collectionAccent(collection, type)}
        size={48}
      />
      <Text numberOfLines={2} style={[typography.rowTitle, { color: c.textPrimary }]}>
        {collection.name}
      </Text>
      <Text numberOfLines={1} style={[typography.caption, { color: c.textSecondary }]}>
        {[typeName, countText].filter(Boolean).join(' · ')}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  masthead: {
    gap: spacing.xs,
    paddingTop: spacing.sm,
  },
  tagline: {
    ...typography.body,
  },
  grow: {
    flex: 1,
  },
  pressed: {
    opacity: 0.6,
  },
  inboxHeader: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 4,
  },
  count: {
    minWidth: 28,
    height: 28,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: {
    ...typography.caption,
    fontWeight: '700',
  },
  inboxClear: {
    ...typography.bodySmall,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  preview: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  bullet: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginHorizontal: 17,
  },
  sections: {
    gap: spacing.lg,
  },
  shelfScroll: {
    marginHorizontal: -spacing.md,
  },
  shelf: {
    gap: spacing.sm + 4,
    paddingHorizontal: spacing.md,
  },
  card: {
    width: 152,
    minHeight: 148,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
});
