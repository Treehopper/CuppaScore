import {
  EXPORT_SCHEMA_VERSION,
  migrateBundle,
  toCsv,
  toZonedIso,
  type ExportBundle,
  type RecordMeta,
} from '@cuplog/core';
import { DomainError } from './errors';
import type { Ctx, Repo, Repositories } from './ports';

export type ImportMode = 'merge' | 'replace';

export interface ImportCounts {
  added: number;
  updated: number;
  skipped: number;
}

export interface ImportReport {
  mode: ImportMode;
  products: ImportCounts;
  bags: ImportCounts;
  ratings: ImportCounts;
  venues: ImportCounts;
  settings: 'replaced' | 'kept' | 'none';
}

/** The newer of two versions of a record wins: higher rev, then later updatedAt. */
function isNewer(a: RecordMeta, b: RecordMeta): boolean {
  return a.rev > b.rev || (a.rev === b.rev && Date.parse(a.updatedAt) > Date.parse(b.updatedAt));
}

export async function exportAll(repos: Repositories, ctx: Ctx): Promise<ExportBundle> {
  const all = { includeDeleted: true };
  const [products, bags, ratings, venues, settings] = await Promise.all([
    repos.products.list(ctx.ownerId, all),
    repos.bags.list(ctx.ownerId, all),
    repos.ratings.list(ctx.ownerId, all),
    repos.venues.list(ctx.ownerId, all),
    repos.settings.get(ctx.ownerId),
  ]);
  return {
    app: 'cuplog',
    schemaVersion: EXPORT_SCHEMA_VERSION,
    exportedAt: toZonedIso(ctx.clock.now(), settings?.timeZone),
    products,
    bags,
    ratings,
    venues,
    settings: settings ?? null,
  };
}

async function importInto<T extends RecordMeta>(repo: Repo<T>, rows: T[], ownerId: string, mode: ImportMode): Promise<ImportCounts> {
  const counts: ImportCounts = { added: 0, updated: 0, skipped: 0 };
  for (const raw of rows) {
    const row = { ...raw, ownerId };
    const existing = mode === 'merge' ? await repo.get(ownerId, row.id) : undefined;
    if (!existing) {
      await repo.put(row);
      counts.added++;
    } else if (isNewer(row, existing)) {
      await repo.put(row);
      counts.updated++;
    } else {
      counts.skipped++;
    }
  }
  return counts;
}

/**
 * Imports a bundle. "replace" wipes this owner's data first; "merge" keeps the newer version
 * of each record (by rev/updatedAt). Records are re-owned by the importing owner.
 */
export async function importAll(repos: Repositories, ctx: Ctx, raw: unknown, mode: ImportMode): Promise<ImportReport> {
  const res = migrateBundle(raw);
  if (!res.ok) throw new DomainError(res.problem.code, res.problem);
  const b = res.bundle;
  const owner = ctx.ownerId;
  return repos.uow.run(async () => {
    if (mode === 'replace') {
      await Promise.all([
        repos.products.clear(owner),
        repos.bags.clear(owner),
        repos.ratings.clear(owner),
        repos.venues.clear(owner),
        repos.settings.clear(owner),
      ]);
    }
    const products = await importInto(repos.products, b.products, owner, mode);
    const bags = await importInto(repos.bags, b.bags, owner, mode);
    const venues = await importInto(repos.venues, b.venues, owner, mode);
    const ratings = await importInto(repos.ratings, b.ratings, owner, mode);
    let settings: ImportReport['settings'] = 'none';
    if (b.settings) {
      const cur = await repos.settings.get(owner);
      if (!cur || mode === 'replace' || b.settings.rev > cur.rev) {
        await repos.settings.put(owner, b.settings);
        settings = 'replaced';
      } else settings = 'kept';
    }
    return { mode, products, bags, ratings, venues, settings };
  });
}

export const RATINGS_CSV_HEADER = [
  'productId', 'catalogId', 'roaster', 'name', 'origin', 'process', 'roastLevel', 'stars', 'flavourTags', 'favourite', 'ratedAt', 'note',
] as const;

/** Your coffee ratings as CSV for spreadsheets (E2), best first. Enum keys stay untranslated. */
export async function exportRatingsCsv(repos: Repositories, ctx: Ctx): Promise<string> {
  const products = (await repos.products.list(ctx.ownerId)).filter((p) => p.rating);
  products.sort((a, b) => b.rating!.stars - a.rating!.stars || a.rating!.ratedAt.localeCompare(b.rating!.ratedAt));
  const rows = products.map((p) => [
    p.id, p.catalogId, p.roaster, p.name, [p.origin.country, p.origin.region].filter(Boolean).join(', '), p.process, p.roastLevel,
    p.rating!.stars, p.rating!.flavourTags.join(' '), p.favourite, p.rating!.ratedAt, p.rating!.note,
  ]);
  return toCsv([[...RATINGS_CSV_HEADER], ...rows]);
}
