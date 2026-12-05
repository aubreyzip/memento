import type { Category, Collection, CollectionType } from '@/domain/catalog';
import type { Entry } from '@/domain/entries';
import { createI18n, translatorFor } from '@/localization/i18n';

import { searchResultRow, type SearchLookup } from '../search-display';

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
};

const assigned = { kind: 'assigned', collectionId: 'c1', categoryId: 'cat1' } as const;

describe('searchResultRow', () => {
  it('shows an Inbox entry with the tray icon and "Inbox"', () => {
    expect(searchResultRow(entry({}), lookup, t, 'en')).toEqual({
      id: 'e1',
      title: 'Synthetic title',
      icon: 'file-tray-outline',
      accent: null,
      subtitle: 'Inbox',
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
