import {
  EMPTY_SEARCH,
  isSearchActive,
  normalizeSearchQuery,
  SEARCH,
  type SearchQuery,
} from '@/domain/search';
import type { SearchResult } from '@/repositories/search-repository';

/**
 * - `idle`: no words and no filters; the screen explains what search covers.
 * - `searching`: a search is waiting for typing to pause or is running. `result` still holds the
 *   previous answer, so the list does not flicker while typing.
 * - `done`: `result` answers `query`. An empty `result.entries` is the "nothing matches" state.
 * - `failed`: the last search failed; `result` keeps the previous answer, if any.
 */
export type SearchPhase = 'idle' | 'searching' | 'done' | 'failed';

export type SearchState = {
  phase: SearchPhase;
  query: SearchQuery;
  result: SearchResult | null;
};

type Listener = () => void;

export type SearchControllerOptions = {
  /** Quiet time after typing before a search runs; defaults to `SEARCH.debounceMs`. */
  debounceMs?: number;
};

/**
 * Holds the search query and its result. Typing is debounced; filter changes and refreshes run
 * at once. Only the newest request may update the state, so a slow, older search can never
 * overwrite a newer answer. Queries and errors are never logged (they are user content).
 * Designed for React's `useSyncExternalStore`.
 */
export class SearchController {
  private state: SearchState = { phase: 'idle', query: EMPTY_SEARCH, result: null };
  private readonly listeners = new Set<Listener>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private latestRequest = 0;
  private readonly debounceMs: number;

  constructor(
    private readonly run: (query: SearchQuery) => Promise<SearchResult>,
    options: SearchControllerOptions = {},
  ) {
    this.debounceMs = options.debounceMs ?? SEARCH.debounceMs;
  }

  getState = (): SearchState => this.state;

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Changes the words; the search runs once typing pauses. */
  setText = (text: string): void => {
    this.change({ ...this.state.query, text }, true);
  };

  /** Changes filters (anything but the words); the search runs at once. */
  setFilters = (filters: Partial<Omit<SearchQuery, 'text'>>): void => {
    this.change({ ...this.state.query, ...filters }, false);
  };

  /** Removes every filter and keeps the words. */
  clearFilters = (): void => {
    this.change({ ...EMPTY_SEARCH, text: this.state.query.text }, false);
  };

  /** Runs the current query again, e.g. when the screen regains focus after an edit. */
  refresh = (): void => {
    if (this.state.phase !== 'idle') this.change(this.state.query, false);
  };

  /**
   * Cancels a waiting search and ignores the answer of a running one (on unmount). Not final:
   * React may mount the screen again, and the next change or `refresh` searches as usual.
   */
  stop = (): void => {
    this.cancelTimer();
    this.latestRequest++;
  };

  private change(next: SearchQuery, debounce: boolean): void {
    const query = normalizeSearchQuery(next);
    this.cancelTimer();
    const request = ++this.latestRequest;

    if (!isSearchActive(query)) {
      this.update({ phase: 'idle', query, result: null });
      return;
    }
    this.update({ phase: 'searching', query, result: this.state.result });
    if (debounce) {
      this.timer = setTimeout(() => {
        this.timer = null;
        void this.execute(request, query);
      }, this.debounceMs);
    } else {
      void this.execute(request, query);
    }
  }

  private async execute(request: number, query: SearchQuery): Promise<void> {
    try {
      const result = await this.run(query);
      if (request === this.latestRequest) this.update({ phase: 'done', query, result });
    } catch {
      if (request === this.latestRequest) {
        this.update({ phase: 'failed', query, result: this.state.result });
      }
    }
  }

  private cancelTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private update(next: SearchState): void {
    this.state = next;
    this.listeners.forEach((listener) => listener());
  }
}
