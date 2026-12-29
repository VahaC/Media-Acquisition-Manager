import { hasSyncedLibrary, isSetupIncomplete, setupSteps, type SetupStepKey } from './setup-steps'
import type { Destination, IntegrationSummary, LibrarySourceList } from './types'
import { movies, spareQbittorrent } from '@/test/destinations'
import { homeJellyfin, localQbittorrent, retiredClient, tmdbCatalog, toloka } from '@/test/integrations'
import { inspectionOf, runOf, sourceOf, sourcesOf } from '@/test/library'

const searchedToloka: IntegrationSummary = { ...toloka, isEnabled: true }

/** An installation with nothing missing but TMDb; `changes` takes away what a test is about. */
function facts(changes: { integrations?: IntegrationSummary[]; destinations?: Destination[]; sources?: LibrarySourceList } = {}) {
  return {
    integrations: [homeJellyfin, localQbittorrent, searchedToloka],
    destinations: [movies],
    sources: sourcesOf(sourceOf({})),
    ...changes,
  }
}

/** The step of `key` for an installation of `changes`. */
function stepOf(key: SetupStepKey, changes: Parameters<typeof facts>[0]) {
  return setupSteps(facts(changes)).find((step) => step.key === key)
}

describe('setupSteps', () => {
  it('lists every step to do on a fresh installation, the destination after the first sync, the media folders and TMDb optional', () => {
    // Arrange
    const sources: LibrarySourceList = { ...sourcesOf(), inspection: inspectionOf({ hasAllowedRoots: false }) }

    // Act
    const steps = setupSteps({ integrations: [], destinations: [], sources })

    // Assert
    expect(steps.map((step) => step.key)).toEqual([
      'mediaLibrary', 'mediaFolders', 'firstSync', 'releaseSource', 'downloadClient', 'destination', 'catalog',
    ])
    expect(steps.every((step) => step.state === 'toDo')).toBe(true)
    expect(steps.filter((step) => step.optional).map((step) => step.key)).toEqual(['mediaFolders', 'catalog'])
    expect(isSetupIncomplete(steps)).toBe(true)
  })

  it('is complete without TMDb', () => {
    // Act
    const steps = setupSteps(facts())

    // Assert
    expect(steps.filter((step) => step.state !== 'done').map((step) => step.key)).toEqual(['catalog'])
    expect(isSetupIncomplete(steps)).toBe(false)
  })

  it('takes a connected TMDb as done', () => {
    // Act
    const step = stepOf('catalog', { integrations: [tmdbCatalog] })

    // Assert
    expect(step?.state).toBe('done')
  })

  it('does not take a switched-off integration as connected, and names it', () => {
    // Act
    const step = stepOf('releaseSource', { integrations: [homeJellyfin, localQbittorrent, toloka] })

    // Assert
    expect(step).toMatchObject({ state: 'toDo', switchedOffName: 'Toloka' })
  })

  it('names no switched-off integration once another of its kind is connected', () => {
    // Act
    const step = stepOf('downloadClient', { integrations: [spareQbittorrent, localQbittorrent] })

    // Assert
    expect(step).toMatchObject({ state: 'done', switchedOffName: null })
  })

  it('does not count an integration of a type this version no longer has', () => {
    // Act
    const step = stepOf('downloadClient', { integrations: [retiredClient] })

    // Assert
    expect(step).toMatchObject({ state: 'toDo', switchedOffName: null })
  })

  it('wants a destination of a connected client, not of a switched-off one', () => {
    // Arrange
    const spareOnly: Destination = { ...movies, downloadClientId: spareQbittorrent.id }

    // Act
    const step = stepOf('destination', { integrations: [localQbittorrent, spareQbittorrent], destinations: [spareOnly] })

    // Assert
    expect(step?.state).toBe('toDo')
  })

  it('leaves the destination done while its only client is switched off: the client is what is missing', () => {
    // Arrange
    const switchedOff: IntegrationSummary = { ...localQbittorrent, isEnabled: false }

    // Act
    const steps = setupSteps(facts({ integrations: [homeJellyfin, searchedToloka, switchedOff] }))

    // Assert
    expect(steps.filter((step) => !step.optional && step.state !== 'done').map((step) => step.key)).toEqual(['downloadClient'])
  })

  it('has the first sync under way while one runs, and to do again once it failed', () => {
    // Arrange
    const running = sourcesOf(sourceOf({ latestRun: runOf({ status: 'Running' }), lastSucceededRun: null }))
    const failed = sourcesOf(sourceOf({ latestRun: runOf({ status: 'Failed' }), lastSucceededRun: null }))

    // Act
    const states = [running, failed].map((sources) => stepOf('firstSync', { sources })?.state)

    // Assert
    expect(states).toEqual(['underWay', 'toDo'])
  })

  it('keeps the first sync done when a later one fails', () => {
    // Arrange
    const sources = sourcesOf(sourceOf({ latestRun: runOf({ status: 'Failed' }) }))

    // Act
    const step = stepOf('firstSync', { sources })

    // Assert
    expect(step?.state).toBe('done')
    expect(hasSyncedLibrary(sources)).toBe(true)
  })
})
