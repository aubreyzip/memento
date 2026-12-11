import type { CatalogServices } from '@/features/catalog/catalog-services';

import type { SearchLookup } from './search-display';

/**
 * Every collection (archived ones last), type, and category, and the tags in use: what search
 * results and the Home dashboard need to say where an entry lives.
 */
export async function loadLookup({
  collections,
  collectionTypes,
  categories,
  search,
}: CatalogServices): Promise<SearchLookup> {
  const [active, archived, types, allCategories, tags] = await Promise.all([
    collections.list({ archived: false }),
    collections.list({ archived: true }),
    collectionTypes.listAll(),
    categories.listAll(),
    search.tagsInUse(),
  ]);
  return {
    collections: new Map([...active, ...archived].map((item) => [item.id, item])),
    types: new Map(types.map((type) => [type.id, type])),
    categories: new Map(allCategories.map((category) => [category.id, category])),
    tags,
  };
}
