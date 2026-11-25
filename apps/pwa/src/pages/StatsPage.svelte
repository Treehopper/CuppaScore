<script lang="ts">
  import type { GroupStars } from '@cuplog/api';
  import PageHeader from '../components/PageHeader.svelte';
  import StarsBadge from '../components/StarsBadge.svelte';
  import Columns from '../components/charts/Columns.svelte';
  import { fmtNumber } from '../i18n/format';
  import { t } from '../i18n/i18n.svelte';
  import { api } from '../lib/api';
  import { countryName } from '../lib/catalog';
  import { query } from '../lib/query.svelte';

  /** Insights (README §9.3 item 3): what your coffee ratings say about your taste. */
  const insights = query(() => api().getInsights(), ['products', 'catalog']);

  const GROUPS = [
    ['byRoaster', 'insights.byRoaster', (k: string) => k],
    ['byOrigin', 'insights.byOrigin', (k: string) => (/^[A-Z]{2}$/.test(k) ? countryName(k) : k)],
    ['byProcess', 'insights.byProcess', (k: string) => t(`process.${k}`)],
    ['byRoast', 'insights.byRoast', (k: string) => t(`roastLevel.${k}`)],
  ] as const;

  /** a group says something once it has more than one entry */
  const shown = (g: GroupStars[]): boolean => g.length > 1;
</script>

<PageHeader title={t('nav.stats')} />

{#if insights.data}
  {@const i = insights.data}
  {#if i.rated === 0}
    <section class="card stack">
      <p class="muted">{t('insights.empty')}</p>
      <a class="btn btn-primary" href="#/library">{t('insights.toLibrary')}</a>
    </section>
  {:else}
    <div class="stack" data-testid="insights">
      <div class="tiles">
        <div class="card tile">
          <span class="small muted">{t('insights.rated')}</span>
          <strong>{fmtNumber(i.rated)}</strong>
        </div>
        {#if i.meanStars !== null}
          <div class="card tile">
            <span class="small muted">{t('insights.mean')}</span>
            <strong>{fmtNumber(i.meanStars)}</strong>
          </div>
        {/if}
        <div class="card tile">
          <span class="small muted">{t('insights.favourites')}</span>
          <strong>{fmtNumber(i.favourites)}</strong>
        </div>
      </div>

      <section class="card stack" aria-labelledby="i-top">
        <h2 id="i-top">{t('insights.top')}</h2>
        <ol class="list top">
          {#each i.top as c (c.productId)}
            <li>
              <a class="row-link" href={`#/products/${c.productId}`} data-testid="top-row">
                <span class="name"><strong>{c.name}</strong> <span class="small muted">· {c.roaster}</span></span>
                <StarsBadge stars={c.stars} />
              </a>
            </li>
          {/each}
        </ol>
      </section>

      <section class="card stack" aria-labelledby="i-dist">
        <h2 id="i-dist">{t('insights.distribution')}</h2>
        <Columns
          bins={i.distribution.map((b) => ({ key: String(b.value), label: fmtNumber(b.value), n: b.n }))}
          label={t('insights.distribution')}
          head={[t('insights.starsCol'), t('insights.coffeesCol')]}
        />
      </section>

      {#each GROUPS as [key, title, label] (key)}
        {@const g = i[key]}
        {#if shown(g)}
          <section class="card stack" aria-labelledby="i-{key}">
            <h2 id="i-{key}">{t(title)}</h2>
            <ul class="list groups">
              {#each g.slice(0, 8) as row (row.key)}
                <li class="group">
                  <span class="label">{label(row.key)}</span>
                  <span
                    class="meter"
                    role="meter"
                    aria-valuemin={0}
                    aria-valuemax={5}
                    aria-valuenow={row.meanStars}
                    aria-label={t('insights.groupValue', { label: label(row.key), value: fmtNumber(row.meanStars), count: row.n })}
                  >
                    <span style:width={`${(row.meanStars / 5) * 100}%`}></span>
                  </span>
                  <span class="small value"><strong>{fmtNumber(row.meanStars)}</strong> <span class="muted">· {row.n}</span></span>
                </li>
              {/each}
            </ul>
          </section>
        {/if}
      {/each}

      {#if i.likedTags.length}
        <section class="card stack" aria-labelledby="i-tags">
          <h2 id="i-tags">{t('insights.likedTags')}</h2>
          <div class="chips">
            {#each i.likedTags.slice(0, 10) as tag (tag.tag)}
              <span class="chip">{t(`flavour.${tag.tag}`)} · {tag.n}</span>
            {/each}
          </div>
        </section>
      {/if}
    </div>
  {/if}
{/if}

<style>
  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(6.5rem, 1fr));
    gap: var(--gap);
  }
  .tile {
    display: grid;
    gap: 0.15rem;
  }
  .tile strong {
    font-size: 1.6rem;
    font-weight: 600;
  }
  .top {
    gap: 0;
  }
  .row-link {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    min-height: var(--tap);
    padding: 0.25rem 0;
    color: var(--text);
    text-decoration: none;
    border-bottom: 1px solid var(--border);
  }
  .top li:last-child .row-link {
    border-bottom: 0;
  }
  .name {
    min-width: 0;
  }
  .groups {
    gap: 0.45rem;
  }
  .group {
    display: grid;
    grid-template-columns: minmax(5rem, 38%) 1fr auto;
    gap: 0.5rem;
    align-items: center;
  }
  .label {
    min-width: 0;
  }
  .value {
    white-space: nowrap;
  }
  .meter {
    height: 10px;
    border-radius: 5px;
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    overflow: hidden;
  }
  .meter > span {
    display: block;
    height: 100%;
    background: var(--accent);
    border-radius: 0 4px 4px 0;
  }
</style>
