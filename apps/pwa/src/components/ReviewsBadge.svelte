<script lang="ts">
  import type { CatalogReviewDto } from '@cuplog/api';
  import { fmtNumber } from '../i18n/format';
  import { t } from '../i18n/i18n.svelte';

  /** Online rating of a catalog coffee, "☆ 4.7 · 3 reviews"; outlined so it isn't mistaken for your own stars. */
  let { review, source = false }: { review: CatalogReviewDto; source?: boolean } = $props();

  const value = $derived(review.best === 5 ? fmtNumber(review.rating) : `${fmtNumber(review.rating)}/${fmtNumber(review.best)}`);
</script>

<span
  class="reviews-badge small"
  role="img"
  aria-label={t('library.reviewValue', { rating: fmtNumber(review.rating), best: fmtNumber(review.best), count: review.count, source: review.source })}
  data-testid="reviews-badge"
>
  <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z" /></svg>
  <strong>{value}</strong>
  <span class="muted">· {t('library.reviewCount', { count: review.count })}{#if source}{` · ${review.source}`}{/if}</span>
</span>

<style>
  .reviews-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    font-variant-numeric: tabular-nums;
  }
  svg {
    flex: none;
    fill: none;
    stroke: var(--star);
    stroke-width: 2;
    stroke-linejoin: round;
  }
</style>
