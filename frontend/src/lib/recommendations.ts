import { i18n } from './i18n'
import type {
  CatalogWorkKind,
  RecommendationReasonKind,
  RecommendationRun,
  RecommendationSettings,
  RecommendationSort,
  RecommendationTab,
} from './types'
import { oneOf } from './use-list-address'

/** MAM-33 — the tabs in the order the page shows them (Vasyl's decision 2). */
export const RECOMMENDATION_TABS: readonly RecommendationTab[] = ['Movies', 'Series', 'Cartoons', 'Documentaries']

/** MAM-33 — the orders the toolbar offers, in its order; Score, the server's default, first. */
export const RECOMMENDATION_SORTS: readonly RecommendationSort[] = ['Score', 'Rating', 'Votes', 'Newest', 'Oldest', 'Title', 'Releases']

/**
 * MAM-33 — the order the address names (`?sort=Rating`); Score when it names none, or one that isn't
 * an order in this exact spelling, as the server would refuse it.
 */
export function sortFrom(value: string): RecommendationSort {
  return oneOf(value, RECOMMENDATION_SORTS, 'Score')
}

const REASON_KINDS: readonly RecommendationReasonKind[] = [
  'Collection', 'Director', 'Creator', 'Recommended', 'MissingSeasons', 'TopRated', 'NewAtSource',
]
const WORK_KINDS: readonly CatalogWorkKind[] = ['Movie', 'Series']

/** MAM-33 — what a tab is filtered by. `''` is "not filtered"; the genre and the decade as their option values. */
export interface RecommendationFilterValues {
  reason: RecommendationReasonKind | ''
  /** A catalog genre id. */
  genreId: string
  /** The first year of a decade, "1990". */
  decade: string
  kind: CatalogWorkKind | ''
  /** Keeps only the works a release source carries. */
  available: boolean
}

/** The filters' names in the page's address: none is the Releases dialog's (releases-address.ts). */
export type RecommendationFilterParam = 'reason' | 'genre' | 'decade' | 'kind' | 'available'

/** The address's parameters of a tab with no filter. */
export const NO_FILTER_PARAMS: Readonly<Record<RecommendationFilterParam, string>> = {
  reason: '', genre: '', decade: '', kind: '', available: '',
}

/**
 * MAM-33 — the filters the address names (`?reason=Director&genre=18`). A value the server would refuse
 * reads as no filter: the page would otherwise open on an error, with no toolbar to change it in.
 */
export function filtersFrom(params: Readonly<Record<RecommendationFilterParam, string>>): RecommendationFilterValues {
  return {
    reason: oneOf(params.reason, REASON_KINDS, ''),
    genreId: /^\d{1,9}$/.test(params.genre) ? params.genre : '',
    decade: /^\d{3}0$/.test(params.decade) ? params.decade : '',
    kind: oneOf(params.kind, WORK_KINDS, ''),
    available: params.available === 'true',
  }
}

/** MAM-33 — `filters` as the address's parameters. */
export function filterParams(filters: RecommendationFilterValues): Record<RecommendationFilterParam, string> {
  return {
    reason: filters.reason,
    genre: filters.genreId,
    decade: filters.decade,
    kind: filters.kind,
    available: filters.available ? 'true' : '',
  }
}

/** MAM-33 — the settings field that switches each tab on or off. */
export const TAB_SETTINGS = {
  Movies: 'movies',
  Series: 'series',
  Cartoons: 'cartoons',
  Documentaries: 'documentaries',
} as const satisfies Record<RecommendationTab, keyof RecommendationSettings>

/** MAM-33 — the tabs `settings` has on, in the page's order. */
export function enabledTabs(settings: RecommendationSettings): RecommendationTab[] {
  return RECOMMENDATION_TABS.filter((tab) => settings[TAB_SETTINGS[tab]])
}

/** MAM-33 — Cartoons and Documentaries hold films and shows alike, so they offer the films/series filter. */
export function tabMixesKinds(tab: RecommendationTab): boolean {
  return tab === 'Cartoons' || tab === 'Documentaries'
}

/** MAM-33 — whether a computation is still under way: the latest one is polled while it is. */
export function isRunUnderWay(run: RecommendationRun | null | undefined): run is RecommendationRun {
  return run?.status === 'Queued' || run?.status === 'Running'
}

/**
 * MAM-33 — season numbers with every run of two or more in a row as a range: [4, 5] → "4–5",
 * [3 … 11] → "3–11", [2] → "2", [5, 7] → "5, 7". Sorted first and duplicates dropped, so the
 * server's order doesn't matter.
 */
export function seasonRanges(seasons: readonly number[]): string {
  const sorted = [...new Set(seasons)].toSorted((a, b) => a - b)
  const parts: string[] = []
  let first = 0
  while (first < sorted.length) {
    let last = first
    while (last + 1 < sorted.length && sorted[last + 1] === sorted[last] + 1) last += 1
    parts.push(last === first
      ? String(sorted[first])
      : i18n.t('recommendations:reasons.seasonRange', { first: sorted[first], last: sorted[last] }))
    first = last + 1
  }
  return parts.join(i18n.t('recommendations:reasons.seasonSeparator'))
}
