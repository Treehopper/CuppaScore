import { CATALOG_CSV_COLUMNS } from '@cuplog/core';
import { makeRating } from '@cuplog/core/testing';
import { describe, expect, it } from 'vitest';
import { isDomainError } from './errors';
import { verdictOf } from './library';
import { makeTestService } from './testing';

async function setup() {
  const t = makeTestService();
  const product = await t.svc.addProduct({ roaster: 'Vits der Kaffee', name: 'Ethiopia Guji Natural', process: 'natural', roastLevel: 2 });
  const bag = await t.svc.addBag({ productId: product.id, label: 'Bag #3', weightG: 250, roastDate: '2026-10-02' });
  return { ...t, product, bag };
}

async function expectCode(p: Promise<unknown>, code: string) {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(isDomainError(err), `expected DomainError ${code}, got ${String(err)}`).toBe(true);
  expect((err as { code: string }).code).toBe(code);
}

describe('products & bags', () => {
  it('creates records with server-ready meta', async () => {
    const { product, bag } = await setup();
    expect(product).toMatchObject({ ownerId: 'local', rev: 1, deletedAt: null, createdAt: '2026-10-16T08:00:00+02:00' });
    expect(product.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(bag.productId).toBe(product.id);
  });

  it('validates input and references', async () => {
    const { svc } = await setup();
    await expectCode(svc.addProduct({ roaster: '', name: 'x' }), 'VALIDATION');
    await expectCode(svc.addBag({ productId: 'nope' }), 'NOT_FOUND');
  });

  it('updates bump rev and updatedAt', async () => {
    const { svc, bag, clock } = await setup();
    clock.advance(60_000);
    const b = await svc.updateBag(bag.id, { openedAt: '2026-10-16' });
    expect(b.rev).toBe(2);
    expect(b.updatedAt).toBe('2026-10-16T08:01:00+02:00');
    expect((await svc.getBag(bag.id)).status).toBe('open');
  });

  it('lists bags open first, with freshness and warnings', async () => {
    const { svc, product, bag } = await setup();
    const unopened = await svc.addBag({ productId: product.id, label: 'Bag #4' });
    await svc.addBag({ productId: product.id, label: 'old', finishedAt: '2026-10-01', openedAt: '2026-09-01' });
    await svc.updateBag(bag.id, { openedAt: '2026-10-15' });
    const views = await svc.listBags();
    expect(views.map((v) => v.bag.label)).toEqual(['Bag #3', 'Bag #4', 'old']);
    expect(views[0]).toMatchObject({ status: 'open', freshness: { daysSinceRoast: 14 } });
    expect(views[1]!.bag.id).toBe(unopened.id);
    expect((await svc.listBags({ status: ['finished'] })).length).toBe(1);
  });
});

describe('coffee ratings', () => {
  it('rates, re-rates and clears a coffee; details edits keep the rating', async () => {
    const { svc, product, clock } = await setup();
    const r1 = await svc.rateCoffee({ productId: product.id }, { stars: 4.5, flavourTags: ['berry'], note: 'juicy' });
    expect(r1.rating).toEqual({ stars: 4.5, flavourTags: ['berry'], note: 'juicy', ratedAt: '2026-10-16T08:00:00+02:00' });
    expect(r1.rev).toBe(2);
    clock.advance(60_000);
    expect((await svc.rateCoffee({ productId: product.id }, { stars: 3 })).rating).toMatchObject({ stars: 3, flavourTags: [], note: '', ratedAt: '2026-10-16T08:01:00+02:00' });
    expect((await svc.updateProduct(product.id, { name: 'Renamed' })).rating?.stars).toBe(3);
    expect((await svc.rateCoffee({ productId: product.id }, null)).rating).toBeNull();
    await expectCode(svc.rateCoffee({ productId: product.id }, { stars: 6 }), 'VALIDATION');
    await expectCode(svc.rateCoffee({ productId: product.id }, { stars: 2.25 }), 'VALIDATION');
    await expectCode(svc.rateCoffee({ productId: 'nope' }, { stars: 3 }), 'NOT_FOUND');
  });

  it('rating a new coffee creates it in one step', async () => {
    const { svc } = await setup();
    const p = await svc.rateCoffee({ product: { roaster: 'Wildkaffee', name: 'Brasil', catalogId: 'wild-brasil' } }, { stars: 4 });
    expect(p).toMatchObject({ rev: 1, catalogId: 'wild-brasil', rating: { stars: 4 } });
    expect((await svc.getProduct(p.id)).rating?.stars).toBe(4);
    await expectCode(svc.rateCoffee({ product: { roaster: '', name: 'x' } }, { stars: 4 }), 'VALIDATION');
    expect((await svc.listProducts()).length).toBe(2);
  });

  it('adopts the old cup ratings once', async () => {
    const { svc, repos, product } = await setup();
    const other = await svc.addProduct({ roaster: 'Supremo', name: 'Espresso' });
    const swiped = await svc.addProduct({ roaster: 'Supremo', name: 'Swiped' });
    const rated = await svc.rateCoffee({ product: { roaster: 'Supremo', name: 'Rated' } }, { stars: 2 });
    await repos.ratings.put(makeRating({ productId: product.id, level: 'advanced', overall: 4, flavourTags: ['berry'] }));
    await repos.ratings.put(makeRating({ productId: product.id, overall: 5, ratedAt: '2026-10-15T09:00:00+02:00' }));
    await repos.ratings.put(makeRating({ productId: swiped.id, level: 'swipe', swipe: 'more' }));
    await repos.ratings.put(makeRating({ productId: rated.id, overall: 5 }));
    expect(await svc.adoptCupRatings()).toBe(2);
    expect((await svc.getProduct(product.id)).rating).toEqual({ stars: 4.5, flavourTags: ['berry'], note: '', ratedAt: '2026-10-15T09:00:00+02:00' });
    expect((await svc.getProduct(swiped.id)).rating?.stars).toBe(4);
    expect((await svc.getProduct(other.id)).rating).toBeNull();
    expect((await svc.getProduct(rated.id)).rating?.stars).toBe(2);
    await svc.rateCoffee({ productId: product.id }, null);
    expect(await svc.adoptCupRatings()).toBe(0);
    expect((await svc.getProduct(product.id)).rating).toBeNull();
  });
});

describe('library', () => {
  const CSV = [
    CATALOG_CSV_COLUMNS.join(','),
    'vits-guji,Vits der Kaffee,München,Guji,ET,,natural,,1,filter,Blaubeere,250,16.90,,true,2026-10-17',
    'vits-kenya,Vits der Kaffee,München,Kenia Nyeri,KE,,washed,,1,filter,Zitrone,250,17.90,,true,2026-10-17',
    'wild-brasil,Wildkaffee,Farchant,Brasil Cerrado,BR,,natural,,3,espresso,Schokolade,250,14.50,,false,2026-10-17',
  ].join('\n');

  it('joins catalog coffees with yours, adds your own, filters and searches', async () => {
    const { svc, product } = await setup(); // own coffee, not in the catalog
    await svc.importCatalogCsv(CSV);
    const kenya = await svc.rateCoffee({ product: { roaster: 'Vits der Kaffee', name: 'Kenia Nyeri', catalogId: 'vits-kenya' } }, { stars: 4 });
    await svc.rateCoffee({ productId: product.id }, { stars: 5 });
    const all = await svc.listLibrary();
    expect(all.total).toBe(4);
    // sold-out last
    expect(all.items.at(-1)!.catalog?.id).toBe('wild-brasil');
    expect(all.items.find((i) => i.catalog?.id === 'vits-kenya')!.product?.id).toBe(kenya.id);
    expect(all.items.find((i) => i.product?.id === product.id)!.catalog).toBeNull();

    const rated = await svc.listLibrary({ filter: 'rated' });
    expect(rated.items.map((i) => i.product!.rating!.stars)).toEqual([5, 4]);
    expect((await svc.listLibrary({ filter: 'unrated' })).total).toBe(2);
    expect((await svc.listLibrary({ text: 'äthiopien', originNames: { ET: 'Äthiopien' } })).items.map((i) => i.catalog?.id)).toEqual(['vits-guji']);
    expect((await svc.listLibrary({ text: 'guji natural' })).items.map((i) => i.product?.id ?? i.catalog?.id)).toEqual([product.id, 'vits-guji']);
    expect((await svc.listLibrary({ roaster: 'Wildkaffee' })).total).toBe(1);
    expect((await svc.listLibrary({ limit: 1 })).items).toHaveLength(1);

    expect(await svc.getCoffee({ catalogId: 'vits-kenya' })).toMatchObject({ catalog: { id: 'vits-kenya' }, product: { id: kenya.id } });
    expect(await svc.getCoffee({ catalogId: 'vits-guji' })).toMatchObject({ catalog: { id: 'vits-guji' }, product: null });
    expect(await svc.getCoffee({ productId: kenya.id })).toMatchObject({ catalog: { id: 'vits-kenya' } });
    await expectCode(svc.getCoffee({ catalogId: 'nope' }), 'NOT_FOUND');
  });

  it('my coffees: buy / okay / avoid by brand, brands A–Z, unrated favourites to buy', async () => {
    const { svc, product } = await setup(); // own coffee, not in the catalog
    await svc.importCatalogCsv(CSV);
    await svc.rateCoffee({ product: { roaster: 'Vits der Kaffee', name: 'Kenia Nyeri', catalogId: 'vits-kenya' } }, { stars: 4 });
    await svc.rateCoffee({ product: { roaster: 'Vits der Kaffee', name: 'Guji', catalogId: 'vits-guji' } }, { stars: 1.5 });
    await svc.rateCoffee({ product: { roaster: 'Wildkaffee', name: 'Brasil Cerrado', catalogId: 'wild-brasil' } }, { stars: 3 });
    await svc.addProduct({ roaster: 'dallmayr ', name: 'Prodomo', favourite: true });
    await svc.addProduct({ roaster: 'Tchibo', name: 'Feine Milde' }); // unrated: not listed
    await svc.rateCoffee({ productId: product.id }, { stars: 2.5 });

    const v = await svc.listMyCoffees();
    const names = (gs: { brand: string; items: { catalog: { name: string } | null; product: { name: string } | null }[] }[]) =>
      gs.map((g) => [g.brand, g.items.map((i) => i.catalog?.name ?? i.product!.name)]);
    expect(names(v.buy)).toEqual([
      ['dallmayr', ['Prodomo']],
      ['Vits der Kaffee', ['Kenia Nyeri']],
    ]);
    expect(names(v.okay)).toEqual([['Wildkaffee', ['Brasil Cerrado']]]);
    // your own coffee and a catalog coffee of the same brand share a group, worst first
    expect(names(v.avoid)).toEqual([['Vits der Kaffee', ['Guji', 'Ethiopia Guji Natural']]]);
    expect(v.total).toBe(5);
    expect((await svc.listMyCoffees({ text: 'kenia' })).buy.flatMap((g) => g.items)).toHaveLength(1);
    expect((await svc.listMyCoffees({ text: 'kenia' })).total).toBe(1);
  });

  it('verdictOf: thresholds and favourites', () => {
    expect(verdictOf(null)).toBeNull();
    expect(verdictOf({ rating: null, favourite: false })).toBeNull();
    expect(verdictOf({ rating: null, favourite: true })).toBe('buy');
    const r = (stars: number) => ({ rating: { stars, flavourTags: [], note: '', ratedAt: '2026-10-16T08:00:00+02:00' }, favourite: true });
    expect([5, 3.5, 3, 2.5, 0.5].map((s) => verdictOf(r(s)))).toEqual(['buy', 'buy', 'okay', 'avoid', 'avoid']);
  });
});

describe('settings & insights', () => {
  it('settings default and validate', async () => {
    const { svc } = await setup();
    expect((await svc.getSettings()).halfLifeDays).toBe(60);
    const s = await svc.updateSettings({ halfLifeDays: 30, ownedMethods: ['aeropress', 'flairNeo'] });
    expect(s).toMatchObject({ halfLifeDays: 30, rev: 1 });
    await expectCode(svc.updateSettings({ halfLifeDays: -1 }), 'VALIDATION');
  });

  it('insights group your ratings', async () => {
    const { svc, product } = await setup();
    await svc.updateProduct(product.id, { origin: { country: 'Äthiopien' } });
    await svc.rateCoffee({ productId: product.id }, { stars: 5, flavourTags: ['berry', 'floral'] });
    await svc.rateCoffee({ product: { roaster: 'Vits der Kaffee', name: 'Kenia', process: 'washed', roastLevel: 1 } }, { stars: 3, flavourTags: ['citrus'] });
    await svc.rateCoffee({ product: { roaster: 'Supremo', name: 'Espresso', process: 'natural', roastLevel: 3 } }, { stars: 4, flavourTags: ['chocolate', 'berry'] });
    await svc.addProduct({ roaster: 'Dallmayr', name: 'Prodomo', favourite: true });
    const i = await svc.getInsights();
    expect(i).toMatchObject({ rated: 3, favourites: 1, meanStars: 4 });
    expect(i.distribution.filter((d) => d.n).map((d) => d.value)).toEqual([3, 4, 5]);
    expect(i.top.map((t) => t.stars)).toEqual([5, 4, 3]);
    expect(i.byRoaster).toEqual([
      { key: 'Vits der Kaffee', n: 2, meanStars: 4 },
      { key: 'Supremo', n: 1, meanStars: 4 },
    ]);
    expect(i.byOrigin).toEqual([{ key: 'Äthiopien', n: 1, meanStars: 5 }]);
    expect(i.byProcess.map((g) => g.key)).toEqual(['natural', 'washed']);
    expect(i.byRoast.map((g) => g.key)).toEqual(['2', '3', '1']);
    expect(i.likedTags).toEqual([
      { tag: 'berry', n: 2 },
      { tag: 'chocolate', n: 1 },
      { tag: 'floral', n: 1 },
    ]);
  });
});
