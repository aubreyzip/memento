import type { SqlDatabase, SqlValue } from '@/database/connection/sql-database';
import type { Entry } from '@/domain/entries';
import type { Tag } from '@/domain/links-tags';
import {
  isSearchActive,
  normalizeSearchQuery,
  rankSearchHits,
  SEARCH,
  searchTerms,
  type SearchQuery,
} from '@/domain/search';

import { ENTRY_COLUMNS, toEntry, type EntryRow } from './entry-repository';

export type SearchResult = {
  /** Matching entries, best first (`rankSearchHits`), at most `SEARCH.resultLimit`. */
  entries: Entry[];
  /** More entries matched than were returned; the screen asks for a narrower query. */
  hasMore: boolean;
};

/** Search across assigned and Inbox entries (FR-072 to FR-074, O-026, SDD §8.5). */
export interface SearchRepository {
  /** Runs a search. An idle query (no words, no filters) returns nothing. */
  search(query: SearchQuery): Promise<SearchResult>;
  /** Tags at least one entry uses, alphabetically by folded name, for the tag filter. */
  tagsInUse(): Promise<Tag[]>;
}

type RankRow = { id: string; title: string; is_pinned: number; updated_at: string };

const placeholders = (count: number) => Array.from({ length: count }, () => '?').join(', ');

/**
 * Builds the WHERE clause. Every value is a bound parameter; only `?` placeholders and fixed SQL
 * are concatenated. `instr` matches plain substrings, so `%` and `_` in a query need no escaping.
 */
function whereClause(query: SearchQuery): { sql: string; params: SqlValue[] } {
  const conditions: string[] = [];
  const params: SqlValue[] = [];

  // Every word must be in the entry's folded text (title, description, location) or a tag.
  for (const term of searchTerms(query.text)) {
    conditions.push(`(instr(e.search_text, ?) > 0 OR EXISTS (
      SELECT 1 FROM entry_tags et JOIN tags t ON t.id = et.tag_id
      WHERE et.entry_id = e.id AND instr(t.normalized_name, ?) > 0))`);
    params.push(term, term);
  }

  if (query.scope.kind === 'inbox') {
    conditions.push('e.collection_id IS NULL');
  } else if (query.scope.kind === 'collection') {
    conditions.push('e.collection_id = ?');
    params.push(query.scope.collectionId);
  }
  if (query.categoryId !== null) {
    conditions.push('e.category_id = ?');
    params.push(query.categoryId);
  }
  if (query.statuses.length > 0) {
    conditions.push(`e.status IN (${placeholders(query.statuses.length)})`);
    params.push(...query.statuses);
  }
  if (query.priorities.length > 0) {
    conditions.push(`e.priority IN (${placeholders(query.priorities.length)})`);
    params.push(...query.priorities);
  }
  for (const tagId of query.tagIds) {
    conditions.push(
      'EXISTS (SELECT 1 FROM entry_tags et WHERE et.entry_id = e.id AND et.tag_id = ?)',
    );
    params.push(tagId);
  }
  // O-025: by default, archived entries and the entries of archived collections stay hidden.
  if (!query.includeArchived) {
    conditions.push(`e.archived_at IS NULL AND (e.collection_id IS NULL OR EXISTS (
      SELECT 1 FROM collections c WHERE c.id = e.collection_id AND c.archived_at IS NULL))`);
  }

  return { sql: conditions.length > 0 ? conditions.join(' AND ') : '1', params };
}

export class SqliteSearchRepository implements SearchRepository {
  constructor(private readonly db: SqlDatabase) {}

  async search(input: SearchQuery): Promise<SearchResult> {
    const query = normalizeSearchQuery(input);
    if (!isSearchActive(query)) return { entries: [], hasMore: false };

    // Rank every match on its title first, so the cap never drops a better match; then load the
    // full rows of the ones shown.
    const where = whereClause(query);
    const candidates = await this.db.all<RankRow>(
      `SELECT e.id, e.title, e.is_pinned, e.updated_at FROM entries e WHERE ${where.sql}`,
      where.params,
    );
    const ranked = rankSearchHits(
      candidates.map((row) => ({
        id: row.id,
        title: row.title,
        isPinned: row.is_pinned === 1,
        updatedAt: row.updated_at,
      })),
      searchTerms(query.text),
    );
    const shown = ranked.slice(0, SEARCH.resultLimit).map((hit) => hit.id);
    if (shown.length === 0) return { entries: [], hasMore: false };

    const rows = await this.db.all<EntryRow>(
      `SELECT ${ENTRY_COLUMNS} FROM entries WHERE id IN (${placeholders(shown.length)})`,
      shown,
    );
    const byId = new Map(rows.map((row) => [row.id, toEntry(row)]));
    return {
      entries: shown.flatMap((id) => byId.get(id) ?? []),
      hasMore: ranked.length > shown.length,
    };
  }

  async tagsInUse(): Promise<Tag[]> {
    return this.db.all<Tag>(
      `SELECT t.id, t.display_name AS name, t.normalized_name AS normalizedName
       FROM tags t WHERE EXISTS (SELECT 1 FROM entry_tags et WHERE et.tag_id = t.id)
       ORDER BY t.normalized_name`,
    );
  }
}
