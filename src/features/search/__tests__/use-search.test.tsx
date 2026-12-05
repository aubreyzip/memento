import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { EMPTY_SEARCH, SEARCH } from '@/domain/search';
import { CatalogServicesProvider, type CatalogServices } from '@/features/catalog/catalog-services';
import type { SearchRepository } from '@/repositories/search-repository';

import { useSearch } from '../use-search';

// Focus is a navigation event; here the screen counts as focused once mounted.
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return { useFocusEffect: (effect: () => void) => useEffect(effect, [effect]) };
});

describe('useSearch', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  async function setup() {
    const search: jest.Mocked<SearchRepository> = {
      search: jest.fn(async (query) => ({
        entries: [{ title: `Result for ${query.text}` }] as never,
        hasMore: false,
      })),
      tagsInUse: jest.fn(async () => []),
    };
    const services = { search } as unknown as CatalogServices;
    const wrapper = ({ children }: { children: ReactNode }) => (
      <CatalogServicesProvider services={services}>{children}</CatalogServicesProvider>
    );
    return { search, ...(await renderHook(() => useSearch(), { wrapper })) };
  }

  it('starts idle without searching', async () => {
    const { result, search } = await setup();
    expect(result.current).toMatchObject({ phase: 'idle', query: EMPTY_SEARCH, result: null });
    expect(search.search).not.toHaveBeenCalled();
  });

  it('searches through the repository once typing pauses', async () => {
    const { result, search } = await setup();

    await act(async () => result.current.setText('tea'));
    expect(result.current.phase).toBe('searching');

    await act(async () => {
      jest.advanceTimersByTime(SEARCH.debounceMs);
    });

    expect(search.search).toHaveBeenCalledTimes(1);
    expect(result.current).toMatchObject({
      phase: 'done',
      query: { text: 'tea' },
      result: { entries: [{ title: 'Result for tea' }], hasMore: false },
    });
  });

  it('cancels a search still waiting for typing to pause when the screen unmounts', async () => {
    const { result, search, unmount } = await setup();
    await act(async () => result.current.setText('tea'));
    await unmount();
    jest.runAllTimers();
    expect(search.search).not.toHaveBeenCalled();
  });
});
