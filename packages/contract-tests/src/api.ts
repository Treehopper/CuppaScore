import { describe, expect, it } from 'vitest';
import type { CupLogApi } from '@cuplog/api';
import { isApiError } from '@cuplog/api';

async function codeOf(p: Promise<unknown>): Promise<string | null> {
  try {
    await p;
    return null;
  } catch (e) {
    expect(isApiError(e), `expected ApiError, got ${String(e)}`).toBe(true);
    return (e as { code: string }).code;
  }
}

/**
 * API contract (README §8.6): the same suite runs against the in-process LocalApi, the
 * worker transport and, later, HttpApi. `make` returns an API over empty storage whose clock
 * reads 2026-10-16T08:00:00+02:00.
 */
export function describeApiContract(name: string, make: () => Promise<CupLogApi> | CupLogApi): void {
  describe(`API contract: ${name}`, () => {
    it('library flow: catalog coffee → rating → library → bag', async () => {
      const api = await make();
      await api.importCatalogCsv(
        [
          'id,roaster,roaster_city,name,origin_countries,region,process,varieties,roast_level,roast_for,tasting_notes,weight_g,price_eur,url,available,updated_at',
          'vits-guji,Vits der Kaffee,München,Guji,ET,,natural,,1,filter,Blaubeere,250,16.90,,true,2026-10-17',
        ].join('\n'),
      );
      expect(await api.getCoffee({ catalogId: 'vits-guji' })).toMatchObject({ catalog: { id: 'vits-guji' }, product: null });
      const p = await api.rateCoffee({ product: { roaster: 'Vits der Kaffee', name: 'Guji', catalogId: 'vits-guji' } }, { stars: 4.5, flavourTags: ['berry'] });
      expect(p.rating).toMatchObject({ stars: 4.5, flavourTags: ['berry'], note: '', ratedAt: '2026-10-16T08:00:00+02:00' });
      const lib = await api.listLibrary({ filter: 'rated' });
      expect(lib).toMatchObject({ total: 1, items: [{ catalog: { id: 'vits-guji' }, product: { id: p.id } }] });
      const b = await api.addBag({ productId: p.id, label: 'Bag #3', roastDate: '2026-10-02' });
      expect((await api.listBags())[0]).toMatchObject({ bag: { id: b.id }, status: 'unopened', product: { id: p.id } });
      expect((await api.listProducts())[0]).toMatchObject({ bags: 1 });
      expect((await api.rateCoffee({ productId: p.id }, null)).rating).toBeNull();
    });

    it('errors carry codes, not text', async () => {
      const api = await make();
      expect(await codeOf(api.getBag('missing'))).toBe('NOT_FOUND');
      expect(await codeOf(api.addProduct({ roaster: '', name: '' }))).toBe('VALIDATION');
      const p = await api.addProduct({ roaster: 'R', name: 'N' });
      expect(await codeOf(api.rateCoffee({ productId: p.id }, { stars: 7 }))).toBe('VALIDATION');
      expect(await codeOf(api.getCoffee({ catalogId: 'missing' }))).toBe('NOT_FOUND');
    });

    it('settings', async () => {
      const api = await make();
      expect((await api.getSettings()).catalogRegion).toBe('munich');
      expect((await api.updateSettings({ ownedMethods: ['v60'] })).ownedMethods).toEqual(['v60']);
    });

    it('insights cross the transport', async () => {
      const api = await make();
      await api.rateCoffee({ product: { roaster: 'R', name: 'N', process: 'washed' } }, { stars: 4 });
      const ins = await api.getInsights();
      expect(ins).toMatchObject({ rated: 1, meanStars: 4, byProcess: [{ key: 'washed', n: 1, meanStars: 4 }] });
      expect(await api.adoptCupRatings()).toBe(0);
    });

    it('notifies subscribers after commands only', async () => {
      const api = await make();
      const seen: string[] = [];
      const off = api.subscribe('products', () => seen.push('products'));
      api.subscribe('bags', () => seen.push('bags'));
      await api.listProducts();
      const p = await api.addProduct({ roaster: 'R', name: 'N' });
      await api.rateCoffee({ productId: p.id }, { stars: 3 });
      off();
      await api.updateProduct(p.id, { name: 'M' });
      expect(seen).toEqual(['products', 'products']);
    });

    it('exports and imports bundles; CSV', async () => {
      const api = await make();
      await api.rateCoffee({ product: { roaster: 'R', name: 'N' } }, { stars: 4 });
      const bundle = await api.exportAll();
      expect(bundle.products[0]!.rating?.stars).toBe(4);
      const seen: string[] = [];
      api.subscribe('products', () => seen.push('products'));
      const report = await api.importAll(JSON.parse(JSON.stringify(bundle)), 'replace');
      expect(report.products.added).toBe(1);
      expect(seen).toEqual(['products']);
      expect(await codeOf(api.importAll({ nope: true }, 'merge'))).toBe('UNSUPPORTED_SCHEMA_VERSION');
      expect((await api.exportRatingsCsv()).split('\r\n')[0]).toMatch(/^productId,catalogId,roaster,name/);
    });
  });
}
