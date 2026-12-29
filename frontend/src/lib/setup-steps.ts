import { isSyncUnderWay } from './library-runs'
import type { Destination, IntegrationKind, IntegrationSummary, LibrarySourceList } from './types'

/**
 * What a new installation needs, in the order that works: the destinations come after the first sync,
 * as the app checks them against the library folders a sync stores (and offers a folder client only
 * those). The app does without two of them, so an installation that never takes them isn't reminded of
 * them for ever: the media folders, whose files it reads for their facts only, and the catalog (TMDb).
 */
export type SetupStepKey =
  | 'mediaLibrary'
  | 'mediaFolders'
  | 'firstSync'
  | 'releaseSource'
  | 'downloadClient'
  | 'destination'
  | 'catalog'

/** The pages the steps are done on, by the name the home page's buttons know them by. */
export type SetupPage = 'integrations' | 'mediaFolders' | 'library' | 'destinations'

export const SETUP_PAGE_PATHS: Record<SetupPage, string> = {
  integrations: '/settings/integrations',
  mediaFolders: '/settings/media-folders',
  library: '/library',
  destinations: '/settings/destinations',
}

export interface SetupStep {
  key: SetupStepKey
  /** `underWay`: the first sync is running, so there is nothing to press. */
  state: 'done' | 'underWay' | 'toDo'
  optional: boolean
  page: SetupPage
  /**
   * The integration that would do the step but is switched off: the step then says to switch it on
   * rather than to add another one. Null when there is none.
   */
  switchedOffName: string | null
}

/** What the steps are read from: whole lists, not a page of them. */
interface SetupFacts {
  integrations: IntegrationSummary[]
  destinations: Destination[]
  sources: LibrarySourceList
}

/** Whether any library has been synced, so the Library holds something to show. */
export function hasSyncedLibrary(sources: LibrarySourceList): boolean {
  return sources.items.some((source) => source.lastSucceededRun !== null)
}

/** The setup steps with where each stands, from what is stored now: a step undone later is to do again. */
export function setupSteps({ integrations, destinations, sources }: SetupFacts): SetupStep[] {
  /** The integrations of a kind this version can use; one of a type it no longer has does nothing. */
  const usable = (kind: IntegrationKind) =>
    integrations.filter((integration) => integration.kind === kind && integration.adapterDisplayName !== null)

  /** A switched-off integration is not a connected one. */
  const connect = (key: SetupStepKey, kind: IntegrationKind, optional = false): SetupStep => {
    const ofKind = usable(kind)
    const connected = ofKind.some((integration) => integration.isEnabled)
    return {
      key,
      state: connected ? 'done' : 'toDo',
      optional,
      page: 'integrations',
      switchedOffName: connected ? null : ofKind[0]?.name ?? null,
    }
  }

  const step = (key: SetupStepKey, page: SetupPage, state: SetupStep['state'], optional = false): SetupStep =>
    ({ key, state, optional, page, switchedOffName: null })

  const clientIds = new Set(usable('DownloadClient').filter((client) => client.isEnabled).map((client) => client.id))
  // With no client connected, its own step is what is missing: a destination of a switched-off client
  // is there again once the client is on.
  const hasDestination = destinations.some((destination) => clientIds.size === 0 || clientIds.has(destination.downloadClientId))
  const syncState = hasSyncedLibrary(sources)
    ? 'done'
    : sources.items.some((source) => isSyncUnderWay(source.latestRun)) ? 'underWay' : 'toDo'

  return [
    connect('mediaLibrary', 'MediaLibrary'),
    step('mediaFolders', 'mediaFolders', sources.inspection.hasAllowedRoots ? 'done' : 'toDo', true),
    step('firstSync', 'library', syncState),
    connect('releaseSource', 'ReleaseSearch'),
    connect('downloadClient', 'DownloadClient'),
    step('destination', 'destinations', hasDestination ? 'done' : 'toDo'),
    connect('catalog', 'Metadata', true),
  ]
}

/** Whether a step the app can't do without is still missing. */
export function isSetupIncomplete(steps: SetupStep[]): boolean {
  return steps.some((step) => !step.optional && step.state !== 'done')
}
