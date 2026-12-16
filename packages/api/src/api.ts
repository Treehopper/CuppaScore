import type {
  Bag,
  CatalogProduct,
  CatalogReview,
  CatalogRegion,
  CatalogRowIssue,
  CatalogSearch,
  CoffeeRating,
  DomainSettings,
  ExportBundle,
  Product,
} from '@cuplog/core';
import type {
  AddBagCmd,
  AddProductCmd,
  BagPatch,
  BagQuery,
  BagView,
  BrandGroup,
  CatalogImportReport,
  CatalogInfo,
  CoffeeTarget,
  GroupStars,
  ImportMode,
  ImportReport,
  InsightsView,
  LibraryFilter,
  LibraryItem,
  LibraryQuery,
  LibraryView,
  MyCoffeesQuery,
  MyCoffeesView,
  ProductPatch,
  ProductView,
  RateCoffeeInput,
  RecommendationsView,
  RecommendationView,
  RecoQuery,
  Verdict,
} from '@cuplog/services';

// DTOs are the plain-JSON domain records and views (validated by zod schemas in core/services).
export type ProductDto = Product;
export type { ExportBundle };
export type BagDto = Bag;
export type CoffeeRatingDto = CoffeeRating;
export type DomainSettingsDto = DomainSettings;
export type CatalogProductDto = CatalogProduct;
export type CatalogReviewDto = CatalogReview;
export type { CatalogImportReport, CatalogInfo, CatalogRegion, CatalogRowIssue, CatalogSearch };
export type { RecommendationsView, RecommendationView, RecoQuery };
export type { Explanation } from '@cuplog/core';
export type {
  AddBagCmd,
  AddProductCmd,
  BagPatch,
  BagQuery,
  BagView,
  BrandGroup,
  CoffeeTarget,
  GroupStars,
  ImportMode,
  ImportReport,
  InsightsView,
  LibraryFilter,
  LibraryItem,
  LibraryQuery,
  LibraryView,
  MyCoffeesQuery,
  MyCoffeesView,
  ProductPatch,
  ProductView,
  RateCoffeeInput,
  Verdict,
};

export type Topic = 'bags' | 'products' | 'settings' | 'catalog';
export type Unsubscribe = () => void;

/**
 * The only thing the UI talks to (README §8.1/8.2). Every method is async and DTO-only, so the
 * same calls can cross a worker boundary today and HTTP later.
 */
export interface CupLogApi {
  // commands
  addProduct(cmd: AddProductCmd): Promise<ProductDto>;
  updateProduct(id: string, patch: ProductPatch): Promise<ProductDto>;
  /** Your one rating of a coffee (`null` removes it); `{ product }` creates the coffee first. */
  rateCoffee(target: CoffeeTarget, rating: RateCoffeeInput | null): Promise<ProductDto>;
  /** Once per install: ratings of the old per-cup log become coffee ratings. Returns how many. */
  adoptCupRatings(): Promise<number>;
  addBag(cmd: AddBagCmd): Promise<BagDto>;
  updateBag(id: string, patch: BagPatch): Promise<BagDto>;
  updateSettings(patch: Partial<DomainSettingsDto>): Promise<DomainSettingsDto>;

  // queries
  getSettings(): Promise<DomainSettingsDto>;
  getProduct(id: string): Promise<ProductDto>;
  listProducts(): Promise<ProductView[]>;
  /** The coffee library: catalog coffees and your own, with your ratings. */
  listLibrary(q?: LibraryQuery): Promise<LibraryView>;
  getCoffee(q: { productId: string } | { catalogId: string }): Promise<LibraryItem>;
  /** Home: your coffees to buy / okay / avoid, grouped by brand. */
  listMyCoffees(q?: MyCoffeesQuery): Promise<MyCoffeesView>;
  getBag(id: string): Promise<BagView>;
  listBags(q?: BagQuery): Promise<BagView[]>;
  /** Stats screen: your ratings by roaster, origin, process, roast; liked flavours. */
  getInsights(): Promise<InsightsView>;

  // catalog (F4)
  /** Fetches the region CSV (default: settings.catalogRegion) in the backend and imports it. */
  loadRegionCatalog(region?: CatalogRegion): Promise<CatalogImportReport>;
  /** A catalog CSV the user picked; `text` is untrusted and validated in the backend. */
  importCatalogCsv(text: string, fileName?: string): Promise<CatalogImportReport>;
  getCatalogInfo(): Promise<CatalogInfo>;
  /** `originNames`: localised country names by ISO code for matching ("Äthiopien" → ET). */
  searchCatalog(q?: CatalogSearch & { originNames?: Record<string, string> }): Promise<CatalogProductDto[]>;
  getCatalogProduct(id: string): Promise<CatalogProductDto>;

  // recommendations (README §7, D1–D7)
  getRecommendations(q?: RecoQuery): Promise<RecommendationsView>;
  setWishlist(catalogId: string, on: boolean): Promise<DomainSettingsDto>;
  dismissRecommendation(catalogId: string): Promise<DomainSettingsDto>;
  restoreDismissed(): Promise<DomainSettingsDto>;
  listWishlist(): Promise<CatalogProductDto[]>;
  listCatalogRoasters(): Promise<string[]>;

  // data
  exportAll(): Promise<ExportBundle>;
  /** `bundle` is untrusted JSON; it is validated and migrated in the backend. */
  importAll(bundle: unknown, mode: ImportMode): Promise<ImportReport>;
  /** Your coffee ratings as CSV. */
  exportRatingsCsv(): Promise<string>;

  // events
  subscribe(topic: Topic, cb: () => void): Unsubscribe;
}

export type ApiMethod = Exclude<keyof CupLogApi, 'subscribe'>;

/** Which topics a successful command changes. Queries are absent. */
export const COMMAND_TOPICS: Partial<Record<ApiMethod, Topic[]>> = {
  addProduct: ['products'],
  updateProduct: ['products'],
  rateCoffee: ['products'],
  adoptCupRatings: ['products', 'settings'],
  addBag: ['bags'],
  updateBag: ['bags'],
  updateSettings: ['settings'],
  importAll: ['bags', 'products', 'settings'],
  loadRegionCatalog: ['catalog'],
  setWishlist: ['settings'],
  dismissRecommendation: ['settings'],
  restoreDismissed: ['settings'],
  importCatalogCsv: ['catalog'],
};

export const API_METHODS: readonly ApiMethod[] = [
  'addProduct',
  'updateProduct',
  'rateCoffee',
  'adoptCupRatings',
  'addBag',
  'updateBag',
  'updateSettings',
  'getSettings',
  'getProduct',
  'listProducts',
  'listLibrary',
  'getCoffee',
  'listMyCoffees',
  'getBag',
  'listBags',
  'getInsights',
  'exportAll',
  'importAll',
  'exportRatingsCsv',
  'loadRegionCatalog',
  'importCatalogCsv',
  'getCatalogInfo',
  'searchCatalog',
  'getCatalogProduct',
  'getRecommendations',
  'setWishlist',
  'dismissRecommendation',
  'restoreDismissed',
  'listWishlist',
  'listCatalogRoasters',
];
