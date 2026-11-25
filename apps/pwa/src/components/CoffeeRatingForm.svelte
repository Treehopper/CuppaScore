<script lang="ts">
  import { untrack } from 'svelte';
  import type { CoffeeRatingDto } from '@cuplog/api';
  import { fmtDate } from '../i18n/format';
  import { t } from '../i18n/i18n.svelte';
  import { FLAVOUR_TAGS, type FlavourTag } from '../lib/domain';
  import StarInput from './StarInput.svelte';

  /** Your one rating of a coffee: stars, optional flavour tags and a note. */
  let {
    rating,
    busy = false,
    onsave,
    onclear,
  }: {
    rating: CoffeeRatingDto | null;
    busy?: boolean;
    onsave: (r: { stars: number; flavourTags: FlavourTag[]; note: string }) => void;
    onclear: () => void;
  } = $props();
  const uid = $props.id();

  // edits a copy; a saved rating from elsewhere resets it (see the {#key} in CoffeePage)
  let stars = $state(untrack(() => rating?.stars ?? null));
  let tags = $state<FlavourTag[]>(untrack(() => [...(rating?.flavourTags ?? [])]));
  let note = $state(untrack(() => rating?.note ?? ''));
  let more = $state(untrack(() => !!rating && (rating.flavourTags.length > 0 || rating.note !== '')));

  const dirty = $derived(
    stars !== (rating?.stars ?? null) ||
      note.trim() !== (rating?.note ?? '') ||
      tags.length !== (rating?.flavourTags.length ?? 0) ||
      tags.some((x) => !rating?.flavourTags.includes(x)),
  );

  function toggle(tag: FlavourTag): void {
    tags = tags.includes(tag) ? tags.filter((x) => x !== tag) : [...tags, tag];
  }

  function submit(e: SubmitEvent): void {
    e.preventDefault();
    if (stars !== null) onsave({ stars, flavourTags: tags, note: note.trim() });
  }
</script>

<form class="card stack rating" onsubmit={submit} aria-labelledby="{uid}-h" data-testid="coffee-rating">
  <div class="head">
    <h2 id="{uid}-h">{t('rate.yourRating')}</h2>
    {#if rating}<span class="small muted">{t('rate.ratedOn', { date: fmtDate(rating.ratedAt) })}</span>{/if}
  </div>
  <StarInput bind:value={stars} label={t('rate.yourRating')} />
  {#if stars === null}<p class="small muted">{t('rate.tapHint')}</p>{/if}

  {#if more}
    <div class="field">
      <span id="{uid}-tags">{t('rate.flavours')}</span>
      <div class="chips" role="group" aria-labelledby="{uid}-tags">
        {#each FLAVOUR_TAGS as tag (tag)}
          <button type="button" class="chip" aria-pressed={tags.includes(tag)} onclick={() => toggle(tag)}>{t(`flavour.${tag}`)}</button>
        {/each}
      </div>
    </div>
    <label class="field">
      <span>{t('rate.note')}</span>
      <textarea rows="3" bind:value={note} maxlength="2000" placeholder={t('rate.notePlaceholder')}></textarea>
    </label>
  {:else}
    <button type="button" class="btn-ghost more" onclick={() => (more = true)} aria-expanded="false">{t('rate.addDetails')}</button>
  {/if}

  <div class="actions">
    <button type="submit" class="btn-primary" disabled={busy || stars === null || !dirty} data-testid="rating-save">
      {rating ? t('rate.update') : t('rate.save')}
    </button>
    {#if rating}
      <button type="button" class="btn-ghost" disabled={busy} onclick={onclear}>{t('rate.clear')}</button>
    {/if}
  </div>
</form>

<style>
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.25rem 0.75rem;
  }
  .head h2 {
    margin: 0;
  }
  .more {
    justify-self: start;
    padding-inline: 0;
    color: var(--muted);
    text-decoration: underline;
    text-decoration-color: var(--accent);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .actions .btn-primary {
    flex: 1 1 10rem;
  }
</style>
