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
    reviews: [],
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

/** At the shelf: buy it again, it was okay, or leave it there. */
export type Verdict = 'buy' | 'okay' | 'avoid';

/** Stars at or above this mean "buy"; at or below `AVOID_MAX`, "avoid"; in between, "okay". */
export const BUY_MIN = 3.5;
export const AVOID_MAX = 2.5;

/** Your verdict on a coffee: from its stars, a favourite you haven't rated is a "buy"; null when you have neither. */
export function verdictOf(p: Pick<Product, 'rating' | 'favourite'> | null): Verdict | null {
  if (!p) return null;
  if (!p.rating) return p.favourite ? 'buy' : null;
  return p.rating.stars >= BUY_MIN ? 'buy' : p.rating.stars <= AVOID_MAX ? 'avoid' : 'okay';
}

/** One brand's coffees within a verdict. */
export interface BrandGroup {
  brand: string;
  items: LibraryItem[];
}

export type MyCoffeesView = Record<Verdict, BrandGroup[]> & {
  /** coffees in all groups */
  total: number;
};

export type MyCoffeesQuery = Pick<LibraryQuery, 'text' | 'originNames'>;

const brandKey = (s: string): string => s.trim().toLocaleLowerCase('de');
const starsOf = (i: LibraryItem): number => i.product?.rating?.stars ?? Number.POSITIVE_INFINITY;
const nameOf = (i: LibraryItem): string => i.catalog?.name ?? i.product!.name;

/**
 * The coffees you rated (and unrated favourites) by verdict, grouped by brand: brands A–Z,
 * the best first under "buy" and "okay", the worst first under "avoid".
 */
export function buildMyCoffees(catalog: readonly CatalogProduct[], products: readonly Product[], q: MyCoffeesQuery = {}): MyCoffeesView {
  const { items } = buildLibrary(catalog, products, { ...q, limit: Number.MAX_SAFE_INTEGER });
  const view: MyCoffeesView = { buy: [], okay: [], avoid: [], total: 0 };
  const groups = new Map<string, BrandGroup>();
  for (const i of items) {
    const verdict = verdictOf(i.product);
    if (!verdict) continue;
    const brand = i.catalog?.roaster ?? i.product!.roaster;
    const key = `${verdict}|${brandKey(brand)}`;
    let g = groups.get(key);
    if (!g) {
      g = { brand, items: [] };
      groups.set(key, g);
      view[verdict].push(g);
    }
    g.items.push(i);
    view.total++;
  }
  const collator = new Intl.Collator('de', { sensitivity: 'base', numeric: true });
  for (const verdict of ['buy', 'okay', 'avoid'] as const) {
    const dir = verdict === 'avoid' ? 1 : -1;
    for (const g of view[verdict]) {
      g.items.sort((a, b) => {
        const sa = starsOf(a);
        const sb = starsOf(b);
        return (sa === sb ? 0 : sa < sb ? -dir : dir) || collator.compare(nameOf(a), nameOf(b));
      });
    }
    view[verdict].sort((a, b) => collator.compare(a.brand, b.brand));
  }
  return view;
}
