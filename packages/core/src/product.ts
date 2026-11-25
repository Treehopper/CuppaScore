import { z } from 'zod';
import { FlavourTag, Process, RoastFor } from './enums';
import { Stars } from './rating';
import { Id, IsoDateTime, RecordMeta } from './record';

/** Your one rating of a coffee: stars, optional flavour tags and a note. */
export const CoffeeRating = z.object({
  stars: Stars,
  flavourTags: z.array(FlavourTag).max(20).default([]),
  note: z.string().max(2000).default(''),
  ratedAt: IsoDateTime,
});
export type CoffeeRating = z.infer<typeof CoffeeRating>;
/** What the user sends; the backend stamps `ratedAt`. */
export const CoffeeRatingInput = CoffeeRating.omit({ ratedAt: true });
export type CoffeeRatingInput = z.input<typeof CoffeeRatingInput>;

export const Origin = z.object({
  country: z.string().max(80).nullable().default(null),
  region: z.string().max(80).nullable().default(null),
  farm: z.string().max(120).nullable().default(null),
  altitudeM: z.number().int().min(0).max(5000).nullable().default(null),
});
export type Origin = z.infer<typeof Origin>;

/** User-editable product fields (README §4.1). */
export const ProductFields = z.object({
  catalogId: z.string().max(200).nullable().default(null),
  roaster: z.string().trim().min(1).max(120),
  name: z.string().trim().min(1).max(160),
  origin: Origin.default({ country: null, region: null, farm: null, altitudeM: null }),
  process: Process.nullable().default(null),
  varietals: z.array(z.string().max(60)).max(20).default([]),
  /** 1 = light, 2 = medium, 3 = dark (ROAST_LEVELS) */
  roastLevel: z.number().int().min(1).max(3).nullable().default(null),
  roastFor: z.array(RoastFor).max(3).default([]),
  isBlend: z.boolean().default(false),
  labelNotes: z.array(z.string().max(60)).max(30).default([]),
  decaf: z.boolean().default(false),
  /** one of your favourite coffees: counts as liked for recommendations until you rate it */
  favourite: z.boolean().default(false),
  rating: CoffeeRating.nullable().default(null),
  barcode: z.string().max(32).nullable().default(null),
  /** MediaStore reference (README §8.3). */
  photoMediaId: Id.nullable().default(null),
});
export type ProductFields = z.infer<typeof ProductFields>;
export type ProductInput = z.input<typeof ProductFields>;

export const Product = RecordMeta.extend(ProductFields.shape);
export type Product = z.infer<typeof Product>;

/** Maps the old 1–5 roast scale to 1–3 (1–2 → 1, 3 → 2, 4–5 → 3); used by storage and bundle migrations. */
export function roastLevelFrom5(level: number | null | undefined): number | null {
  if (typeof level !== 'number' || !Number.isFinite(level)) return null;
  return level <= 2 ? 1 : level === 3 ? 2 : 3;
}
