<script lang="ts">
  import type { BagView } from '@cuplog/api';
  import { t } from '../i18n/i18n.svelte';
  import { bagTitle } from '../lib/labels';
  import BagBadges from './BagBadges.svelte';
  import StarsBadge from './StarsBadge.svelte';

  let { view }: { view: BagView } = $props();
</script>

<a class="card bag" href={`#/bags/${view.bag.id}`} data-testid="bag-card">
  <div class="head">
    <strong>{bagTitle(view)}</strong>
    <BagBadges {view} />
  </div>
  <div class="meta small muted">
    {#if view.product?.rating}<StarsBadge stars={view.product.rating.stars} />{/if}
    {#if view.freshness.daysSinceRoast !== null && view.status !== 'finished'}
      <span>{t('bags.daysSinceRoast', { days: view.freshness.daysSinceRoast })}</span>
    {/if}
  </div>
</a>

<style>
  .bag {
    display: grid;
    gap: 0.4rem;
    text-decoration: none;
    color: var(--text);
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    align-items: baseline;
    justify-content: space-between;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.75rem;
  }
</style>
