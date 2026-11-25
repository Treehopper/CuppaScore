import type { LibraryFilter } from '@cuplog/api';

export const PAGE = 50;

/** Library search state, kept while you open a coffee and come back (and the scroll position with it). */
export const library = $state({
  /** what's in the search field */
  input: '',
  /** the search that ran (debounced `input`) */
  text: '',
  filter: 'all' as LibraryFilter,
  roaster: '',
  limit: PAGE,
  scrollY: 0,
});
