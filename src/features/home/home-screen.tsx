import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { EmptyState, ErrorState, LoadingState, SectionHeader } from '@/components/screen-states';
import type { Collection, CollectionType } from '@/domain/catalog';
import { Icon } from '@/design-system/icons';
import { radius, spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { QUICK_ADD_CLEARANCE, QuickAddButton } from '@/features/capture/quick-add-button';
import { collectionAccent, collectionIcon } from '@/features/catalog/catalog-display';
import { useCatalogData } from '@/features/catalog/catalog-services';
import { ListRow } from '@/features/catalog/list-row';
import { collectionTypeName } from '@/localization/catalog-names';
import { useTranslation } from '@/localization/localization-provider';

/** Collections shown as shortcuts; the rest are one tap away under "See all". */
const SHORTCUT_COUNT = 5;

/**
 * Home (O-060). A first-time user gets one welcome and two clear first steps. A returning user
 * sees the Inbox status and shortcuts to their collections. Everything shown comes from the
 * user's own data; nothing is invented. The Phase 4 dashboard (pinned, upcoming, recent,
 * pending) is built later.
 */
export function HomeScreen() {
  const c = useThemeColors();
  const { data, failed, reload } = useCatalogData(
    async ({ entries, collections, collectionTypes }) => ({
      inboxCount: (await entries.listInbox({ archived: false })).length,
      collections: await collections.list({ archived: false }),
      types: new Map((await collectionTypes.listAll()).map((type) => [type.id, type])),
    }),
  );

  if (!data) return failed ? <ErrorState onRetry={reload} /> : <LoadingState />;

  const firstUse = data.collections.length === 0 && data.inboxCount === 0;
  return (
    <View style={[styles.fill, { backgroundColor: c.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        {firstUse ? <Welcome /> : <Overview {...data} />}
      </ScrollView>
      <QuickAddButton />
    </View>
  );
}

function Welcome() {
  const c = useThemeColors();
  const { t } = useTranslation();
  return (
    <EmptyState icon="sparkles-outline" title={t('home.welcomeTitle')} body={t('home.welcomeBody')}>
      <Text style={[styles.tagline, { color: c.textSecondary }]}>{t('app.tagline')}</Text>
      <Button
        variant="filled"
        icon="create-outline"
        label={t('home.captureFirst')}
        onPress={() => router.push('/capture')}
      />
      <Button
        icon="albums-outline"
        label={t('home.createCollection')}
        onPress={() => router.push('/collection/new')}
      />
    </EmptyState>
  );
}

function Overview({
  inboxCount,
  collections,
  types,
}: {
  inboxCount: number;
  collections: Collection[];
  types: Map<string, CollectionType>;
}) {
  const c = useThemeColors();
  const { t } = useTranslation();
  const shortcuts = collections.slice(0, SHORTCUT_COUNT);

  return (
    <>
      <Text style={[styles.tagline, { color: c.textSecondary }]}>{t('app.tagline')}</Text>

      <InboxCard count={inboxCount} />

      <View style={styles.section}>
        <SectionHeader
          title={t('home.collectionsHeading')}
          action={
            collections.length > 0 ? (
              <Button
                variant="text"
                label={t('common.seeAll')}
                accessibilityLabel={t('home.seeAllCollections')}
                onPress={() => router.navigate('/collections')}
              />
            ) : undefined
          }
        />
        {collections.length === 0 ? (
          <EmptyState
            compact
            icon="albums-outline"
            title={t('home.noCollectionsTitle')}
            body={t('home.noCollectionsBody')}>
            <Button
              variant="filled"
              icon="add"
              label={t('home.createCollection')}
              onPress={() => router.push('/collection/new')}
            />
          </EmptyState>
        ) : (
          shortcuts.map((collection) => {
            const type = types.get(collection.typeId);
            return (
              <ListRow
                key={collection.id}
                icon={collectionIcon(collection, type)}
                title={collection.name}
                subtitle={type ? collectionTypeName(type, t) : undefined}
                accent={collectionAccent(collection, type)}
                onPress={() => router.push(`/collection/${collection.id}`)}
              />
            );
          })
        )}
      </View>
    </>
  );
}

/** The Inbox's state in words, with a direct way to sort it when something is waiting. */
function InboxCard({ count }: { count: number }) {
  const c = useThemeColors();
  const { t } = useTranslation();
  const waiting = count > 0;
  return (
    <View style={[styles.card, { backgroundColor: c.surface }]}>
      <Icon name={waiting ? 'file-tray-full-outline' : 'file-tray-outline'} color={c.primary} />
      <View style={styles.cardText}>
        <Text accessibilityRole="header" style={[styles.cardTitle, { color: c.textPrimary }]}>
          {t('inbox.title')}
        </Text>
        <Text style={[styles.cardBody, { color: c.textSecondary }]}>
          {waiting ? t('inbox.toSort', { count }) : t('inbox.clear')}
        </Text>
      </View>
      <Button
        variant={waiting ? 'filled' : 'text'}
        label={waiting ? t('home.sortInbox') : t('home.openInbox')}
        accessibilityLabel={
          waiting ? t('home.sortInboxLabel', { count }) : t('home.openInboxLabel')
        }
        onPress={() => router.push('/inbox')}
      />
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
  tagline: {
    ...typography.body,
    fontStyle: 'italic',
  },
  section: {
    gap: spacing.sm,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
  },
  cardText: {
    flex: 1,
    gap: 2,
  },
  cardTitle: {
    ...typography.bodyStrong,
  },
  cardBody: {
    ...typography.caption,
  },
});
