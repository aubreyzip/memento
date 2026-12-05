import {
  EMPTY_SEARCH,
  fitSearchFilters,
  hasSearchFilters,
  isSearchActive,
  normalizeSearchQuery,
  PRIORITY_FILTER_OPTIONS,
  rankSearchHits,
  SEARCH,
  SEARCH_FILTERS,
  searchFilterChoices,
  searchTerms,
  statusFilterOptions,
  titleMatchTier,
  type RankableHit,
} from '../search';

describe('search config (O-056)', () => {
  it('lists the FR-074 filters once, in display order', () => {
    expect(SEARCH.filters).toBe(SEARCH_FILTERS);
    expect(SEARCH_FILTERS).toEqual([
      'collection',
      'category',
      'status',
      'priority',
      'tag',
      'archived',
    ]);
    expect(new Set(SEARCH_FILTERS).size).toBe(SEARCH_FILTERS.length);
  });

  it('has positive limits', () => {
    expect(SEARCH.debounceMs).toBeGreaterThan(0);
    expect(SEARCH.resultLimit).toBeGreaterThan(0);
    expect(SEARCH.maxQueryLength).toBeGreaterThan(0);
    expect(SEARCH.maxTerms).toBeGreaterThan(0);
  });
});

describe('searchTerms (O-026)', () => {
  it('folds Turkish and English text the same way as stored text', () => {
    expect(searchTerms('ŞULE Çiğdem')).toEqual(['sule', 'cigdem']);
    expect(searchTerms('İstanbul ISPARTA ılık')).toEqual(['istanbul', 'isparta', 'ilik']);
    expect(searchTerms('Öğretmen Ünal')).toEqual(['ogretmen', 'unal']);
    expect(searchTerms('Café')).toEqual(['cafe']);
  });

  it('splits on any whitespace and drops empty words and repeats', () => {
    expect(searchTerms('  gift \n\t Gift  idea ')).toEqual(['gift', 'idea']);
    expect(searchTerms('a b')).toEqual(['a', 'b']);
    expect(searchTerms('   ')).toEqual([]);
    expect(searchTerms('')).toEqual([]);
  });

  it('keeps characters that are special in SQL patterns as plain text', () => {
    expect(searchTerms('50% off_ \'x\' "y"')).toEqual(['50%', 'off_', "'x'", '"y"']);
  });

  it('caps the number of words', () => {
    const words = Array.from({ length: SEARCH.maxTerms + 3 }, (_, i) => `w${i}`);
    expect(searchTerms(words.join(' '))).toEqual(words.slice(0, SEARCH.maxTerms));
  });

  it('ignores text beyond the length limit, counted in code points', () => {
    const long = '😀'.repeat(SEARCH.maxQueryLength) + 'tail';
    expect([...searchTerms(long).join('')]).toHaveLength(SEARCH.maxQueryLength);
  });
});

describe('normalizeSearchQuery', () => {
  it('clears category, status, and priority filters for the Inbox (B-007)', () => {
    const query = normalizeSearchQuery({
      ...EMPTY_SEARCH,
      scope: { kind: 'inbox' },
      categoryId: 'cat',
      statuses: ['TODO'],
      priorities: ['HIGH'],
      tagIds: ['t1'],
    });
    expect(query).toMatchObject({ categoryId: null, statuses: [], priorities: [], tagIds: ['t1'] });
  });

  it('keeps filters for other scopes and removes repeats', () => {
    const query = normalizeSearchQuery({
      ...EMPTY_SEARCH,
      scope: { kind: 'collection', collectionId: 'c1' },
      categoryId: 'cat',
      statuses: ['TODO', 'TODO', 'COMPLETED'],
      priorities: ['LOW', 'LOW'],
      tagIds: ['t1', 't2', 't1'],
    });
    expect(query).toMatchObject({
      scope: { kind: 'collection', collectionId: 'c1' },
      categoryId: 'cat',
      statuses: ['TODO', 'COMPLETED'],
      priorities: ['LOW'],
      tagIds: ['t1', 't2'],
    });
  });
});

describe('isSearchActive', () => {
  it('is idle with no words and no filters', () => {
    expect(isSearchActive(EMPTY_SEARCH)).toBe(false);
    expect(isSearchActive({ ...EMPTY_SEARCH, text: '   ' })).toBe(false);
  });

  it.each([
    { text: 'gift' },
    { scope: { kind: 'inbox' } as const },
    { scope: { kind: 'collection', collectionId: 'c1' } as const },
    { categoryId: 'cat' },
    { statuses: ['TODO'] as const },
    { priorities: ['HIGH'] as const },
    { tagIds: ['t1'] },
    { includeArchived: true },
  ])('is active with %o', (change) => {
    expect(isSearchActive({ ...EMPTY_SEARCH, ...change })).toBe(true);
  });
});

describe('statusFilterOptions', () => {
  it("offers one template's statuses in the editor's order", () => {
    expect(statusFilterOptions(['TASK'])).toEqual(['TODO', 'IN_PROGRESS', 'COMPLETED']);
    expect(statusFilterOptions(['EVENT', 'EVENT'])).toEqual([
      'IDEA',
      'PLANNED',
      'COMPLETED',
      'CANCELLED',
    ]);
  });

  it('merges several templates without repeats', () => {
    expect(statusFilterOptions(['TASK', 'EVENT', 'TASK'])).toEqual([
      'TODO',
      'IN_PROGRESS',
      'COMPLETED',
      'PLANNED',
      'IDEA',
      'CANCELLED',
    ]);
  });

  it('offers nothing for templates without status', () => {
    expect(statusFilterOptions(['NOTE', 'PREFERENCE'])).toEqual([]);
    expect(statusFilterOptions([])).toEqual([]);
  });

  it('offers every priority', () => {
    expect(PRIORITY_FILTER_OPTIONS).toEqual(['LOW', 'MEDIUM', 'HIGH']);
  });
});

describe('titleMatchTier', () => {
  const tier = (title: string, query: string) => titleMatchTier(title, searchTerms(query));

  it('ranks a title that starts with the query first', () => {
    expect(tier('Şule birthday gift', 'sule')).toBe(0);
    expect(tier('Şule birthday gift', 'SULE BIRTH')).toBe(0);
  });

  it('ranks a word start inside the title next', () => {
    expect(tier('Gift for Şule', 'şule')).toBe(1);
    expect(tier('Books (İlhan)', 'ilhan')).toBe(1);
    expect(tier('Re-read notes', 'read')).toBe(1);
  });

  it('then a title that contains every word anywhere', () => {
    expect(tier('Birthday gift', 'day')).toBe(2);
    expect(tier('Gift for Şule', 'sule gift')).toBe(2);
  });

  it('puts matches outside the title last', () => {
    expect(tier('Dinner', 'pasta')).toBe(3);
    expect(tier('Gift for Şule', 'gift ayse')).toBe(3);
    expect(tier('Anything', '')).toBe(3);
  });

  it('treats a letter before the match as inside a word, whatever its script', () => {
    expect(tier('Çiçekçi', 'cek')).toBe(2);
    expect(tier('Ödev2024', '2024')).toBe(2);
  });
});

describe('rankSearchHits', () => {
  const hit = (id: string, title: string, updatedAt: string, isPinned = false): RankableHit => ({
    id,
    title,
    updatedAt,
    isPinned,
  });

  it('orders by match tier, then pinned, then most recently updated, then ID', () => {
    const hits = [
      hit('a', 'Notes about tea', '2026-12-05T10:00:00.000Z'),
      hit('b', 'Tea shops', '2026-12-01T10:00:00.000Z'),
      hit('c', 'Green tea', '2026-12-02T10:00:00.000Z'),
      hit('d', 'Steam room', '2026-12-04T10:00:00.000Z'),
      hit('e', 'Green tea leaves', '2026-12-02T10:00:00.000Z'),
      hit('f', 'Dinner', '2026-12-03T10:00:00.000Z', true),
      hit('g', 'Lunch', '2026-12-04T10:00:00.000Z'),
    ];
    expect(rankSearchHits(hits, searchTerms('tea')).map((h) => h.id)).toEqual([
      'b', // starts with "tea"
      'a', // word start, newest
      'c', // word start, same time as e, lower ID
      'e',
      'd', // contains "tea" mid-word
      'f', // elsewhere, pinned
      'g', // elsewhere
    ]);
  });

  it('orders filter-only results like other entry lists: pinned, then newest', () => {
    const hits = [
      hit('a', 'One', '2026-12-01T10:00:00.000Z'),
      hit('b', 'Two', '2026-12-03T10:00:00.000Z'),
      hit('c', 'Three', '2026-12-02T10:00:00.000Z', true),
    ];
    expect(rankSearchHits(hits, []).map((h) => h.id)).toEqual(['c', 'b', 'a']);
  });

  it('does not change the input', () => {
    const hits = [
      hit('a', 'B', '2026-12-01T10:00:00.000Z'),
      hit('b', 'A', '2026-12-02T10:00:00.000Z'),
    ];
    rankSearchHits(hits, []);
    expect(hits.map((h) => h.id)).toEqual(['a', 'b']);
  });
});

describe('filter choices', () => {
  const ALL_TEMPLATES = ['NOTE', 'TASK', 'WISHLIST', 'EVENT', 'PREFERENCE'] as const;
  const catalog = { categoryTemplate: null, templates: ALL_TEMPLATES, hasTags: true };

  it('offers every filter, every status, and every priority before anything is chosen', () => {
    const choices = searchFilterChoices(EMPTY_SEARCH, catalog);
    expect(choices.filters).toEqual(SEARCH_FILTERS);
    expect(choices.statuses).toEqual(statusFilterOptions(ALL_TEMPLATES));
    expect(choices.priorities).toEqual(PRIORITY_FILTER_OPTIONS);
  });

  it('offers only Where, Tags, and archived for the Inbox (B-007)', () => {
    const choices = searchFilterChoices({ ...EMPTY_SEARCH, scope: { kind: 'inbox' } }, catalog);
    expect(choices).toEqual({
      filters: ['collection', 'tag', 'archived'],
      statuses: [],
      priorities: [],
    });
  });

  it("follows the chosen category's template", () => {
    const task = searchFilterChoices(
      { ...EMPTY_SEARCH, categoryId: 'c' },
      { ...catalog, categoryTemplate: 'TASK' },
    );
    expect(task.statuses).toEqual(['TODO', 'IN_PROGRESS', 'COMPLETED']);
    expect(task.priorities).toEqual(PRIORITY_FILTER_OPTIONS);

    const note = searchFilterChoices(
      { ...EMPTY_SEARCH, categoryId: 'c' },
      { ...catalog, categoryTemplate: 'NOTE' },
    );
    expect(note.filters).toEqual(['collection', 'category', 'tag', 'archived']);
  });

  it('offers Tags once an entry has one, or while tags are still chosen', () => {
    const noTags = { ...catalog, hasTags: false };
    expect(searchFilterChoices(EMPTY_SEARCH, noTags).filters).not.toContain('tag');
    expect(searchFilterChoices({ ...EMPTY_SEARCH, tagIds: ['t'] }, noTags).filters).toContain(
      'tag',
    );
  });

  it('drops chosen statuses and priorities the new choices no longer offer', () => {
    const query = {
      ...EMPTY_SEARCH,
      categoryId: 'c',
      statuses: ['TODO', 'SAVED'] as const,
      priorities: ['HIGH'] as const,
    };
    const wishlist = searchFilterChoices(query, { ...catalog, categoryTemplate: 'WISHLIST' });
    expect(fitSearchFilters(query, wishlist)).toMatchObject({
      statuses: ['SAVED'],
      priorities: ['HIGH'],
    });
    const note = searchFilterChoices(query, { ...catalog, categoryTemplate: 'NOTE' });
    expect(fitSearchFilters(query, note)).toMatchObject({ statuses: [], priorities: [] });
  });

  it('hasSearchFilters ignores the words', () => {
    expect(hasSearchFilters({ ...EMPTY_SEARCH, text: 'tea' })).toBe(false);
    expect(hasSearchFilters({ ...EMPTY_SEARCH, includeArchived: true })).toBe(true);
  });
});
