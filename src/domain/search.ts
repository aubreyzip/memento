import type { TemplateKey } from './catalog';
import {
  ENTRY_STATUSES,
  PRIORITIES,
  TEMPLATE_RULES,
  type EntryStatus,
  type Priority,
} from './entry-templates';

/** Combining marks left after NFKD decomposition (Unicode combining-mark blocks). */
const COMBINING_MARKS = /[̀-ͯ᪰-᫿᷀-᷿⃐-⃿︠-︯]/g;

/**
 * Search folding (O-026): NFKD, strip marks, fold the Turkish `İ I ı i` to `i`, lowercase. The
 * same fold applies to stored text, queries, and tag names, so "Şule", "sule", and "ŞULE" match.
 * Changing it needs a migration that rewrites `entries.search_text` and `tags.normalized_name`.
 */
export function foldForSearch(text: string): string {
  return text.normalize('NFKD').replace(COMBINING_MARKS, '').replace(/[Iı]/g, 'i').toLowerCase();
}

/** The stored search column for an entry: its folded text fields, one per line. */
export function entrySearchText(fields: readonly (string | null | undefined)[]): string {
  return foldForSearch(fields.filter((field) => field).join('\n'));
}

/** The search filters, in display order (FR-074). Labels come from translations. */
export const SEARCH_FILTERS = [
  'collection',
  'category',
  'status',
  'priority',
  'tag',
  'archived',
] as const;
export type SearchFilter = (typeof SEARCH_FILTERS)[number];

/** Search rules, defined once (O-056). The search screen, repository, and tests read from here. */
export const SEARCH = {
  /** Quiet time after the last keystroke before a search runs. */
  debounceMs: 200,
  /** Most results returned; the screen asks for a narrower query beyond this. */
  resultLimit: 200,
  /** Longest query used, in code points; the rest is ignored. */
  maxQueryLength: 200,
  /** Most words used from a query; every word must match. */
  maxTerms: 8,
  filters: SEARCH_FILTERS,
} as const;

/** Where to search: everywhere, only the Quick Capture Inbox, or one collection. */
export type SearchScope =
  { kind: 'everywhere' } | { kind: 'inbox' } | { kind: 'collection'; collectionId: string };

/**
 * A search request. Different filters combine with AND; several statuses or priorities match any
 * of them; several tags must all be on the entry. Empty lists mean "no filter".
 */
export type SearchQuery = {
  text: string;
  scope: SearchScope;
  categoryId: string | null;
  statuses: readonly EntryStatus[];
  priorities: readonly Priority[];
  tagIds: readonly string[];
  /** Also show archived entries and entries in archived collections (O-025). */
  includeArchived: boolean;
};

export const EMPTY_SEARCH: SearchQuery = {
  text: '',
  scope: { kind: 'everywhere' },
  categoryId: null,
  statuses: [],
  priorities: [],
  tagIds: [],
  includeArchived: false,
};

const unique = <T>(values: readonly T[]) => [...new Set(values)];

/**
 * The folded words of a query: cut to `maxQueryLength`, folded (O-026), split on whitespace,
 * without repeats, at most `maxTerms`. An entry matches when every word is in its text or tags.
 */
export function searchTerms(text: string): string[] {
  const cut = [...text].slice(0, SEARCH.maxQueryLength).join('');
  return unique(foldForSearch(cut).split(/\s+/).filter(Boolean)).slice(0, SEARCH.maxTerms);
}

/**
 * Removes filters that cannot apply. Inbox entries have no category, status, or priority
 * (B-007), so an Inbox scope clears those filters instead of always returning nothing.
 */
export function normalizeSearchQuery(query: SearchQuery): SearchQuery {
  const inbox = query.scope.kind === 'inbox';
  return {
    ...query,
    categoryId: inbox ? null : query.categoryId,
    statuses: inbox ? [] : unique(query.statuses),
    priorities: inbox ? [] : unique(query.priorities),
    tagIds: unique(query.tagIds),
  };
}

/** True when the query has words or a filter, so there is something to search for. */
export function isSearchActive(query: SearchQuery): boolean {
  return searchTerms(query.text).length > 0 || hasSearchFilters(query);
}

/** True when any filter differs from `EMPTY_SEARCH` (the words do not count). */
export function hasSearchFilters(query: SearchQuery): boolean {
  return (
    query.scope.kind !== 'everywhere' ||
    query.categoryId !== null ||
    query.statuses.length > 0 ||
    query.priorities.length > 0 ||
    query.tagIds.length > 0 ||
    query.includeArchived
  );
}

/**
 * The status choices for the given templates, without repeats: one template's statuses in its
 * own display order (as in the entry editor), several templates' in `ENTRY_STATUSES` order.
 */
export function statusFilterOptions(templates: readonly TemplateKey[]): EntryStatus[] {
  const distinct = unique(templates);
  if (distinct.length === 1) return [...TEMPLATE_RULES[distinct[0]].statuses];
  const offered = new Set(distinct.flatMap((template) => TEMPLATE_RULES[template].statuses));
  return ENTRY_STATUSES.filter((status) => offered.has(status));
}

/** The priority choices, in display order. */
export const PRIORITY_FILTER_OPTIONS: readonly Priority[] = PRIORITIES;

/** What the catalog holds that decides which filters make sense. */
export type SearchFilterCatalog = {
  /** The chosen category's template; null when no category is chosen. */
  categoryTemplate: TemplateKey | null;
  /** The templates of every category, used when no category is chosen. */
  templates: readonly TemplateKey[];
  /** Whether any entry has a tag. */
  hasTags: boolean;
};

export type SearchFilterChoices = {
  /** The filters offered for this query, in `SEARCH_FILTERS` order. */
  filters: SearchFilter[];
  statuses: EntryStatus[];
  priorities: Priority[];
};

/**
 * The filters that can narrow this query, and their status and priority choices. A filter is
 * offered only when it could match something: Inbox entries have no category, status, or
 * priority (B-007); a category's template decides its statuses and whether it has a priority
 * (O-021, O-022); tags are offered once an entry has one.
 */
export function searchFilterChoices(
  query: SearchQuery,
  catalog: SearchFilterCatalog,
): SearchFilterChoices {
  const inbox = query.scope.kind === 'inbox';
  const templates =
    query.categoryId !== null && catalog.categoryTemplate
      ? [catalog.categoryTemplate]
      : catalog.templates;
  const statuses = inbox ? [] : statusFilterOptions(templates);
  const hasPriority = templates.some((template) =>
    TEMPLATE_RULES[template].fields.includes('priority'),
  );
  const priorities = inbox || !hasPriority ? [] : [...PRIORITY_FILTER_OPTIONS];
  const offered: Record<SearchFilter, boolean> = {
    collection: true,
    category: !inbox,
    status: statuses.length > 0,
    priority: priorities.length > 0,
    tag: catalog.hasTags || query.tagIds.length > 0,
    archived: true,
  };
  return { filters: SEARCH_FILTERS.filter((filter) => offered[filter]), statuses, priorities };
}

/**
 * Drops chosen statuses and priorities the query no longer offers, e.g. "To do" after switching
 * to a wishlist category, so a filter the user cannot see never narrows the results.
 */
export function fitSearchFilters(query: SearchQuery, choices: SearchFilterChoices): SearchQuery {
  return normalizeSearchQuery({
    ...query,
    statuses: query.statuses.filter((status) => choices.statuses.includes(status)),
    priorities: query.priorities.filter((priority) => choices.priorities.includes(priority)),
  });
}

/**
 * How well a title matches, best first:
 * 0 the title starts with the query, 1 a word in the title starts with it,
 * 2 the title contains every word, 3 the match is elsewhere (description, location, or a tag).
 */
export type MatchTier = 0 | 1 | 2 | 3;

/** Letters (anything with case) and digits; everything else separates words. */
const isWordChar = (char: string) =>
  (char >= '0' && char <= '9') || char.toLowerCase() !== char.toUpperCase();

export function titleMatchTier(title: string, terms: readonly string[]): MatchTier {
  if (terms.length === 0) return 3;
  const folded = foldForSearch(title);
  const phrase = terms.join(' ');
  if (folded.startsWith(phrase)) return 0;
  for (let at = folded.indexOf(phrase); at !== -1; at = folded.indexOf(phrase, at + 1)) {
    if (!isWordChar(folded[at - 1] ?? ' ')) return 1;
  }
  return terms.every((term) => folded.includes(term)) ? 2 : 3;
}

export type RankableHit = { id: string; title: string; isPinned: boolean; updatedAt: string };

/**
 * Orders search results: by title match tier, then pinned first and most recently updated, as in
 * every other entry list, then by ID so the order is stable.
 */
export function rankSearchHits<T extends RankableHit>(
  hits: readonly T[],
  terms: readonly string[],
): T[] {
  return hits
    .map((hit) => ({ hit, tier: titleMatchTier(hit.title, terms) }))
    .sort(
      (a, b) =>
        a.tier - b.tier ||
        Number(b.hit.isPinned) - Number(a.hit.isPinned) ||
        (a.hit.updatedAt < b.hit.updatedAt ? 1 : a.hit.updatedAt > b.hit.updatedAt ? -1 : 0) ||
        (a.hit.id < b.hit.id ? -1 : a.hit.id > b.hit.id ? 1 : 0),
    )
    .map(({ hit }) => hit);
}
