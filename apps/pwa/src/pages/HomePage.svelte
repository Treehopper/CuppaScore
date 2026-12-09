<script lang="ts">
  import { sameGtin, type BrandGroup, type LibraryItem } from '@cuplog/api';
  import BarcodeScanner from '../components/BarcodeScanner.svelte';
  import Icon from '../components/Icon.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  import StarsBadge from '../components/StarsBadge.svelte';
  import { t } from '../i18n/i18n.svelte';
  import { api } from '../lib/api';
  import { originNames } from '../lib/catalog';
  import { showError } from '../lib/errors';
  import { productTitle } from '../lib/labels';
  import { query } from '../lib/query.svelte';
  import { router } from '../lib/router.svelte';
  import { toasts } from '../lib/toast.svelte';

  /** Home, made for the supermarket shelf: what to buy again and what to leave there, by brand. */
  let input = $state('');
  let text = $state('');
  let timer: ReturnType<typeof setTimeout> | undefined;
  function onInput(e: Event & { currentTarget: HTMLInputElement }): void {
    input = e.currentTarget.value;
    clearTimeout(timer);
    timer = setTimeout(() => (text = input.trim()), 150);
  }

  const mine = query(() => api().listMyCoffees({ text, originNames: originNames() }), ['catalog', 'products']);

  const href = (i: LibraryItem): string => (i.catalog ? `#/library/${encodeURIComponent(i.catalog.id)}` : `#/products/${i.product!.id}`);

  /** A pack on the shelf: open your rating of it, or add it once with its barcode. */
  async function onScan(code: string): Promise<void> {
    try {
      const found = (await api().listProducts()).find((v) => v.product.barcode && sameGtin(v.product.barcode, code));
      if (found) {
        toasts.show(t('barcode.found', { title: productTitle(found.product) }));
        router.go(`/products/${found.product.id}`);
      } else {
        toasts.show(t('barcode.unknown'));
        router.go(`/products/new?barcode=${code}`);
      }
    } catch (e) {
      showError(e);
    }
  }
</script>

{#snippet groups(list: BrandGroup[], verdict: string)}
  {#each list as g (g.brand)}
    <section class="brand" aria-label={g.brand}>
      <h3>{g.brand}</h3>
      <ul class="list">
        {#each g.items as i (i.catalog?.id ?? i.product!.id)}
          <li>
            <a class="card item {verdict}" href={href(i)} data-testid="my-coffee">
              <span class="name">{i.catalog?.name ?? i.product!.name}</span>
              {#if i.product?.rating}
                <StarsBadge stars={i.product.rating.stars} />
              {:else}
                <span class="fav" role="img" aria-label={t('product.favourite')}>♥</span>
              {/if}
            </a>
          </li>
        {/each}
      </ul>
    </section>
  {/each}
{/snippet}

<PageHeader title={t('home.title')}>
  {#snippet actions()}
    <a class="btn btn-ghost icon-btn" href="#/products/new" aria-label={t('products.add')} data-testid="add-coffee"><Icon name="plus" /></a>
  {/snippet}
</PageHeader>

<div class="search">
  <label class="visually-hidden" for="home-q">{t('home.search')}</label>
  <span class="icon" aria-hidden="true"><Icon name="search" size={20} /></span>
  <input
    id="home-q"
    type="search"
    value={input}
    oninput={onInput}
    placeholder={t('home.search')}
    autocomplete="off"
    autocorrect="off"
    autocapitalize="off"
    spellcheck="false"
    enterkeyhint="search"
    data-testid="home-search"
    onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
  />
  <BarcodeScanner compact onresult={onScan} />
</div>

{#if mine.data}
  {@const v = mine.data}
  {#if v.total === 0}
    <section class="card stack" data-testid="home-empty">
      <p>{text ? t('home.noMatch') : t('home.empty')}</p>
      <a class="btn btn-primary" href="#/library">{t('home.toLibrary')}</a>
    </section>
  {:else}
    {#if v.buy.length}
      <h2 class="verdict buy" data-testid="buy">{t('home.buy')}</h2>
      {@render groups(v.buy, 'buy')}
    {/if}
    {#if v.avoid.length}
      <h2 class="verdict avoid" data-testid="avoid">{t('home.avoid')}</h2>
      {@render groups(v.avoid, 'avoid')}
    {/if}
    {#if v.okay.length}
      <details class="okay" open={!!text}>
        <summary><h2 class="verdict">{t('home.okay', { count: v.okay.reduce((n, g) => n + g.items.length, 0) })}</h2></summary>
        {@render groups(v.okay, 'okay')}
      </details>
    {/if}
  {/if}
  <a class="card add" href="#/library">
    <Icon name="search" />
    <span>
      <strong>{t('home.rateMore')}</strong>
      <span class="small muted">{t('home.rateMoreHint')}</span>
    </span>
  </a>
{/if}

<style>
  /* stays under the status bar while the list scrolls (the page draws under it, see app.css) */
  .search {
    position: sticky;
    top: env(safe-area-inset-top);
    z-index: 5;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0 -1rem 0.6rem;
    padding: 0.4rem 1rem;
    background: var(--bg);
  }
  .search .icon {
    position: absolute;
    left: 1.7rem;
    display: inline-flex;
    color: var(--muted);
    pointer-events: none;
  }
  .search input {
    flex: 1;
    min-width: 0;
    padding-left: 2.5rem;
    border-radius: 999px;
  }
  .verdict {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    margin: 1.25rem 0 0.25rem;
  }
  .verdict.buy::before,
  .verdict.avoid::before {
    content: '';
    flex: none;
    width: 0.7rem;
    height: 0.7rem;
    border-radius: 50%;
    background: var(--good);
  }
  .verdict.avoid::before {
    background: var(--bad);
  }
  .brand h3 {
    margin: 0.75rem 0 0.35rem;
    font-size: 0.95rem;
    color: var(--muted);
  }
  .list {
    gap: 0.4rem;
  }
  .item {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding-block: 0.65rem;
    color: var(--text);
    text-decoration: none;
    -webkit-touch-callout: none;
  }
  .item.buy {
    border-left: 4px solid var(--good);
  }
  .item.avoid {
    border-left: 4px solid var(--bad);
  }
  .item:active {
    background: color-mix(in srgb, var(--surface), var(--text) 7%);
  }
  .name {
    flex: 1;
    min-width: 0;
    font-weight: 600;
  }
  .fav {
    color: var(--accent);
  }
  .okay {
    margin-top: 1.25rem;
  }
  .okay summary {
    cursor: pointer;
  }
  .okay summary .verdict {
    display: inline-flex;
    margin: 0;
  }
  .add {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin-top: 1.5rem;
    color: var(--text);
    text-decoration: none;
    border-style: dashed;
  }
  .add > span {
    display: grid;
    gap: 0.1rem;
  }
</style>
