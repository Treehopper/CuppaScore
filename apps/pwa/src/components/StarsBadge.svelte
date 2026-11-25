<script lang="ts">
  import { fmtNumber } from '../i18n/format';
  import { t } from '../i18n/i18n.svelte';

  /** Read-only "★ 4.5" for lists. */
  let { stars }: { stars: number } = $props();
</script>

<span class="stars-badge" role="img" aria-label={t('rate.starsValue', { value: fmtNumber(stars) })}>
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z" /></svg>
  {fmtNumber(stars)}
</span>

<style>
  .stars-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  svg {
    fill: var(--star);
  }
</style>
