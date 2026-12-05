import type { Category, Collection, CollectionType } from '@/domain/catalog';
import type { Entry } from '@/domain/entries';
import type { SupportedLanguage } from '@/domain/settings';
import type { IconName } from '@/design-system/icons';
import { collectionAccent, collectionIcon } from '@/features/catalog/catalog-display';
import { entryBadges, entryRowMeta } from '@/features/entries/entry-display';
import { categoryName } from '@/localization/catalog-names';
import type { Translate } from '@/localization/i18n';

/** The catalog rows a result row needs to say where an entry lives, keyed by ID. */
export type SearchLookup = {
  collections: ReadonlyMap<string, Collection>;
  types: ReadonlyMap<string, CollectionType>;
  categories: ReadonlyMap<string, Category>;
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
