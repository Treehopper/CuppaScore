import {
  aggregate,
  Bag,
  BagFields,
  bagFreshness,
  bagStatus,
  bagWarnings,
  clamp,
  CoffeeRatingInput,
  computeCalibration,
  DomainSettings,
  FlavourTag,
  isoLocalDate,
  Product,
  ProductFields,
  toZonedIso,
  type AggregateOptions,
  type BagFreshness,
  type BagInput,
  type BagStatus,
  type BagWarning,
  type ExportBundle,
  type ProductInput,
  type RecordMeta,
  searchCatalog,
  type CatalogProduct,
  type CatalogRegion,
  type CatalogSearch,
} from '@cuplog/core';
import type { z } from 'zod';
import { exportAll, exportRatingsCsv, importAll, type ImportMode, type ImportReport } from './data';
import { DomainError } from './errors';
import { buildInsights, type InsightsView } from './insights';
import { buildLibrary, buildMyCoffees, type LibraryItem, type LibraryQuery, type LibraryView, type MyCoffeesQuery, type MyCoffeesView } from './library';
import { buildRecommendations, type RecommendationsView, type RecoQuery } from './recommendations';
import { getCatalogInfo, importCatalogCsv, type CatalogImportReport, type CatalogInfo } from './catalog';
import type { CatalogSource, Ctx, Repositories } from './ports';

// ---------- commands ----------

export type AddProductCmd = Omit<ProductInput, 'rating'>;
export type ProductPatch = Partial<AddProductCmd>;
export type AddBagCmd = BagInput;
export type BagPatch = Partial<Omit<BagInput, 'productId'>>;
export type RateCoffeeInput = CoffeeRatingInput;

/** Which coffee to rate: one of yours, or a new one (e.g. prefilled from a catalog row). */
export type CoffeeTarget = { productId: string } | { product: AddProductCmd };

export interface BagQuery {
  status?: BagStatus[];
  productId?: string;
}

// ---------- views (plain JSON) ----------

export interface BagView {
  bag: Bag;
  product: Product | null;
  status: BagStatus;
  freshness: BagFreshness;
  warnings: BagWarning[];
}

export interface ProductView {
  product: Product;
  bags: number;
}

function parseOrThrow<S extends z.ZodType>(schema: S, input: unknown): z.infer<S> {
  const res = schema.safeParse(input);
  if (!res.success) {
    throw new DomainError(
      'VALIDATION',
      res.error.issues.map((i) => ({ path: i.path.join('.'), code: i.code })),
    );
  }
  return res.data;
}

/** Use cases behind the API (README §8.1). Knows ports only, never a concrete adapter. */
export class CupLogService {
  readonly repos: Repositories;
  readonly ctx: Ctx;
  readonly catalogSource: CatalogSource | undefined;

  constructor(repos: Repositories, ctx: Ctx, catalogSource?: CatalogSource) {
    this.repos = repos;
    this.ctx = ctx;
    this.catalogSource = catalogSource;
  }

  // ---------- helpers ----------

  private get owner(): string {
    return this.ctx.ownerId;
  }

  async nowIso(): Promise<string> {
    const s = await this.getSettings();
    return toZonedIso(this.ctx.clock.now(), s.timeZone);
  }

  private async meta(): Promise<RecordMeta> {
    const now = await this.nowIso();
    return { id: this.ctx.ids.next(), ownerId: this.owner, createdAt: now, updatedAt: now, deletedAt: null, rev: 1 };
  }

  private async bump<T extends RecordMeta>(rec: T): Promise<T> {
    return { ...rec, updatedAt: await this.nowIso(), rev: rec.rev + 1 };
  }

  private async mustGet<T extends RecordMeta>(
    repo: { get(o: string, id: string): Promise<T | undefined> },
    id: string,
    kind: string,
  ): Promise<T> {
    const r = await repo.get(this.owner, id);
    if (!r || r.deletedAt) throw new DomainError('NOT_FOUND', { kind, id });
    return r;
  }

  // ---------- settings ----------

  async getSettings(): Promise<DomainSettings> {
    return (await this.repos.settings.get(this.owner)) ?? DomainSettings.parse({});
  }

  async updateSettings(patch: Partial<DomainSettings>): Promise<DomainSettings> {
    const cur = await this.getSettings();
    const next = parseOrThrow(DomainSettings, {
      ...cur,
      ...patch,
      updatedAt: toZonedIso(this.ctx.clock.now(), patch.timeZone ?? cur.timeZone),
      rev: cur.rev + 1,
    });
    await this.repos.settings.put(this.owner, next);
    return next;
  }

  // ---------- products ----------

  async addProduct(cmd: AddProductCmd): Promise<Product> {
    const fields = parseOrThrow(ProductFields, { ...cmd, rating: null });
    const rec = Product.parse({ ...(await this.meta()), ...fields });
    await this.repos.products.put(rec);
    return rec;
  }

  /** Edits the coffee's details; its rating changes only through `rateCoffee`. */
  async updateProduct(id: string, patch: ProductPatch): Promise<Product> {
    const cur = await this.mustGet(this.repos.products, id, 'product');
    const fields = parseOrThrow(ProductFields, { ...cur, ...patch, rating: cur.rating });
    const rec = await this.bump({ ...cur, ...fields });
    await this.repos.products.put(rec);
    return rec;
  }

  async getProduct(id: string): Promise<Product> {
    return this.mustGet(this.repos.products, id, 'product');
  }

  async listProducts(): Promise<ProductView[]> {
    const [products, bags] = await Promise.all([this.repos.products.list(this.owner), this.repos.bags.list(this.owner)]);
    return products.map((product) => ({ product, bags: bags.filter((b) => b.productId === product.id).length }));
  }

  // ---------- coffee ratings ----------

  /**
   * Sets (or with `null` removes) your rating of a coffee. A new coffee is created first, so
   * rating a catalog coffee you never saved is one call.
   */
  async rateCoffee(target: CoffeeTarget, rating: RateCoffeeInput | null): Promise<Product> {
    const input = rating === null ? null : parseOrThrow(CoffeeRatingInput, rating);
    let out!: Product;
    await this.repos.uow.run(async () => {
      const cur = 'productId' in target ? await this.mustGet(this.repos.products, target.productId, 'product') : await this.addProduct(target.product);
      const next = { ...cur, rating: input && { ...input, ratedAt: await this.nowIso() } };
      out = 'productId' in target ? await this.bump(next) : next;
      await this.repos.products.put(out);
    });
    return out;
  }

  /** One coffee of the library: by your product id or by catalog id. */
  async getCoffee(q: { productId: string } | { catalogId: string }): Promise<LibraryItem> {
    if ('productId' in q) {
      const product = await this.getProduct(q.productId);
      const catalog = product.catalogId ? ((await this.repos.catalog.get(product.catalogId)) ?? null) : null;
      return { catalog, product };
    }
    const catalog = await this.getCatalogProduct(q.catalogId);
    const mine = (await this.repos.products.list(this.owner)).filter((p) => p.catalogId === q.catalogId);
    // the rated one wins over a later duplicate (see buildLibrary)
    const product = mine.find((p) => p.rating) ?? mine.sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0] ?? null;
    return { catalog, product };
  }

  async listLibrary(q: LibraryQuery = {}): Promise<LibraryView> {
    const [catalog, products] = await Promise.all([this.repos.catalog.list(), this.repos.products.list(this.owner)]);
    return buildLibrary(catalog, products, q);
  }

  /** Home: what to buy and what to leave on the shelf, by brand. */
  async listMyCoffees(q: MyCoffeesQuery = {}): Promise<MyCoffeesView> {
    const [catalog, products] = await Promise.all([this.repos.catalog.list(), this.repos.products.list(this.owner)]);
    return buildMyCoffees(catalog, products, q);
  }

  /**
   * Once per install: coffees with cups from the old per-cup log get one coffee rating — the
   * star mean (or the combined score mapped to stars), their flavour tags, the last cup's time.
   */
  async adoptCupRatings(): Promise<number> {
    const s = await this.getSettings();
    if (s.cupRatingsAdoptedAt) return 0;
    let n = 0;
    await this.repos.uow.run(async () => {
      const [products, ratings] = await Promise.all([this.repos.products.list(this.owner), this.repos.ratings.list(this.owner)]);
      const nowMs = this.ctx.clock.now();
      const opts: AggregateOptions = {
        nowMs,
        halfLifeDays: s.halfLifeDays,
        outlierMethod: s.outlierMethod,
        confidence: s.confidence,
        includeOutliers: false,
        calibration: computeCalibration(ratings, { nowMs, halfLifeDays: s.halfLifeDays }),
      };
      for (const p of products) {
        const rs = ratings.filter((r) => r.productId === p.id);
        if (p.rating || !rs.length) continue;
        const sum = aggregate(rs, opts);
        const raw = sum.stars?.mean ?? (sum.currentScore === null ? null : 3 + 2 * sum.currentScore);
        if (raw === null) continue;
        const tags = [...new Set(rs.flatMap((r) => r.flavourTags ?? []))].filter((t) => FlavourTag.safeParse(t).success);
        const last = rs.reduce((a, r) => (Date.parse(r.ratedAt) > Date.parse(a) ? r.ratedAt : a), rs[0]!.ratedAt);
        const stars = clamp(Math.round(raw * 2) / 2, 0.5, 5);
        await this.repos.products.put(await this.bump({ ...p, rating: { stars, flavourTags: tags, note: '', ratedAt: last } }));
        n++;
      }
      await this.updateSettings({ cupRatingsAdoptedAt: toZonedIso(nowMs, s.timeZone) });
    });
    return n;
  }

  // ---------- bags ----------

  async addBag(cmd: AddBagCmd): Promise<Bag> {
    const fields = parseOrThrow(BagFields, cmd);
    await this.mustGet(this.repos.products, fields.productId, 'product');
    const rec = Bag.parse({ ...(await this.meta()), ...fields });
    await this.repos.bags.put(rec);
    return rec;
  }

  async updateBag(id: string, patch: BagPatch): Promise<Bag> {
    const cur = await this.mustGet(this.repos.bags, id, 'bag');
    const fields = parseOrThrow(BagFields, { ...cur, ...patch, productId: cur.productId });
    const rec = await this.bump({ ...cur, ...fields });
    await this.repos.bags.put(rec);
    return rec;
  }

  async getBag(id: string): Promise<BagView> {
    const bag = await this.mustGet(this.repos.bags, id, 'bag');
    const [views] = await this.bagViews([bag]);
    return views!;
  }

  /** Open bags first, then unopened, then finished; newest first within each. */
  async listBags(q: BagQuery = {}): Promise<BagView[]> {
    let bags = await this.repos.bags.list(this.owner);
    if (q.productId) bags = bags.filter((b) => b.productId === q.productId);
    if (q.status) bags = bags.filter((b) => q.status!.includes(bagStatus(b)));
    const views = await this.bagViews(bags);
    const rank: Record<BagStatus, number> = { open: 0, unopened: 1, finished: 2 };
    return views.sort((a, b) => rank[a.status] - rank[b.status] || b.bag.createdAt.localeCompare(a.bag.createdAt));
  }

  private async bagViews(bags: Bag[]): Promise<BagView[]> {
    const settings = await this.getSettings();
    const today = isoLocalDate(toZonedIso(this.ctx.clock.now(), settings.timeZone));
    const products = new Map<string, Product | null>();
    const out: BagView[] = [];
    for (const bag of bags) {
      if (!products.has(bag.productId)) products.set(bag.productId, (await this.repos.products.get(this.owner, bag.productId)) ?? null);
      out.push({
        bag,
        product: products.get(bag.productId) ?? null,
        status: bagStatus(bag),
        freshness: bagFreshness(bag, today),
        warnings: bagStatus(bag) === 'finished' ? [] : bagWarnings(bag, today),
      });
    }
    return out;
  }

  // ---------- data ----------

  exportAll(): Promise<ExportBundle> {
    return exportAll(this.repos, this.ctx);
  }

  importAll(bundle: unknown, mode: ImportMode): Promise<ImportReport> {
    return importAll(this.repos, this.ctx, bundle, mode);
  }

  exportRatingsCsv(): Promise<string> {
    return exportRatingsCsv(this.repos, this.ctx);
  }

  // ---------- catalog (F4) ----------

  getCatalogInfo(): Promise<CatalogInfo> {
    return getCatalogInfo(this.repos);
  }

  /** Fetches the region's CSV (settings.catalogRegion unless given) through `CatalogSource` and imports it. */
  async loadRegionCatalog(region?: CatalogRegion): Promise<CatalogImportReport> {
    const r = region ?? (await this.getSettings()).catalogRegion;
    if (!r) throw new DomainError('CATALOG_NO_REGION');
    if (!this.catalogSource) throw new DomainError('CATALOG_UNAVAILABLE');
    let text: string;
    try {
      text = await this.catalogSource.fetchRegion(r);
    } catch (e) {
      throw new DomainError('CATALOG_UNAVAILABLE', { region: r, message: e instanceof Error ? e.message : String(e) });
    }
    return importCatalogCsv(this.repos, this.ctx, text, r);
  }

  /** A custom or updated catalog file picked by the user. */
  importCatalogCsv(text: string, fileName?: string): Promise<CatalogImportReport> {
    return importCatalogCsv(this.repos, this.ctx, text, 'file', fileName ?? null);
  }

  /** `originNames`: localised country names by ISO code, so "Äthiopien" finds ET (core has no i18n). */
  async searchCatalog(q: CatalogSearch & { originNames?: Record<string, string> } = {}): Promise<CatalogProduct[]> {
    const names = q.originNames ?? {};
    return searchCatalog(await this.repos.catalog.list(), q, (p) => p.originCountries.map((c) => names[c] ?? '').join(' '));
  }

  async getCatalogProduct(id: string): Promise<CatalogProduct> {
    const p = await this.repos.catalog.get(id);
    if (!p) throw new DomainError('NOT_FOUND', { kind: 'catalogProduct', id });
    return p;
  }

  // ---------- recommendations (README §7, D1–D7) ----------

  async getRecommendations(q: RecoQuery = {}): Promise<RecommendationsView> {
    const [products, bags, catalog, settings] = await Promise.all([
      this.repos.products.list(this.owner),
      this.repos.bags.list(this.owner),
      this.repos.catalog.list(),
      this.getSettings(),
    ]);
    return buildRecommendations(
      { products, bags, catalog, wishlist: settings.wishlist, dismissed: settings.dismissed, ownedMethods: settings.ownedMethods, nowMs: this.ctx.clock.now() },
      q,
    );
  }

  async setWishlist(catalogId: string, on: boolean): Promise<DomainSettings> {
    const s = await this.getSettings();
    const rest = s.wishlist.filter((id) => id !== catalogId);
    return this.updateSettings({ wishlist: on ? [...rest, catalogId] : rest });
  }

  /** Hides a coffee from recommendations (and the wishlist). */
  async dismissRecommendation(catalogId: string): Promise<DomainSettings> {
    const s = await this.getSettings();
    return this.updateSettings({
      dismissed: [...s.dismissed.filter((id) => id !== catalogId), catalogId],
      wishlist: s.wishlist.filter((id) => id !== catalogId),
    });
  }

  async restoreDismissed(): Promise<DomainSettings> {
    return this.updateSettings({ dismissed: [] });
  }

  /** Wishlist entries that are (still) in the catalog, in the order they were added. */
  async listWishlist(): Promise<CatalogProduct[]> {
    const [s, catalog] = await Promise.all([this.getSettings(), this.repos.catalog.list()]);
    const byId = new Map(catalog.map((c) => [c.id, c]));
    return s.wishlist.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
  }

  async listCatalogRoasters(): Promise<string[]> {
    return [...new Set((await this.repos.catalog.list()).map((c) => c.roaster))].sort((a, b) => a.localeCompare(b));
  }

  // ---------- stats ----------

  /** Stats screen: your coffee ratings by roaster, origin, process and roast, plus the flavours you like. */
  async getInsights(): Promise<InsightsView> {
    const [products, catalog] = await Promise.all([this.repos.products.list(this.owner), this.repos.catalog.list()]);
    return buildInsights({ products, catalog });
  }
}
