<script lang="ts">
  import type { LibraryItem, ProductDto, RateCoffeeInput } from '@cuplog/api';
  import CoffeeRatingForm from '../components/CoffeeRatingForm.svelte';
  import Icon from '../components/Icon.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  import ReviewsBadge from '../components/ReviewsBadge.svelte';
  import { t } from '../i18n/i18n.svelte';
  import { api } from '../lib/api';
  import { originText, productFromCatalog } from '../lib/catalog';
  import { showError } from '../lib/errors';
  import { query } from '../lib/query.svelte';
  import { router } from '../lib/router.svelte';
  import { eur, mapUrl } from '../lib/reco';
  import { storagePersistence } from '../lib/storage.svelte';
  import { toasts } from '../lib/toast.svelte';

  /** One coffee: a catalog coffee (`catalogId`) or one of yours (`productId`); rate it here. */
  let { catalogId, productId }: { catalogId?: string; productId?: string } = $props();

  const coffee = query<LibraryItem>(() => api().getCoffee(catalogId ? { catalogId } : { productId: productId! }), ['products', 'catalog']);
  const settings = query(() => api().getSettings(), ['settings']);
  // also for one of your coffees opened by product id
  const wishId = $derived(coffee.data?.catalog?.id);
  const wishlisted = $derived(!!wishId && !!settings.data?.wishlist.includes(wishId));

  let busy = $state(false);

  /** Your product for this coffee, created from the catalog row on first use. */
  async function ensureProduct(i: LibraryItem): Promise<ProductDto> {
    return i.product ?? api().addProduct(productFromCatalog(i.catalog!));
  }

  async function rate(i: LibraryItem, r: RateCoffeeInput): Promise<void> {
    busy = true;
    try {
      const target = i.product ? { productId: i.product.id } : { product: productFromCatalog(i.catalog!) };
      await api().rateCoffee(target, r);
      // the first rating is worth keeping: ask the browser not to evict the data
      void storagePersistence.ensure();
      toasts.show(t(i.product?.rating ? 'rate.updated' : 'rate.saved'));
      // rated something you wanted to try: it's off the wishlist
      if (wishlisted && wishId) await api().setWishlist(wishId, false);
    } catch (e) {
      showError(e);
    } finally {
      busy = false;
    }
  }

  async function clear(i: LibraryItem): Promise<void> {
    const before = i.product?.rating;
    if (!i.product || !before) return;
    const id = i.product.id;
    busy = true;
    try {
      await api().rateCoffee({ productId: id }, null);
      toasts.show(t('rate.cleared'), {
        action: {
          label: t('common.undo'),
          run: async () => {
            await api().rateCoffee({ productId: id }, { stars: before.stars, flavourTags: before.flavourTags, note: before.note });
          },
        },
      });
    } catch (e) {
      showError(e);
    } finally {
      busy = false;
    }
  }

  async function toggleFavourite(i: LibraryItem): Promise<void> {
    try {
      const p = await ensureProduct(i);
      const on = !p.favourite;
      await api().updateProduct(p.id, { favourite: on });
      toasts.show(t(on ? 'product.favouriteOn' : 'product.favouriteOff'));
    } catch (e) {
      showError(e);
    }
  }

  async function toggleWish(): Promise<void> {
    if (!wishId) return;
    try {
      await api().setWishlist(wishId, !wishlisted);
      toasts.show(wishlisted ? t('discover.wishRemoved') : t('discover.wishAdded'));
    } catch (e) {
      showError(e);
    }
  }

  // opened from the library search or Discover: back goes there, otherwise home
  const from = router.current.query.from;
  const back = from === 'library' || from === 'discover' ? `/${from}` : '/';
</script>

{#if coffee.error}
  <PageHeader title={t('page.notFound')} {back} />
{:else if coffee.data}
  {@const i = coffee.data}
  {@const c = i.catalog}
  {@const p = i.product}
  {@const name = c?.name ?? p!.name}
  {@const roaster = c?.roaster ?? p!.roaster}
  {@const process = c?.process ?? p?.process ?? null}
  {@const roastLevel = c?.roastLevel ?? p?.roastLevel ?? null}
  {@const roastFor = c?.roastFor ?? p?.roastFor ?? []}
  {@const notes = c?.tastingNotes ?? p?.labelNotes ?? []}
  {@const varietals = c?.varietals ?? p?.varietals ?? []}
  <PageHeader title={name} {back}>
    {#snippet actions()}
      <button
        type="button"
        class="btn-ghost icon-btn fav"
        aria-pressed={!!p?.favourite}
        aria-label={t('product.favourite')}
        onclick={() => toggleFavourite(i)}
        data-testid="favourite-toggle"><span aria-hidden="true">{p?.favourite ? '♥' : '♡'}</span></button
      >
      {#if p}
        <a class="btn btn-ghost icon-btn" href={`#/products/${p.id}/edit`} aria-label={t('common.edit')}><Icon name="edit" /></a>
      {/if}
    {/snippet}
  </PageHeader>

  <div class="stack">
    <section class="card facts">
      <p><strong>{roaster}</strong>{#if c?.roasterCity}<span class="muted">{` · ${c.roasterCity}`}</span>{/if}</p>
      <p class="small">
        {[
          c ? originText(c) : [p!.origin.country, p!.origin.region, p!.origin.farm].filter(Boolean).join(' · '),
          process ? t(`process.${process}`) : null,
          roastLevel ? t(`roastLevel.${roastLevel}`) : null,
          roastFor.length ? roastFor.map((r) => t(`roastFor.${r}`)).join(', ') : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {#if varietals.length}<p class="small muted">{varietals.join(', ')}</p>{/if}
      {#if notes.length}<p class="small"><em>{notes.join(', ')}</em></p>{/if}
      {#if c && (c.priceEur !== null || !c.available)}
        <p class="small">
          {#if c.priceEur !== null}{eur(c.priceEur)}{#if c.weightG}&nbsp;/ {c.weightG} g{/if}{/if}
          {#if !c.available}<span class="badge">{t('catalog.soldOut')}</span>{/if}
        </p>
      {/if}
      {#if !c}<p class="small muted">{t('library.ownHint')}</p>{/if}
    </section>

    {#if c?.reviews?.length}
      <section class="card reviews" aria-labelledby="c-reviews" data-testid="coffee-reviews">
        <h2 id="c-reviews">{t('library.reviewsTitle')}</h2>
        <ul class="list">
          {#each [...c.reviews].sort((a, b) => b.count - a.count) as r (r.source)}
            {@const href = r.url ?? c.url}
            <li>
              {#if href}
                <a {href} target="_blank" rel="noopener noreferrer"><ReviewsBadge review={r} source /></a>
              {:else}
                <ReviewsBadge review={r} source />
              {/if}
            </li>
          {/each}
        </ul>
        <p class="small muted">{t('library.reviewsNote')}</p>
      </section>
    {/if}

    {#key `${p?.id}:${p?.rating?.ratedAt ?? ''}`}
      <CoffeeRatingForm rating={p?.rating ?? null} {busy} onsave={(r) => rate(i, r)} onclear={() => clear(i)} />
    {/key}

    <div class="links">
      {#if c}
        <button type="button" class="icon-text" aria-pressed={wishlisted} onclick={toggleWish} data-testid="wish-toggle">
          <Icon name="heart" size={20} />{wishlisted ? t('discover.wishlisted') : t('discover.wish')}
        </button>
        {#if c.url}<a class="btn" href={c.url} target="_blank" rel="noopener noreferrer">{t('discover.shop')}</a>{/if}
        <a class="btn btn-ghost icon-text" href={mapUrl(c)} target="_blank" rel="noopener noreferrer"><Icon name="map" size={20} />{t('discover.map')}</a>
      {/if}
    </div>

  </div>
{/if}

<style>
  .fav {
    font-size: 1.5rem;
    color: var(--accent);
  }
  .facts p:last-child {
    margin-bottom: 0;
  }
  .reviews h2 {
    font-size: 1rem;
  }
  .reviews a {
    display: inline-flex;
    min-height: var(--tap);
    align-items: center;
  }
  .reviews p {
    margin: 0.25rem 0 0;
  }
  .links {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
</style>
