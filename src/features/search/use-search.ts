import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

import { useCatalogServices } from '@/features/catalog/catalog-services';

import { SearchController, type SearchState } from './search-controller';

export type UseSearch = SearchState &
  Pick<SearchController, 'setText' | 'setFilters' | 'clearFilters' | 'refresh'>;

/**
 * The search screen's state: the query, its phase, and the latest result. The query survives
 * opening a result and coming back (the tab stays mounted), and the results are refreshed on
 * focus, so an entry edited in between shows its new state.
 */
export function useSearch(): UseSearch {
  const { search } = useCatalogServices();
  const [controller] = useState(() => new SearchController((query) => search.search(query)));

  useEffect(() => controller.stop, [controller]);
  useFocusEffect(useCallback(() => controller.refresh(), [controller]));

  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  return {
    ...state,
    setText: controller.setText,
    setFilters: controller.setFilters,
    clearFilters: controller.clearFilters,
    refresh: controller.refresh,
  };
}
