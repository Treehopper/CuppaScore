import { z } from 'zod';
import { BREW_METHODS, BrewMethod, OutlierMethod } from './enums';
import { IsoDateTime } from './record';
import { DEFAULT_TIME_ZONE } from './time';
import { CATALOG_REGIONS } from './vocab';

export const ConfidenceWeights = z.object({
  swipe: z.number().min(0).max(5),
  stars: z.number().min(0).max(5),
  advanced: z.number().min(0).max(5),
});
export type ConfidenceWeights = z.infer<typeof ConfidenceWeights>;

export const DEFAULT_CONFIDENCE: ConfidenceWeights = { swipe: 0.5, stars: 1.0, advanced: 1.2 };

/** Domain settings (README §4.6). */
export const DomainSettings = z.object({
  halfLifeDays: z.number().min(1).max(3650).default(60),
  outlierMethod: OutlierMethod.default('mad'),
  ownedMethods: z.array(BrewMethod).default([...BREW_METHODS]),
  confidence: ConfidenceWeights.default(DEFAULT_CONFIDENCE),
  timeZone: z.string().min(1).max(64).default(DEFAULT_TIME_ZONE),
  wishlist: z.array(z.string().max(200)).default([]),
  dismissed: z.array(z.string().max(200)).default([]),
  onboardingCompletedAt: IsoDateTime.nullable().default(null),
  /** cup ratings of the old per-cup log were turned into coffee ratings (once) */
  cupRatingsAdoptedAt: IsoDateTime.nullable().default(null),
  /** region catalog to load (F4); null = none. Defaults to Munich, also for existing installs. */
  catalogRegion: z.enum(CATALOG_REGIONS).nullable().default('munich'),
  updatedAt: IsoDateTime.nullable().default(null),
  rev: z.number().int().nonnegative().default(0),
});
export type DomainSettings = z.infer<typeof DomainSettings>;

export const defaultSettings = (): DomainSettings => DomainSettings.parse({});
