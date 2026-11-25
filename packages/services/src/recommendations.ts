import {
  catalogProductFeatures,
  exploreDims,
  FAVOURITE_P,
  featureVector,
  isDecaf,
  methodMatch,
  pricePerKg,
  recommend,
  seededRng,
  starsToP,
  tasteProfile,
  userProductFeatures,
  type BrewMethod,
  type CatalogProduct,
  type Explanation,
  type Product,
  type RatedProduct,
} from '@cuplog/core';

/** Filters of the Discover screen (README D3). */
export interface RecoQuery {
  /** "good for espresso" / "good for filter" (omni counts for both) */
  roastFor?: 'espresso' | 'filter';
  maxPricePerKg?: number;
  roaster?: string;
  includeDecaf?: boolean;
  limit?: number;
}

export interface RecommendationView {
  item: CatalogProduct;
  score: number;
  similarity: number | null;
  explanation: Explanation;
  /** the favourite named by a `similarTo` explanation */
  similarProduct: { id: string; roaster: string; name: string } | null;
  wishlisted: boolean;
  pricePerKg: number | null;
}

export interface RecommendationsView {
  items: RecommendationView[];
  /** rated coffees and favourites that shaped the profile; < 5 means "cold start" (README §7.4) */
  ratedProducts: number;
  coldStart: boolean;
}

const ESPRESSO: readonly BrewMethod[] = ['espressoMachine', 'flairNeo', 'moka', 'beanToCup'];
const FILTER: readonly BrewMethod[] = ['v60', 'chemex', 'kalita', 'frenchPress', 'filterMachine', 'coldBrew'];

/** Espresso and/or filter, from the brewing gear you own (AeroPress counts for neither); all gear = no preference. */
export function preferredRoastFor(owned: readonly BrewMethod[]): ('espresso' | 'filter')[] {
  const e = owned.some((m) => ESPRESSO.includes(m));
  const f = owned.some((m) => FILTER.includes(m));
  return e && f ? [] : [...(e ? (['espresso'] as const) : []), ...(f ? (['filter'] as const) : [])];
}

/** 75th percentile of what you paid per kg (bags with price and weight), null without any. */
export function usualPricePerKg(bags: readonly { priceEur: number | null; weightG: number | null }[]): number | null {
  const xs = bags.flatMap((b) => (b.priceEur && b.weightG ? [(b.priceEur / b.weightG) * 1000] : [])).sort((a, b) => a - b);
  if (!xs.length) return null;
  return xs[Math.min(xs.length - 1, Math.floor(0.75 * (xs.length - 1) + 0.5))]!;
}

/** A small stable hash so the exploration picks change daily, not on every refresh. */
function daySeed(nowMs: number): number {
  const day = Math.floor(nowMs / 86_400_000);
  return (day * 2654435761) >>> 0;
}

export interface RecoInputs {
  products: readonly Product[];
  bags: readonly { priceEur: number | null; weightG: number | null }[];
  catalog: readonly CatalogProduct[];
  wishlist: readonly string[];
  dismissed: readonly string[];
  ownedMethods: readonly BrewMethod[];
  nowMs: number;
}

/** Your coffee's preference −1 … +1 from its stars (3 ★ → 0, 5 ★ → +1); an unrated favourite counts as liked. */
export const coffeeP = (p: Pick<Product, 'rating' | 'favourite'>): number | null =>
  p.rating ? starsToP(p.rating.stars, null) : p.favourite ? FAVOURITE_P : null;

/** Your products as recommender inputs: vector + preference. */
export function ratedProducts(i: Pick<RecoInputs, 'products' | 'catalog'>): RatedProduct[] {
  const catalog = new Map(i.catalog.map((c) => [c.id, c]));
  return i.products
    .filter((p) => !p.deletedAt)
    .map((p) => {
      const vector = featureVector(
        userProductFeatures(p, {
          catalog: p.catalogId ? catalog.get(p.catalogId) : undefined,
          flavourTags: p.rating?.flavourTags ?? [],
          profile: null,
          advancedCount: 0,
        }),
      );
      return { productId: p.id, catalogId: p.catalogId, vector, p: coffeeP(p), dims: exploreDims(vector) };
    });
}

export function buildRecommendations(i: RecoInputs, q: RecoQuery = {}): RecommendationsView {
  const mine = ratedProducts(i);
  const rated = mine.filter((m) => m.p !== null);
  const profile = tasteProfile(rated.map((m) => ({ vector: m.vector, p: m.p! })));

  const likedDecaf = i.products.some((p) => p.decaf);
  const candidates = i.catalog
    .filter((c) => (q.includeDecaf ?? likedDecaf) || !isDecaf(c))
    .filter((c) => !q.roastFor || methodMatch(c.roastFor, [q.roastFor]) === 1)
    .filter((c) => q.maxPricePerKg === undefined || (pricePerKg(c) ?? Infinity) <= q.maxPricePerKg)
    .filter((c) => !q.roaster || c.roaster === q.roaster)
    .map((c) => ({ product: c, vector: featureVector(catalogProductFeatures(c)) }));

  const recs = recommend({
    candidates,
    mine,
    profile,
    preferredRoastFor: q.roastFor ? [q.roastFor] : preferredRoastFor(i.ownedMethods),
    usualPricePerKg: usualPricePerKg(i.bags),
    dismissed: new Set(i.dismissed),
    rng: seededRng(daySeed(i.nowMs)),
    limit: q.limit ?? 20,
  });
  const byId = new Map(candidates.map((c) => [c.product.id, c.product]));
  const products = new Map(i.products.map((p) => [p.id, p]));
  const wish = new Set(i.wishlist);
  return {
    items: recs.map((r) => {
      const fav = r.explanation.kind === 'similarTo' ? products.get(r.explanation.productId) : undefined;
      const item = byId.get(r.catalogId)!;
      return {
        item,
        score: r.score,
        similarity: r.similarity,
        explanation: r.explanation,
        similarProduct: fav ? { id: fav.id, roaster: fav.roaster, name: fav.name } : null,
        wishlisted: wish.has(r.catalogId),
        pricePerKg: pricePerKg(item),
      };
    }),
    ratedProducts: rated.length,
    coldStart: rated.length < 5,
  };
}
