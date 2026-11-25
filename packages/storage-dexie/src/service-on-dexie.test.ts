import { describe, expect, it } from 'vitest';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { makeTestService } from '@cuplog/services/testing';
import { createDexieRepos } from './repos';

describe('services on Dexie', () => {
  it('rates a new coffee inside a transaction', async () => {
    const repos = createDexieRepos({ name: 'svc', indexedDB: new IDBFactory(), IDBKeyRange });
    const { svc } = makeTestService('2026-10-16T08:00:00+02:00', repos);
    const p = await svc.rateCoffee({ product: { roaster: 'Supremo', name: 'Espresso Blend' } }, { stars: 4, note: 'nutty' });
    const b = await svc.addBag({ productId: p.id });
    expect((await svc.getProduct(p.id)).rating).toMatchObject({ stars: 4, note: 'nutty' });
    expect((await svc.getBag(b.id)).status).toBe('unopened');
    expect((await svc.listLibrary({ filter: 'rated' })).items.map((i) => i.product?.id)).toEqual([p.id]);
  });
});
