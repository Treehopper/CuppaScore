import { searchCatalog, type CatalogProduct, type Product } from '@cuplog/core';

/**
 * The coffee library: every catalog coffee plus your own coffees that aren't in the catalog,
 * each joined with your product (and so your rating) when you have one.
 */

export type LibraryFilter = 'all' | 'rated' | 'unrated' | 'favourites';

export interface LibraryQuery {
  text?: string;
  filter?: LibraryFilter;
  roaster?: string;
  /** localised country names by ISO code, so "Äthiopien" finds ET (core has no i18n) */
  originNames?: Record<string, string>;
  limit?: number;
}

export interface LibraryItem {
  /** the catalog row; null for a coffee you added yourself */
  catalog: CatalogProduct | null;
  /** your product; null for a catalog coffee you haven't rated or saved */
  product: Product | null;
}

export interface LibraryView {
  items: LibraryItem[];
  /** matches before `limit` */
  total: number;
}

/** A search row for one of your own coffees, so it ranks with the same rules as catalog rows. */
function ownRow(p: Product): CatalogProduct {
  return {
    id: p.id,
    roaster: p.roaster,
    roasterCity: null,
    name: p.name,
    originCountries: [],
    region: [p.origin.country, p.origin.region].filter(Boolean).join(' ') || null,
    process: p.process,
    varietals: p.varietals,
    roastLevel: p.roastLevel,
    roastFor: p.roastFor,
    tastingNotes: p.labelNotes,
    weightG: null,
    priceEur: null,
    url: null,
    available: true,
    updatedAt: p.updatedAt.slice(0, 10),
    source: 'own',
  };
}

const matchesFilter = (i: LibraryItem, f: LibraryFilter): boolean =>
  f === 'all' ||
  (f === 'rated' && !!i.product?.rating) ||
  (f === 'unrated' && !i.product?.rating) ||
  (f === 'favourites' && !!i.product?.favourite);

export function buildLibrary(catalog: readonly CatalogProduct[], products: readonly Product[], q: LibraryQuery = {}): LibraryView {
  const live = products.filter((p) => !p.deletedAt);
  const catalogIds = new Set(catalog.map((c) => c.id));
  // oldest first, so a later duplicate of the same catalog coffee doesn't hide the rated one
  const byCatalog = new Map<string, Product>();
  for (const p of [...live].sort((a, b) => Number(!!b.rating) - Number(!!a.rating) || a.createdAt.localeCompare(b.createdAt))) {
    if (p.catalogId && !byCatalog.has(p.catalogId)) byCatalog.set(p.catalogId, p);
  }
  const own = live.filter((p) => !p.catalogId || !catalogIds.has(p.catalogId));
  const ownById = new Map(own.map((p) => [p.id, p]));

  const rows = [...catalog, ...own.map(ownRow)];
  const names = q.originNames ?? {};
  const found = searchCatalog(
    q.roaster ? rows.filter((r) => r.roaster === q.roaster) : rows,
    { text: q.text, limit: Number.MAX_SAFE_INTEGER },
    (r) => r.originCountries.map((c) => names[c] ?? '').join(' '),
  );
  let items: LibraryItem[] = found.map((r) =>
    ownById.has(r.id) ? { catalog: null, product: ownById.get(r.id)! } : { catalog: r, product: byCatalog.get(r.id) ?? null },
  );
  items = items.filter((i) => matchesFilter(i, q.filter ?? 'all'));
  if (q.filter === 'rated' && !q.text?.trim()) {
    // your ranking: best first, then most recently rated
    items.sort((a, b) => b.product!.rating!.stars - a.product!.rating!.stars || b.product!.rating!.ratedAt.localeCompare(a.product!.rating!.ratedAt));
  }
  return { items: items.slice(0, q.limit ?? 50), total: items.length };
}
