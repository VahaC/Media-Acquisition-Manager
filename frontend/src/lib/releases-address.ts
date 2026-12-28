import type { Recommendation } from './types'

// The Recommendations page's address while a recommendation's Releases dialog is open: the list's own
// (`?tab=`, `&sort=`) and beside it the search the dialog shows, in the Search page's parameters —
// `q` and `tmdbId` (a show's: `tmdbTvId`) until the search is made, then its `id`. So F5 brings the dialog back, and Back
// closes it.

/** What the dialog keeps in the history entries it is open in. */
interface ReleasesEntryState {
  /** How many entries back the list the dialog was opened from is. */
  releasesSteps: number
}

/** Whether the address asks for the dialog: it names a search, or a title to make one for. */
export function asksForReleases(params: URLSearchParams): boolean {
  return Boolean(params.get('id') || params.get('q')?.trim())
}

/**
 * Where a card's Releases leads: the list's address with a search for `item` — a bracketed year ending
 * its text is the year, and its TMDb id says which work it is, so the dialog lists its releases alone. A
 * show's id goes under a name of its own: TMDb numbers shows apart from films. URLSearchParams encodes
 * the text, so a `&` or a `#` in a title stays part of it.
 */
export function releasesLink(
  params: URLSearchParams,
  item: Pick<Recommendation, 'kind' | 'catalogId' | 'searchText'>,
): { to: { search: string }; state: ReleasesEntryState } {
  const next = withoutReleases(params)
  next.set('q', item.searchText)
  next.set(item.kind === 'Series' ? 'tmdbTvId' : 'tmdbId', item.catalogId)
  return { to: { search: `?${next}` }, state: { releasesSteps: 1 } }
}

/** The address once the search is made: its id in place of the text it was made from. */
export function withReleasesSearch(params: URLSearchParams, id: string): URLSearchParams {
  const next = withoutReleases(params)
  next.set('id', id)
  return next
}

/** The list's own address, the dialog closed. */
export function withoutReleases(params: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(params)
  for (const key of ['q', 'tmdbId', 'tmdbTvId', 'id']) next.delete(key)
  return next
}

/**
 * How many history entries back the list is, or null when the dialog wasn't opened from it here: a
 * link, a bookmark, a new tab. Going back would then leave the app.
 */
export function releasesSteps(state: unknown): number | null {
  const steps = (state as Partial<ReleasesEntryState> | null)?.releasesSteps
  return typeof steps === 'number' && steps > 0 ? steps : null
}

/** The state of the entry the dialog moves to: one step further from the list, unless it replaces its own. */
export function nextReleasesState(state: unknown, replace: boolean): ReleasesEntryState | null {
  const steps = releasesSteps(state)
  return steps === null ? null : { releasesSteps: replace ? steps : steps + 1 }
}
