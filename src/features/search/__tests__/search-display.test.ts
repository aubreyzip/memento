import type { Category, Collection, CollectionType } from '@/domain/catalog';
import type { Entry } from '@/domain/entries';
import { createI18n, translatorFor } from '@/localization/i18n';

import { EMPTY_SEARCH } from '@/domain/search';

import {
  filterChipLabel,
  searchResultRow,
  withoutMissingFilters,
  type SearchLookup,
} from '../search-display';

const t = translatorFor(createI18n(), 'en');

const entry = (overrides: Partial<Entry>): Entry =>
  ({
    id: 'e1',
    placement: { kind: 'inbox' },
    title: 'Synthetic title',
    status: null,
    priority: null,
    dateStart: null,
    dateEnd: null,
    startsAtUtc: null,
    endsAtUtc: null,
    recurrence: 'NONE',
    priceMinor: null,
    currencyCode: null,
    isPinned: false,
    archivedAt: null,
    ...overrides,
  }) as Entry;

const collection = {
  id: 'c1',
  typeId: 'type1',
  name: 'Synthetic Garden',
  iconOverride: 'leaf-outline',
  accentColorOverride: '#123456',
  archivedAt: null,
} as Collection;

const lookup: SearchLookup = {
  collections: new Map([['c1', collection]]),
  types: new Map([['type1', { id: 'type1' } as CollectionType]]),
  categories: new Map([
    ['cat1', { id: 'cat1', isSystem: true, key: 'GENERAL_NOTES', name: null } as Category],
  ]),
  tags: [],
};

const assigned = { kind: 'assigned', collectionId: 'c1', categoryId: 'cat1' } as const;

describe('searchResultRow', () => {
  it('shows an Inbox entry with the tray icon and "Quick notes"', () => {
    expect(searchResultRow(entry({}), lookup, t, 'en')).toEqual({
      id: 'e1',
      title: 'Synthetic title',
      icon: 'file-tray-outline',
      accent: null,
      subtitle: 'Quick notes',
      meta: undefined,
      badges: [],
    });
  });

  it('shows an assigned entry with its collection tile, collection, and translated category', () => {
    const row = searchResultRow(entry({ placement: assigned }), lookup, t, 'en');
    expect(row).toMatchObject({
      icon: 'leaf-outline',
      accent: '#123456',
      subtitle: 'Synthetic Garden · General Notes',
    });
  });

  it('says in text when the entry or its collection is archived, after the usual badges', () => {
    const archivedCollection = { ...collection, archivedAt: '2026-01-01T00:00:00.000Z' };
    const row = searchResultRow(
      entry({ placement: assigned, isPinned: true, archivedAt: '2026-01-02T00:00:00.000Z' }),
      { ...lookup, collections: new Map([['c1', archivedCollection]]) },
      t,
      'en',
    );
    expect(row.badges).toEqual(['Pinned', 'Archived', 'Archived collection']);
  });

  it('still shows the category when the collection is not in the lookup', () => {
    const row = searchResultRow(
      entry({ placement: { ...assigned, collectionId: 'missing' } }),
      lookup,
      t,
      'en',
    );
    expect(row).toMatchObject({ icon: 'folder-outline', accent: null, subtitle: 'General Notes' });
  });
});

describe('filterChipLabel', () => {
  const withTags = {
    ...lookup,
    tags: [
      { id: 't1', name: 'garden', normalizedName: 'garden' },
      { id: 't2', name: 'gifts', normalizedName: 'gifts' },
    ],
  };

  it('shows only the filter name until a value is chosen', () => {
    expect(filterChipLabel('status', EMPTY_SEARCH, lookup, t)).toEqual({
      label: 'Status',
      active: false,
    });
    expect(filterChipLabel('collection', EMPTY_SEARCH, lookup, t).label).toBe('Where');
  });

  it('names the chosen value: Inbox, a collection, a translated category', () => {
    const label = (query: Partial<typeof EMPTY_SEARCH>, filter: 'collection' | 'category') =>
      filterChipLabel(filter, { ...EMPTY_SEARCH, ...query }, lookup, t);
    expect(label({ scope: { kind: 'inbox' } }, 'collection')).toEqual({
      label: 'Where: Quick notes',
      active: true,
    });
    expect(label({ scope: { kind: 'collection', collectionId: 'c1' } }, 'collection').label).toBe(
      'Where: Synthetic Garden',
    );
    expect(label({ categoryId: 'cat1' }, 'category').label).toBe('Category: General Notes');
  });

  it('shows the first of several values and how many more', () => {
    const query = { ...EMPTY_SEARCH, tagIds: ['t2', 't1'], priorities: ['HIGH'] as const };
    expect(filterChipLabel('tag', query, withTags, t).label).toBe('Tags: gifts +1');
    expect(filterChipLabel('priority', query, withTags, t).label).toBe('Priority: High');
  });

  it('shows "Include archived" as on or off', () => {
    expect(filterChipLabel('archived', EMPTY_SEARCH, lookup, t)).toEqual({
      label: 'Include archived',
      active: false,
    });
    expect(
      filterChipLabel('archived', { ...EMPTY_SEARCH, includeArchived: true }, lookup, t).active,
    ).toBe(true);
  });
});

describe('withoutMissingFilters', () => {
  const withTags = {
    ...lookup,
    tags: [
      { id: 't1', name: 'garden', normalizedName: 'garden' },
      { id: 't2', name: 'gifts', normalizedName: 'gifts' },
    ],
  };

  it('changes nothing while every chosen value exists', () => {
    const query = {
      ...EMPTY_SEARCH,
      scope: { kind: 'collection', collectionId: 'c1' } as const,
      categoryId: 'cat1',
      tagIds: ['t2', 't1'],
    };
    expect(withoutMissingFilters(query, withTags)).toBeNull();
    expect(withoutMissingFilters({ ...EMPTY_SEARCH, scope: { kind: 'inbox' } }, lookup)).toBeNull();
  });

  it('drops tags no entry has any more and keeps the rest in order', () => {
    const query = { ...EMPTY_SEARCH, tagIds: ['t2', 'gone', 't1'] };
    expect(withoutMissingFilters(query, withTags)?.tagIds).toEqual(['t2', 't1']);
  });

  it('searches everywhere again when the chosen collection is gone', () => {
    const query = {
      ...EMPTY_SEARCH,
      scope: { kind: 'collection', collectionId: 'gone' } as const,
      tagIds: ['t1'],
    };
    expect(withoutMissingFilters(query, withTags)).toMatchObject({
      scope: { kind: 'everywhere' },
      tagIds: ['t1'],
    });
  });

  it('drops a deleted category and keeps the other filters', () => {
    const query = {
      ...EMPTY_SEARCH,
      categoryId: 'gone',
      statuses: ['TODO'] as const,
      priorities: ['HIGH'] as const,
      includeArchived: true,
    };
    expect(withoutMissingFilters(query, lookup)).toEqual({
      scope: { kind: 'everywhere' },
      categoryId: null,
      statuses: ['TODO'],
      priorities: ['HIGH'],
      tagIds: [],
      includeArchived: true,
    });
  });
});
