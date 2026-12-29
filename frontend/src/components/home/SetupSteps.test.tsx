import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { SetupSteps } from '@/components/home/SetupSteps'
import { destinationsApi } from '@/lib/destinations-api'
import { integrationsApi } from '@/lib/integrations-api'
import { libraryApi } from '@/lib/library-api'
import type { Destination, IntegrationSummary, LibrarySourceList } from '@/lib/types'
import { apiError } from '@/test/api-error'
import { destinationsPage, movies } from '@/test/destinations'
import { homeJellyfin, localQbittorrent, toloka } from '@/test/integrations'
import { inspectionOf, runOf, sourceOf, sourcesOf } from '@/test/library'

vi.mock('@/lib/destinations-api')
vi.mock('@/lib/integrations-api')
vi.mock('@/lib/library-api')

const searchedToloka: IntegrationSummary = { ...toloka, isEnabled: true }
const nothingSynced: LibrarySourceList = { ...sourcesOf(), inspection: inspectionOf({ hasAllowedRoots: false }) }

/** What the API answers; by default an installation with nothing missing but TMDb. */
function serve({
  integrations = [homeJellyfin, localQbittorrent, searchedToloka],
  destinations = [movies],
  sources = sourcesOf(sourceOf({})),
}: { integrations?: IntegrationSummary[]; destinations?: Destination[]; sources?: LibrarySourceList } = {}) {
  vi.mocked(integrationsApi.list).mockImplementation(async (query) =>
    ({ items: integrations, totalCount: integrations.length, page: query.page, pageSize: query.pageSize }))
  vi.mocked(destinationsApi.list).mockImplementation(async (query) => destinationsPage(query, destinations))
  vi.mocked(libraryApi.sources).mockResolvedValue(sources)
}

function renderSteps() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const { container } = render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SetupSteps />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { container, client, user: userEvent.setup() }
}

/** The row of the step titled `title`. */
const rowOf = (title: string) => screen.getByText(title).closest('li')!

describe('SetupSteps', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('leads through every step of a fresh installation, each with what it is for and where it is done', async () => {
    // Arrange
    serve({ integrations: [], destinations: [], sources: nothingSynced })

    // Act
    renderSteps()

    // Assert
    const card = await screen.findByRole('region', { name: 'Finish setting up' })
    expect(within(card).getByText('0 of 5 done')).toBeInTheDocument()
    expect(within(card).getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Open Integrations', '/settings/integrations'],
      ['Open Media folders', '/settings/media-folders'],
      ['Open Library', '/library'],
      ['Open Integrations', '/settings/integrations'],
      ['Open Integrations', '/settings/integrations'],
      ['Open Destinations', '/settings/destinations'],
      ['Open Integrations', '/settings/integrations'],
    ])
    expect(rowOf('Connect your media library')).toHaveTextContent('Jellyfin tells the app which movies and series you already have.')
    expect(rowOf('Allow the media folders')).toHaveTextContent('Optional')
    expect(rowOf('Connect TMDb')).toHaveTextContent('Optional')
  })

  it('marks what is done, without its explanation, and fills the button of the next step only', async () => {
    // Arrange
    serve({ integrations: [homeJellyfin], destinations: [], sources: nothingSynced })

    // Act
    renderSteps()

    // Assert
    expect(await screen.findByText('1 of 5 done')).toBeInTheDocument()
    const done = rowOf('Connect your media library')
    expect(done).toHaveTextContent('Done')
    expect(done).not.toHaveTextContent('Jellyfin tells the app')
    expect(within(done).queryByRole('link')).not.toBeInTheDocument()
    const filled = screen.getAllByRole('link').filter((link) => link.classList.contains('ui-button-default'))
    expect(filled).toEqual([within(rowOf('Sync the library for the first time')).getByRole('link')])
  })

  it('says a switched-off integration is to be switched on, not added again', async () => {
    // Arrange
    serve({ integrations: [homeJellyfin, localQbittorrent, toloka] })

    // Act
    renderSteps()

    // Assert
    await screen.findByRole('region', { name: 'Finish setting up' })
    expect(rowOf('Connect a release source')).toHaveTextContent('“Toloka” is switched off. Switch it on to use it.')
  })

  it('says the first sync is under way while it runs', async () => {
    // Arrange
    serve({ sources: sourcesOf(sourceOf({ latestRun: runOf({ status: 'Running' }), lastSucceededRun: null })) })

    // Act
    renderSteps()

    // Assert
    expect(await screen.findByText('4 of 5 done')).toBeInTheDocument()
    const row = rowOf('Sync the library for the first time')
    expect(row).toHaveTextContent('Under way')
    expect(within(row).queryByRole('link')).not.toBeInTheDocument()
  })

  it('shows nothing once every required step is done, the media folders and TMDb or not', async () => {
    // Arrange
    serve({ sources: { ...sourcesOf(sourceOf({})), inspection: inspectionOf({ hasAllowedRoots: false }) } })

    // Act
    const { container, client } = renderSteps()

    // Assert
    await waitFor(() => expect(client.isFetching()).toBe(0))
    expect(libraryApi.sources).toHaveBeenCalledOnce()
    expect(container).toBeEmptyDOMElement()
  })

  it('says it could not check the setup when a list fails, and asks again for what failed', async () => {
    // Arrange
    serve({ destinations: [] })
    vi.mocked(destinationsApi.list).mockRejectedValueOnce(apiError(500, 'The server hit an unexpected error.'))
    const { user } = renderSteps()
    const state = await screen.findByRole('alert')
    expect(state).toHaveTextContent('Could not check what is set up.')
    expect(state).toHaveTextContent('The server hit an unexpected error.')

    // Act
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    // Assert
    expect(await screen.findByText('4 of 5 done')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(destinationsApi.list).toHaveBeenCalledTimes(2)
    expect(integrationsApi.list).toHaveBeenCalledOnce()
  })

  it('keeps the steps under a banner when a refresh fails', async () => {
    // Arrange
    serve({ destinations: [] })
    const { client } = renderSteps()
    await screen.findByText('4 of 5 done')
    vi.mocked(integrationsApi.list).mockRejectedValueOnce(apiError(500))

    // Act
    await client.refetchQueries()

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent('Refresh failed, showing the steps as last checked.')
    expect(screen.getByText('4 of 5 done')).toBeInTheDocument()
  })
})
