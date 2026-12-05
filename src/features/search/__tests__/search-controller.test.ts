import { EMPTY_SEARCH, SEARCH, type SearchQuery } from '@/domain/search';
import type { SearchResult } from '@/repositories/search-repository';

import { SearchController } from '../search-controller';

/** A search whose answer the test releases by hand. */
type Pending = {
  query: SearchQuery;
  resolve: (result: SearchResult) => void;
  reject: (error: Error) => void;
};

const result = (...titles: string[]): SearchResult => ({
  entries: titles.map((title) => ({ title }) as SearchResult['entries'][number]),
  hasMore: false,
});

describe('SearchController', () => {
  let calls: Pending[];
  let controller: SearchController;
  let notified: number;

  beforeEach(() => {
    jest.useFakeTimers();
    calls = [];
    notified = 0;
    controller = new SearchController(
      (query) => new Promise((resolve, reject) => calls.push({ query, resolve, reject })),
    );
    controller.subscribe(() => notified++);
  });
  afterEach(() => jest.useRealTimers());

  /** Lets resolved promises update the controller. */
  const settle = () => Promise.resolve().then(() => Promise.resolve());

  it('starts idle', () => {
    expect(controller.getState()).toEqual({ phase: 'idle', query: EMPTY_SEARCH, result: null });
  });

  it('waits for typing to pause, then searches once with the last text', async () => {
    controller.setText('t');
    controller.setText('te');
    controller.setText('tea');
    expect(controller.getState().phase).toBe('searching');
    expect(calls).toHaveLength(0);

    jest.advanceTimersByTime(SEARCH.debounceMs - 1);
    expect(calls).toHaveLength(0);
    jest.advanceTimersByTime(1);
    expect(calls.map((call) => call.query.text)).toEqual(['tea']);

    calls[0].resolve(result('Tea shops'));
    await settle();
    expect(controller.getState()).toMatchObject({
      phase: 'done',
      query: { text: 'tea' },
      result: result('Tea shops'),
    });
  });

  it('runs filter changes at once, keeping the words', async () => {
    controller.setText('tea');
    controller.setFilters({ priorities: ['HIGH'] });
    expect(calls.map((call) => call.query)).toEqual([
      { ...EMPTY_SEARCH, text: 'tea', priorities: ['HIGH'] },
    ]);

    // The cancelled debounced search never runs.
    jest.advanceTimersByTime(SEARCH.debounceMs);
    expect(calls).toHaveLength(1);
  });

  it('keeps the previous result visible while the next search runs', async () => {
    controller.setFilters({ includeArchived: true });
    calls[0].resolve(result('Old'));
    await settle();

    controller.setText('new');
    expect(controller.getState()).toMatchObject({ phase: 'searching', result: result('Old') });
  });

  it('ignores an older answer that arrives after a newer one', async () => {
    controller.setFilters({ priorities: ['LOW'] });
    controller.setFilters({ priorities: ['HIGH'] });
    const [older, newer] = calls;

    newer.resolve(result('High'));
    await settle();
    older.resolve(result('Low'));
    await settle();

    expect(controller.getState()).toMatchObject({ phase: 'done', result: result('High') });
  });

  it('goes back to idle, with no result, when words and filters are cleared', async () => {
    controller.setFilters({ includeArchived: true });
    calls[0].resolve(result('A'));
    await settle();

    controller.setText('x');
    controller.setText('');
    controller.clearFilters();
    jest.runAllTimers();

    expect(controller.getState()).toEqual({ phase: 'idle', query: EMPTY_SEARCH, result: null });
    expect(calls).toHaveLength(1);
  });

  it('treats whitespace-only text as no words', () => {
    controller.setText('   ');
    expect(controller.getState().phase).toBe('idle');
  });

  it('clears filters that cannot apply to the Inbox', () => {
    controller.setFilters({ categoryId: 'cat', statuses: ['TODO'] });
    controller.setFilters({ scope: { kind: 'inbox' } });
    expect(controller.getState().query).toMatchObject({
      scope: { kind: 'inbox' },
      categoryId: null,
      statuses: [],
    });
  });

  it('clearFilters keeps the words and searches again', () => {
    controller.setText('tea');
    controller.setFilters({ priorities: ['HIGH'], tagIds: ['t1'] });
    controller.clearFilters();
    expect(calls.at(-1)?.query).toEqual({ ...EMPTY_SEARCH, text: 'tea' });
  });

  it('reports a failure and keeps the previous result', async () => {
    controller.setFilters({ includeArchived: true });
    calls[0].resolve(result('Kept'));
    await settle();

    controller.setFilters({ priorities: ['LOW'] });
    calls[1].reject(new Error('disk I/O error'));
    await settle();

    expect(controller.getState()).toMatchObject({ phase: 'failed', result: result('Kept') });
  });

  it('refresh runs the current query again, and does nothing when idle', async () => {
    controller.refresh();
    expect(calls).toHaveLength(0);

    controller.setFilters({ includeArchived: true });
    calls[0].resolve(result('Before edit'));
    await settle();
    controller.refresh();
    calls[1].resolve(result('After edit'));
    await settle();

    expect(calls[1].query).toEqual(calls[0].query);
    expect(controller.getState()).toMatchObject({ phase: 'done', result: result('After edit') });
  });

  it('stop cancels a waiting search and ignores a running one; later changes still work', async () => {
    controller.setFilters({ includeArchived: true });
    controller.setText('tea');
    controller.stop();
    jest.runAllTimers();
    expect(calls).toHaveLength(1);
    calls[0].resolve(result('Ignored'));
    await settle();
    expect(controller.getState()).toMatchObject({ phase: 'searching', result: null });

    controller.refresh();
    calls[1].resolve(result('Fresh'));
    await settle();
    expect(controller.getState()).toMatchObject({
      phase: 'done',
      query: { text: 'tea', includeArchived: true },
      result: result('Fresh'),
    });
  });

  it('notifies subscribers on every state change', () => {
    controller.setText('a');
    expect(notified).toBe(1);
  });
});
