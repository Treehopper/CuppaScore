// UI-side domain helpers. Vocabularies come from @cuplog/api (re-exported from core, zod-free).
import type { DomainSettingsDto } from '@cuplog/api';
import type { FLAVOUR_TAGS } from '@cuplog/api';

export { BAG_FORMS, BREW_METHODS, FLAVOUR_TAGS, PROCESSES, ROAST_FOR, ROAST_LEVELS } from '@cuplog/api';

export type BrewMethod = DomainSettingsDto['ownedMethods'][number];
export type FlavourTag = (typeof FLAVOUR_TAGS)[number];
