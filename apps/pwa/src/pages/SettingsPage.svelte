<script lang="ts">
  import type { DomainSettingsDto } from '@cuplog/api';
  import CatalogSection from '../components/CatalogSection.svelte';
  import DataSection from '../components/DataSection.svelte';
  import LanguagePicker from '../components/LanguagePicker.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  import ThemePicker from '../components/ThemePicker.svelte';
  import { fmtDateTime } from '../i18n/format';
  import { t } from '../i18n/i18n.svelte';
  import { api } from '../lib/api';
  import { BREW_METHODS } from '../lib/domain';
  import { showError } from '../lib/errors';
  import { query } from '../lib/query.svelte';

  const settings = query(() => api().getSettings(), ['settings']);

  async function save(patch: Partial<DomainSettingsDto>): Promise<void> {
    try {
      await api().updateSettings(patch);
    } catch (e) {
      showError(e);
    }
  }

  function toggleMethod(s: DomainSettingsDto, m: (typeof BREW_METHODS)[number], on: boolean): void {
    const next = on ? [...s.ownedMethods, m] : s.ownedMethods.filter((x) => x !== m);
    void save({ ownedMethods: BREW_METHODS.filter((x) => next.includes(x)) });
  }
</script>

<PageHeader title={t('settings.title')} />

<div class="stack">
  <section class="card stack" aria-labelledby="s-appearance">
    <h2 id="s-appearance">{t('settings.appearance')}</h2>
    <LanguagePicker showPseudo={import.meta.env.DEV || location.search.includes('pseudo')} />
    <ThemePicker />
  </section>

  {#if settings.data}
    {@const s = settings.data}
    <section class="card" aria-labelledby="s-brewing">
      <h2 id="s-brewing">{t('settings.brewing')}</h2>
      <fieldset>
        <legend class="label">{t('settings.ownedMethods')}</legend>
        <div class="choice-grid">
          {#each BREW_METHODS as m (m)}
            <label class="check">
              <input
                type="checkbox"
                checked={s.ownedMethods.includes(m)}
                onchange={(e) => toggleMethod(s, m, e.currentTarget.checked)}
              />
              <span>{t(`brew.${m}`)}</span>
            </label>
          {/each}
        </div>
        <p class="small muted">{t('settings.ownedMethodsHint')}</p>
      </fieldset>
    </section>
  {/if}

  <CatalogSection />
  <DataSection />

  <section class="card" aria-labelledby="s-about" data-testid="about">
    <h2 id="s-about">{t('settings.about')}</h2>
    <p>{t('settings.version', { version: __APP_VERSION__.slice(0, 12) })}</p>
    <p class="muted small">{t('settings.built', { date: fmtDateTime(__BUILD_TIME__) })}</p>
  </section>
</div>

<style>
  fieldset {
    border: none;
    padding: 0;
    margin: 0 0 var(--gap);
  }
</style>
