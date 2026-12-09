import type { ProductDto } from '@cuplog/api';
import { t } from '../i18n/i18n.svelte';

/** "Vits der Kaffee – Ethiopia Guji Natural" */
export function productTitle(p: Pick<ProductDto, 'roaster' | 'name'> | null | undefined): string {
  return p ? `${p.roaster} – ${p.name}` : t('product.unknown');
}

/** Comma-separated text ⇄ string list (varietals, label notes). */
export const splitList = (s: string): string[] =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
