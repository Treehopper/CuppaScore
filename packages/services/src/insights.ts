import type { CatalogProduct, FlavourTag, Product } from '@cuplog/core';

/** Stats screen (README §9.3 item 3): what your coffee ratings say about your taste. */

export interface GroupStars {
  /** roaster name, ISO country code (or your own wording), process or roast level 1–3 */
  key: string;
  n: number;
  meanStars: number;
}

export interface InsightsView {
  rated: number;
  favourites: number;
  meanStars: number | null;
  /** star histogram 0.5 … 5 */
  distribution: { value: number; n: number }[];
  /** best rated first, up to 10 */
  top: { productId: string; roaster: string; name: string; stars: number }[];
  byRoaster: GroupStars[];
  /** blends count for each origin */
  byOrigin: GroupStars[];
  byProcess: GroupStars[];
  byRoast: GroupStars[];
  /** flavour tags of coffees you rated 4 ★ or more, most frequent first */
  likedTags: { tag: FlavourTag; n: number }[];
}

export const LIKED_STARS = 4;

function groups(items: readonly { keys: string[]; stars: number }[]): GroupStars[] {
  const acc = new Map<string, { n: number; sum: number }>();
  for (const { keys, stars } of items) {
    for (const k of new Set(keys)) {
      const g = acc.get(k) ?? { n: 0, sum: 0 };
      acc.set(k, { n: g.n + 1, sum: g.sum + stars });
    }
  }
  return [...acc]
    .map(([key, g]) => ({ key, n: g.n, meanStars: Math.round((g.sum / g.n) * 100) / 100 }))
    .sort((a, b) => b.meanStars - a.meanStars || b.n - a.n || a.key.localeCompare(b.key));
}

export function buildInsights(i: { products: readonly Product[]; catalog: readonly CatalogProduct[] }): InsightsView {
  const catalog = new Map(i.catalog.map((c) => [c.id, c]));
  const live = i.products.filter((p) => !p.deletedAt);
  const rated = live
    .filter((p) => p.rating)
    .map((p) => ({ p, c: p.catalogId ? catalog.get(p.catalogId) : undefined, stars: p.rating!.stars }));

  const distribution = Array.from({ length: 10 }, (_, k) => {
    const value = (k + 1) / 2;
    return { value, n: rated.filter((r) => r.stars === value).length };
  });
  const tagCounts = new Map<FlavourTag, number>();
  for (const r of rated) if (r.stars >= LIKED_STARS) for (const t of r.p.rating!.flavourTags) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);

  return {
    rated: rated.length,
    favourites: live.filter((p) => p.favourite).length,
    meanStars: rated.length ? Math.round((rated.reduce((a, r) => a + r.stars, 0) / rated.length) * 100) / 100 : null,
    distribution,
    top: [...rated]
      .sort((a, b) => b.stars - a.stars || b.p.rating!.ratedAt.localeCompare(a.p.rating!.ratedAt))
      .slice(0, 10)
      .map((r) => ({ productId: r.p.id, roaster: r.p.roaster, name: r.p.name, stars: r.stars })),
    byRoaster: groups(rated.map((r) => ({ keys: [r.p.roaster], stars: r.stars }))),
    byOrigin: groups(
      rated.map((r) => ({
        keys: r.c?.originCountries.length ? r.c.originCountries : r.p.origin.country ? [r.p.origin.country] : [],
        stars: r.stars,
      })),
    ),
    byProcess: groups(rated.map((r) => ({ keys: r.p.process ? [r.p.process] : [], stars: r.stars }))),
    byRoast: groups(rated.map((r) => ({ keys: r.p.roastLevel ? [String(r.p.roastLevel)] : [], stars: r.stars }))),
    likedTags: [...tagCounts].map(([tag, n]) => ({ tag, n })).sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag)),
  };
}
