import { router } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { EmptyState, FadeIn, InlineMessage, LoadingView } from '@/components/feedback';
import { Group, Screen, ScreenHeader } from '@/components/layout';
import { hasSearchFilters, SEARCH, searchTerms } from '@/domain/search';
import { spacing, typography } from '@/design-system/tokens';
import { useThemeColors } from '@/design-system/use-theme-colors';
import { useCatalogData, type CatalogServices } from '@/features/catalog/catalog-services';
import { ListRow } from '@/features/catalog/list-row';
import { useTranslation } from '@/localization/localization-provider';

import { searchResultRow, withoutMissingFilters, type SearchLookup } from './search-display';
import { SearchField } from './search-field';
import { SearchFilters } from './search-filters';
import { useSearch, type UseSearch } from './use-search';

/**
 * Search across every collection and the Inbox (FR-072 to FR-074). Results follow the typing;
 * the previous results stay on screen while the next search runs, so the list does not flicker.
 * Nothing is invented: no recent searches, no suggestions, no highlighted snippets.
 */
export function SearchScreen() {
  const { t } = useTranslation();
  const search = useSearch();
  const { phase, query } = search;
  const { data: lookup } = useCatalogData(loadLookup);
  const { setFilters } = search;

  // The lookup reloads on focus; a chosen tag, collection, or category may be gone by then.
  useEffect(() => {
    if (!lookup) return;
    const kept = withoutMissingFilters(query, lookup);
    if (kept) setFilters(kept);
  }, [lookup, query, setFilters]);

  return (
    <Screen tab dismissKeyboardOnDrag>
      <ScreenHeader title={t('nav.search')} />
      <View style={styles.controls}>
        <SearchField value={query.text} onChangeText={search.setText} />
        {lookup ? (
          <SearchFilters
            query={query}
            lookup={lookup}
            onChange={search.setFilters}
            onClearAll={search.clearFilters}
          />
        ) : null}
      </View>
      {phase === 'failed' ? (
        <View style={styles.failed}>
          <InlineMessage message={t('search.failed')} />
          <Button icon="refresh" label={t('search.retry')} onPress={search.refresh} />
        </View>
      ) : null}
      {phase === 'idle' ? <IdleState /> : <SearchResults search={search} lookup={lookup} />}
    </Screen>
  );
}

/** Before any words or filters: what search covers, and the ways to browse instead. */
function IdleState() {
  const { t } = useTranslation();
  return (
    <FadeIn>
      <EmptyState icon="search-outline" title={t('search.idleTitle')} body={t('search.idleBody')}>
        <Button
          icon="albums-outline"
          label={t('search.browseCollections')}
          onPress={() => router.navigate('/collections')}
        />
        <Button
          variant="quiet"
          icon="file-tray-outline"
          label={t('search.openInbox')}
          onPress={() => router.push('/inbox')}
        />
      </EmptyState>
    </FadeIn>
  );
}

function SearchResults({
  search,
  lookup,
}: {
  search: UseSearch;
  lookup: SearchLookup | undefined;
}) {
  const c = useThemeColors();
  const { t, language } = useTranslation();
  const { phase, query, result } = search;

  // The first search, or one replacing "nothing matches": the spinner waits 300 ms.
  const waiting = !result || (result.entries.length === 0 && phase === 'searching');
  if (waiting || !lookup) return phase === 'failed' ? null : <LoadingView />;

  if (result.entries.length === 0) {
    const filtered = hasSearchFilters(query);
    return (
      <FadeIn>
        <EmptyState
          icon="search-outline"
          title={t('search.noMatches')}
          body={
            searchTerms(query.text).length === 0
              ? t('search.noMatchesFilters')
              : filtered
                ? t('search.noMatchesWordsAndFilters')
                : t('search.noMatchesWords')
          }>
          {query.includeArchived ? null : (
            <Button
              icon="archive-outline"
              label={t('search.includeArchived')}
              onPress={() => search.setFilters({ includeArchived: true })}
            />
          )}
          {filtered ? (
            <Button
              variant="quiet"
              icon="close"
              label={t('search.clearFilters')}
              onPress={search.clearFilters}
            />
          ) : null}
        </EmptyState>
      </FadeIn>
    );
  }

  return (
    <FadeIn>
      <View style={styles.results}>
        <Text
          accessibilityLiveRegion="polite"
          style={[typography.caption, { color: c.textSecondary }]}>
          {result.hasMore
            ? t('search.capped', { limit: SEARCH.resultLimit })
            : t('search.count', { count: result.entries.length })}
        </Text>
        <Group>
          {result.entries.map((entry) => {
            const row = searchResultRow(entry, lookup, t, language);
            return (
              <ListRow
                key={row.id}
                icon={row.icon}
                accent={row.accent}
                title={row.title}
                subtitle={row.subtitle}
                meta={row.meta}
                badges={row.badges}
                onPress={() => router.push(`/entry/${row.id}`)}
              />
            );
          })}
        </Group>
      </View>
    </FadeIn>
  );
}

/** Every collection (archived ones last), type, and category, and the tags in use. */
async function loadLookup({
  collections,
  collectionTypes,
  categories,
  search,
}: CatalogServices): Promise<SearchLookup> {
  const [active, archived, types, allCategories, tags] = await Promise.all([
    collections.list({ archived: false }),
    collections.list({ archived: true }),
    collectionTypes.listAll(),
    categories.listAll(),
    search.tagsInUse(),
  ]);
  return {
    collections: new Map([...active, ...archived].map((item) => [item.id, item])),
    types: new Map(types.map((type) => [type.id, type])),
    categories: new Map(allCategories.map((category) => [category.id, category])),
    tags,
  };
}

const styles = StyleSheet.create({
  controls: {
    gap: spacing.sm,
  },
  failed: {
    gap: spacing.sm,
    alignItems: 'flex-start',
  },
  results: {
    gap: spacing.sm,
  },
});
