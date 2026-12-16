<script lang="ts">
  import { tick } from 'svelte';
  import type { LibraryFilter, LibraryItem } from '@cuplog/api';
  import Icon from '../components/Icon.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  import ReviewsBadge from '../components/ReviewsBadge.svelte';
  import StarsBadge from '../components/StarsBadge.svelte';
  import { fmtNumber } from '../i18n/format';
  import { t } from '../i18n/i18n.svelte';
  import { api } from '../lib/api';
  import { originNames, originText, topReview } from '../lib/catalog';
  import { library, PAGE } from '../lib/library.svelte';
  import { query } from '../lib/query.svelte';

  /** Every coffee of the library, searchable; tap one to rate it. */
  const FILTERS: { key: LibraryFilter; label: string }[] = $derived([
    { key: 'all', label: t('library.all') },
    { key: 'rated', label: t('library.rated') },
    { key: 'unrated', label: t('library.unrated') },
    { key: 'favourites', label: t('library.favourites') },
  ]);

  let timer: ReturnType<typeof setTimeout> | undefined;
  const search = (): void => {
    clearTimeout(timer);
    library.text = library.input.trim();
    library.limit = PAGE;
  };
  function onInput(e: Event & { currentTarget: HTMLInputElement }): void {
    library.input = e.currentTarget.value;
    clearTimeout(timer);
    timer = setTimeout(search, 150);
  }

  const info = query(() => api().getCatalogInfo(), ['catalog']);
  const roasters = query(() => api().listCatalogRoasters(), ['catalog']);
  const results = query(
    () =>
      api().listLibrary({
        text: library.text,
        filter: library.filter,
        ...(library.roaster ? { roaster: library.roaster } : {}),
        originNames: originNames(),
        limit: library.limit,
      }),
    ['catalog', 'products'],
  );

  const href = (i: LibraryItem): string =>
    `${i.catalog ? `#/library/${encodeURIComponent(i.catalog.id)}` : `#/products/${i.product!.id}`}?from=library`;
  const sub = (i: LibraryItem): string =>
    [
      i.catalog?.roaster ?? i.product!.roaster,
      i.catalog ? originText(i.catalog) : [i.product!.origin.country, i.product!.origin.region].filter(Boolean).join(' · '),
    ]
      .filter(Boolean)
      .join(' · ');

  // back from a coffee: return to where you were in the list
  let restored = false;
  $effect(() => {
    if (results.data && !restored) {
      restored = true;
      const y = library.scrollY;
      if (y > 0) void tick().then(() => window.scrollTo(0, y));
    }
  });
  $effect(() => () => {
    library.scrollY = window.scrollY;
    // leaving before the debounce ran: keep what was typed
    if (library.text !== library.input.trim()) search();
  });

  const addHref = $derived(`#/products/new${library.text ? `?name=${encodeURIComponent(library.text)}` : ''}`);
</script>

<PageHeader title={t('nav.library')}>
  {#snippet actions()}
    <a class="btn btn-ghost icon-btn" href="#/products/new" aria-label={t('products.add')} data-testid="add-coffee"><Icon name="plus" /></a>
  {/snippet}
</PageHeader>

<div class="search">
  <label class="visually-hidden" for="lib-q">{t('library.search')}</label>
  <span class="icon" aria-hidden="true"><Icon name="search" size={20} /></span>
  <input
    id="lib-q"
    type="search"
    value={library.input}
    oninput={onInput}
    placeholder={t('library.searchHint')}
    autocomplete="off"
    autocorrect="off"
    autocapitalize="off"
    spellcheck="false"
    enterkeyhint="search"
    data-testid="library-search"
    onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
  />
</div>

<div class="segmented filters" role="radiogroup" aria-label={t('library.filter')}>
  {#each FILTERS as f (f.key)}
    <button
      type="button"
      role="radio"
      aria-checked={library.filter === f.key}
      onclick={() => {
        library.filter = f.key;
        library.limit = PAGE;
      }}>{f.label}</button
    >
  {/each}
</div>

{#if (roasters.data?.length ?? 0) > 1}
  <label class="field roaster">
    <span class="small">{t('library.roaster')}</span>
    <select bind:value={library.roaster} onchange={() => (library.limit = PAGE)}>
      <option value="">{t('library.allRoasters')}</option>
      {#each roasters.data ?? [] as r (r)}<option value={r}>{r}</option>{/each}
    </select>
  </label>
{/if}

{#if info.data && info.data.count === 0 && library.filter === 'all' && !library.text}
  <section class="card stack" data-testid="library-no-catalog">
    <p>{t('library.noCatalog')}</p>
    <a class="btn" href="#/settings">{t('discover.toSettings')}</a>
  </section>
{/if}

{#if results.data}
  {@const r = results.data}
  <p class="small muted count" role="status">{t('library.count', { count: r.total })}</p>
  {#if r.total === 0}
    <section class="card stack" data-testid="library-empty">
      <p>{library.filter === 'rated' && !library.text ? t('library.noneRated') : t('library.noMatch')}</p>
    </section>
  {:else}
    <ul class="list" aria-label={t('nav.library')}>
      {#each r.items as i (i.catalog?.id ?? i.product!.id)}
        {@const name = i.catalog?.name ?? i.product!.name}
        {@const review = topReview(i.catalog)}
        <li>
          <a class="card item" href={href(i)} data-testid="library-item">
            <span class="main">
              <strong class="name">
                {#if i.product?.favourite}<span class="fav" role="img" aria-label={t('product.favourite')}>♥</span>{/if}
                {name}
              </strong>
              <span class="small muted">{sub(i)}</span>
              {#if review}<ReviewsBadge {review} />{/if}
              {#if i.catalog && !i.catalog.available}<span class="badge">{t('catalog.soldOut')}</span>{/if}
              {#if !i.catalog}<span class="badge">{t('library.own')}</span>{/if}
            </span>
            <span class="side">
              {#if i.product?.rating}
                <StarsBadge stars={i.product.rating.stars} />
              {:else}
                <span class="small rate">{t('library.rate')}</span>
              {/if}
            </span>
          </a>
        </li>
      {/each}
    </ul>
    {#if r.total > r.items.length}
      <button type="button" class="btn-block more" onclick={() => (library.limit += PAGE)}>
        {t('library.showMore', { shown: fmtNumber(r.items.length), total: fmtNumber(r.total) })}
      </button>
    {/if}
  {/if}
  <a class="card add" href={addHref} data-testid="add-missing">
    <Icon name="plus" />
    <span>
      <strong>{library.text ? t('library.addNamed', { name: library.text }) : t('library.addMissing')}</strong>
      <span class="small muted">{t('library.addMissingHint')}</span>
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
    width: 100%;
    padding-left: 2.5rem;
    border-radius: 999px;
  }
  .filters {
    margin-bottom: 0.6rem;
  }
  .roaster {
    margin-bottom: 0.25rem;
  }
  .count {
    margin: 0.25rem 0 0.5rem;
  }
  .item {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    color: var(--text);
    text-decoration: none;
    -webkit-touch-callout: none;
  }
  .item:active {
    background: color-mix(in srgb, var(--surface), var(--text) 7%);
  }
  .main {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: 0.15rem;
    justify-items: start;
  }
  .fav {
    color: var(--accent);
    margin-right: 0.15rem;
  }
  .side {
    flex: none;
  }
  .rate {
    color: var(--muted);
    border: 1px dashed var(--border);
    border-radius: 999px;
    padding: 0.2rem 0.6rem;
  }
  .more {
    margin-top: var(--gap);
  }
  .add {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin-top: var(--gap);
    color: var(--text);
    text-decoration: none;
    border-style: dashed;
  }
  .add > span {
    display: grid;
    gap: 0.1rem;
  }
</style>
