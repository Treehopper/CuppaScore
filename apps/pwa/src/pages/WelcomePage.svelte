<script lang="ts">
  import type { CatalogProductDto, CatalogRegion } from '@cuplog/api';
  import CatalogPicker from '../components/CatalogPicker.svelte';
  import Icon from '../components/Icon.svelte';
  import LanguagePicker from '../components/LanguagePicker.svelte';
  import ThemePicker from '../components/ThemePicker.svelte';
  import { t } from '../i18n/i18n.svelte';
  import { api } from '../lib/api';
  import { productFromCatalog } from '../lib/catalog';
  import { BREW_METHODS, type BrewMethod } from '../lib/domain';
  import { showError } from '../lib/errors';
  import { install } from '../lib/install.svelte';
  import { query } from '../lib/query.svelte';
  import { router } from '../lib/router.svelte';

  /** First launch (README §9.1): short, skippable; everything can be changed in Settings. */
  type Step = 'hello' | 'install' | 'region' | 'favourites' | 'gear';

  // decided once: installing mid-flow shouldn't make the card vanish under the user
  const steps: Step[] = install.standalone
    ? ['hello', 'region', 'favourites', 'gear']
    : ['hello', 'install', 'region', 'favourites', 'gear'];
  let index = $state(0);
  const step = $derived(steps[index]!);

  const settings = query(() => api().getSettings(), ['settings']);

  // gear: espresso and/or filter gear steers recommendations
  let owned = $state<BrewMethod[] | null>(null);
  const ownedNow = $derived(owned ?? settings.data?.ownedMethods ?? [...BREW_METHODS]);

  function toggleMethod(m: BrewMethod, on: boolean): void {
    const next = on ? [...ownedNow, m] : ownedNow.filter((x) => x !== m);
    owned = BREW_METHODS.filter((x) => next.includes(x));
  }

  // region catalog (F4): Munich by default
  let region = $state<CatalogRegion | null | undefined>(undefined);
  const regionNow = $derived(region === undefined ? (settings.data?.catalogRegion ?? 'munich') : region);

  // favourites: coffees you already love, picked from the catalog without a bag (recommendations start from them)
  const products = query(() => api().listProducts(), ['products']);
  const favourites = $derived((products.data ?? []).map((v) => v.product).filter((p) => p.favourite && !p.deletedAt));

  async function addFavourite(c: CatalogProductDto): Promise<void> {
    try {
      const mine = products.data?.find((v) => v.product.catalogId === c.id && !v.product.deletedAt);
      if (mine) await api().updateProduct(mine.product.id, { favourite: true });
      else await api().addProduct({ ...productFromCatalog(c), favourite: true });
    } catch (e) {
      showError(e);
    }
  }

  async function removeFavourite(id: string): Promise<void> {
    try {
      await api().updateProduct(id, { favourite: false });
    } catch (e) {
      showError(e);
    }
  }

  let busy = $state(false);

  async function save(patch: Parameters<ReturnType<typeof api>['updateSettings']>[0]): Promise<boolean> {
    busy = true;
    try {
      await api().updateSettings(patch);
      return true;
    } catch (e) {
      showError(e);
      return false;
    } finally {
      busy = false;
    }
  }

  async function finish(extra: Parameters<ReturnType<typeof api>['updateSettings']>[0] = {}): Promise<void> {
    if (await save({ ...extra, onboardingCompletedAt: new Date().toISOString() })) router.go('/library', { replace: true });
  }

  function go(i: number): void {
    index = i;
    // each card starts at the top
    window.scrollTo({ top: 0 });
  }

  async function next(): Promise<void> {
    if (step === 'region') {
      if (!(await save({ catalogRegion: regionNow }))) return;
      // loads in the worker while the user carries on; a failure is retried on the next start
      if (regionNow) api().loadRegionCatalog(regionNow).catch((e: unknown) => console.warn('catalog load failed', e));
    }
    go(Math.min(index + 1, steps.length - 1));
  }
</script>

<div class="welcome">
  <div class="top">
    <p class="small muted" aria-live="polite">{t('welcome.step', { n: index + 1, total: steps.length })}</p>
    <button type="button" class="btn-ghost" onclick={() => finish()} disabled={busy}>{t('common.skip')}</button>
  </div>

  {#if step === 'hello'}
    <section class="stack" aria-labelledby="w-hello">
      <h1 id="w-hello">{t('welcome.hello')}</h1>
      <p>{t('welcome.helloText')}</p>
      <LanguagePicker />
      <ThemePicker />
    </section>
  {:else if step === 'install'}
    <section class="stack" aria-labelledby="w-install">
      <h1 id="w-install">{t('welcome.install')}</h1>
      <p>{t('welcome.installWhy')}</p>
      {#if install.platform === 'ios'}
        <ol class="ios card stack">
          <li><Icon name="share" />{t('welcome.ios1')}</li>
          <li><Icon name="addBox" />{t('welcome.ios2')}</li>
          <li><Icon name="share" />{t('welcome.iosWebApp')}</li>
          <li><Icon name="cup" />{t('welcome.ios3')}</li>
        </ol>
      {:else if install.canPrompt}
        <button type="button" class="btn-primary btn-block" onclick={() => install.prompt()}>
          <Icon name="download" />{t('welcome.installButton')}
        </button>
      {:else}
        <p class="card small">{t('welcome.installMenu')}</p>
      {/if}
    </section>
  {:else if step === 'region'}
    <section class="stack" aria-labelledby="w-region">
      <h1 id="w-region">{t('welcome.region')}</h1>
      <p>{t('welcome.regionText')}</p>
      <fieldset class="stack">
        <legend class="visually-hidden">{t('welcome.region')}</legend>
        {#each ['munich', null] as const as r (r ?? 'none')}
          <label class="check card choice">
            <input type="radio" name="region" checked={regionNow === r} onchange={() => (region = r)} />
            <span>
              <strong>{r ? t(`region.${r}`) : t('region.none')}</strong><br />
              <span class="small muted">{r ? t('welcome.regionMunich') : t('welcome.regionNone')}</span>
            </span>
          </label>
        {/each}
      </fieldset>
    </section>
  {:else if step === 'favourites'}
    <section class="stack" aria-labelledby="w-fav">
      <h1 id="w-fav">{t('welcome.favourites')}</h1>
      <p>{t('welcome.favouritesText')}</p>
      <CatalogPicker onpick={addFavourite} form={false} />
      {#if favourites.length}
        <h2 class="label">{t('welcome.favouritesList')}</h2>
        <ul class="list favs" data-testid="welcome-favourites">
          {#each favourites as p (p.id)}
            <li class="card fav">
              <span><span class="heart" aria-hidden="true">♥</span> {p.roaster} – {p.name}</span>
              <button
                type="button"
                class="btn-ghost icon-btn"
                aria-label={t('welcome.favouriteRemove', { name: p.name })}
                onclick={() => removeFavourite(p.id)}><Icon name="close" /></button
              >
            </li>
          {/each}
        </ul>
      {/if}
      <p class="small muted">{t('welcome.favouritesManual')}</p>
    </section>
  {:else if step === 'gear'}
    <section class="stack" aria-labelledby="w-gear">
      <h1 id="w-gear">{t('welcome.gear')}</h1>
      <fieldset class="stack">
        <legend class="label">{t('settings.ownedMethods')}</legend>
        <div class="choice-grid">
          {#each BREW_METHODS as m (m)}
            <label class="check">
              <input type="checkbox" checked={ownedNow.includes(m)} onchange={(e) => toggleMethod(m, e.currentTarget.checked)} />
              <span>{t(`brew.${m}`)}</span>
            </label>
          {/each}
        </div>
      </fieldset>
      <p class="small muted">{t('welcome.gearHint')}</p>
    </section>
  {/if}

  <div class="actions">
    {#if index > 0}
      <button type="button" class="btn-ghost" onclick={() => go(index - 1)}>{t('common.back')}</button>
    {/if}
    {#if step === 'gear'}
      <button type="button" class="btn-primary" onclick={() => finish({ ownedMethods: ownedNow })} disabled={busy} data-testid="welcome-finish">
        {t('welcome.start')}
      </button>
    {:else}
      <button type="button" class="btn-primary" onclick={next} disabled={busy} data-testid="welcome-next">
        {step === 'install' ? t('welcome.notNow') : t('common.next')}
      </button>
    {/if}
  </div>
</div>

<style>
  /* exactly the visible screen (below the status bar, above the home indicator): the buttons sit
     at the bottom and stay there when a long step scrolls */
  .welcome {
    display: flex;
    flex-direction: column;
    gap: var(--gap);
    min-height: calc(100dvh - env(safe-area-inset-top) - 0.75rem);
  }
  .top {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  h1 {
    display: flex;
    gap: 0.5rem;
    align-items: center;
  }
  fieldset {
    border: none;
    padding: 0;
    margin: 0;
  }
  .ios li {
    display: flex;
    gap: 0.75rem;
    align-items: center;
  }
  .choice {
    padding: 0.75rem 1rem;
  }
  .favs {
    gap: 0.5rem;
  }
  .fav {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    justify-content: space-between;
    padding: 0.5rem 0.75rem;
  }
  .heart {
    color: var(--accent);
  }
  .actions {
    position: sticky;
    bottom: 0;
    margin-top: auto;
    padding: 0.75rem 0 calc(0.75rem + env(safe-area-inset-bottom));
    background: var(--bg);
    display: flex;
    gap: 0.5rem;
    justify-content: flex-end;
    flex-wrap: wrap;
  }
</style>
