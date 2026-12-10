import type { Category, Collection, CollectionType } from '@/domain/catalog';
import type { Entry } from '@/domain/entries';
import type { Tag } from '@/domain/links-tags';
import {
  searchFilterChoices,
  type SearchFilter,
  type SearchFilterChoices,
  type SearchQuery,
} from '@/domain/search';
import type { SupportedLanguage } from '@/domain/settings';
import type { IconName } from '@/design-system/icons';
import { collectionAccent, collectionIcon } from '@/features/catalog/catalog-display';
import {
  entryBadges,
  entryRowMeta,
  priorityLabel,
  statusLabel,
} from '@/features/entries/entry-display';
import { categoryName } from '@/localization/catalog-names';
import type { Translate } from '@/localization/i18n';

/**
 * The catalog rows the search screen names things with, keyed by ID in display order: where a
 * result lives, and the filter choices. `tags` are the tags at least one entry has.
 */
export type SearchLookup = {
  collections: ReadonlyMap<string, Collection>;
  types: ReadonlyMap<string, CollectionType>;
  categories: ReadonlyMap<string, Category>;
  tags: readonly Tag[];
};

export type SearchResultRow = {
  id: string;
  title: string;
  icon: IconName;
  accent: string | null;
  /** Where the entry lives: "Collection · Category", or "Inbox". */
  subtitle: string;
  meta: string | undefined;
  badges: string[];
};

/**
 * How one result is shown. Results come from every collection and the Inbox, so each row says
 * where the entry lives (the collection's icon tile and name, then the category). Archived
 * entries and entries in archived collections, shown only when archived ones are included, say
 * so as text (O-025, O-042).
 */
export function searchResultRow(
  entry: Entry,
  lookup: SearchLookup,
  t: Translate,
  language: SupportedLanguage,
): SearchResultRow {
  const badges = entryBadges(entry, t);
  if (entry.archivedAt) badges.push(t('common.archived'));
  const base = {
    id: entry.id,
    title: entry.title,
    meta: entryRowMeta(entry, language) ?? undefined,
  };

  if (entry.placement.kind === 'inbox') {
    return {
      ...base,
      icon: 'file-tray-outline',
      accent: null,
      subtitle: t('inbox.title'),
      badges,
    };
  }

  const collection = lookup.collections.get(entry.placement.collectionId);
  const category = lookup.categories.get(entry.placement.categoryId);
  const type = collection ? lookup.types.get(collection.typeId) : undefined;
  if (collection?.archivedAt) badges.push(t('search.archivedCollection'));
  return {
    ...base,
    icon: collection ? collectionIcon(collection, type) : 'folder-outline',
    accent: collection ? collectionAccent(collection, type) : null,
    subtitle: [collection?.name, category ? categoryName(category, t) : undefined]
      .filter(Boolean)
      .join(' · '),
    badges,
  };
}

export type FilterChipLabel = { label: string; active: boolean };

/**
 * A filter chip's text: the filter's name, plus its value once one is chosen ("Status: To do",
 * or "Tags: garden +2" for several), so the bar reads as a summary of the search.
 */
export function filterChipLabel(
  filter: SearchFilter,
  query: SearchQuery,
  lookup: SearchLookup,
  t: Translate,
): FilterChipLabel {
  const name = t(`search.filter.${filter}`);
  const values = filterValues(filter, query, lookup, t);
  if (filter === 'archived') return { label: name, active: query.includeArchived };
  if (values.length === 0) return { label: name, active: false };
  const value =
    values.length === 1
      ? values[0]
      : t('search.moreValues', { value: values[0], count: values.length - 1 });
  return { label: t('search.filterValue', { filter: name, value }), active: true };
}

function filterValues(
  filter: SearchFilter,
  query: SearchQuery,
  lookup: SearchLookup,
  t: Translate,
): string[] {
  switch (filter) {
    case 'collection': {
      const { scope } = query;
      if (scope.kind === 'inbox') return [t('inbox.title')];
      if (scope.kind === 'collection') {
        return [lookup.collections.get(scope.collectionId)?.name ?? t('search.filter.collection')];
      }
      return [];
    }
    case 'category': {
      const category = query.categoryId ? lookup.categories.get(query.categoryId) : undefined;
      if (query.categoryId === null) return [];
      return [category ? categoryName(category, t) : t('search.filter.category')];
    }
    case 'status':
      return query.statuses.map((status) => statusLabel(status, t));
    case 'priority':
      return query.priorities.map((priority) => priorityLabel(priority, t));
    case 'tag': {
      const names = new Map(lookup.tags.map((tag) => [tag.id, tag.name]));
      return query.tagIds.map((id) => names.get(id) ?? t('search.filter.tag'));
    }
    case 'archived':
      return [];
  }
}

/** Everything in a search query except the words. */
export type SearchFilterValues = Omit<SearchQuery, 'text'>;

/**
 * Drops chosen values that no longer exist: a deleted collection or category, or a tag no entry
 * has any more. Otherwise the chip would show only the filter's name ("Tags: Tags"), the value
 * could not be unchosen, and nothing would match. Returns null when nothing needs dropping.
 */
export function withoutMissingFilters(
  query: SearchQuery,
  lookup: SearchLookup,
): SearchFilterValues | null {
  const { scope, categoryId, tagIds } = query;
  const missingScope = scope.kind === 'collection' && !lookup.collections.has(scope.collectionId);
  const missingCategory = categoryId !== null && !lookup.categories.has(categoryId);
  const known = new Set(lookup.tags.map((tag) => tag.id));
  const keptTags = tagIds.filter((id) => known.has(id));
  if (!missingScope && !missingCategory && keptTags.length === tagIds.length) return null;
  return {
    scope: missingScope ? { kind: 'everywhere' } : scope,
    categoryId: missingCategory ? null : categoryId,
    statuses: query.statuses,
    priorities: query.priorities,
    tagIds: keptTags,
    includeArchived: query.includeArchived,
  };
}

/** The filters and choices the bar offers for `query`, given what the catalog holds. */
export function filterChoicesFor(query: SearchQuery, lookup: SearchLookup): SearchFilterChoices {
  const category = query.categoryId ? lookup.categories.get(query.categoryId) : undefined;
  return searchFilterChoices(query, {
    categoryTemplate: category?.templateKey ?? null,
    templates: [...lookup.categories.values()].map((item) => item.templateKey),
    hasTags: lookup.tags.length > 0,
  });
}
