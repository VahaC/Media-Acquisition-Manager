import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { LibraryCard } from '@/components/home/LibraryCard'
import { formatDateTime } from '@/lib/format'
import { libraryApi } from '@/lib/library-api'
import type { CurrentUser, LibrarySourceList } from '@/lib/types'
import { apiError } from '@/test/api-error'
import { member, owner, resetAuthStore, signInAs } from '@/test/auth-session'
import { runOf, sourceOf, sourcesOf } from '@/test/library'

vi.mock('@/lib/library-api')

/** An instant as the card shows it. */
const shown = (utc: string) => formatDateTime(utc, { dateStyle: 'medium', timeStyle: 'short' })

const lastSync = runOf({ seriesCount: 10 })

function renderCard(sources: LibrarySourceList | Error, user: CurrentUser = owner) {
  signInAs(user)
  if (sources instanceof Error) vi.mocked(libraryApi.sources).mockRejectedValue(sources)
  else vi.mocked(libraryApi.sources).mockResolvedValue(sources)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const { container } = render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <LibraryCard />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { client, container, user: userEvent.setup() }
}

describe('LibraryCard', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  afterEach(resetAuthStore)

  it('says when the library was last synced and what it holds, with the way to it', async () => {
    // Act
    renderCard(sourcesOf(sourceOf({ latestRun: lastSync, lastSucceededRun: lastSync })), member)

    // Assert
    const card = await screen.findByRole('region', { name: 'Library' })
    expect(card).toHaveTextContent(`Home Jellyfin · Synced ${shown('2026-09-30T08:00:00Z')}`)
    expect(screen.getByText('855 movies and episodes · 10 series · 6.5 TiB on disk')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open Library' })).toHaveAttribute('href', '/library')
  })

  it('says how far a sync under way is, and of which sync the counts are', async () => {
    // Arrange
    const running = runOf({ id: '5e000000-0000-4000-8000-000000000002', status: 'Running', itemsRead: 312, itemsTotal: 870, finishedUtc: null })

    // Act
    renderCard(sourcesOf(sourceOf({ latestRun: running, lastSucceededRun: lastSync })))

    // Assert
    expect(await screen.findByRole('region', { name: 'Library' })).toHaveTextContent('Home Jellyfin · Syncing… 312 of 870')
    expect(screen.getByText(`As synced ${shown('2026-09-30T08:00:00Z')} · 855 movies and episodes · 10 series · 6.5 TiB on disk`)).toBeInTheDocument()
  })

  it('gives the owner the reason of a failed sync, and a member that the owner has it', async () => {
    // Arrange
    const failed = runOf({ id: '5e000000-0000-4000-8000-000000000003', status: 'Failed', finishedUtc: '2026-10-01T08:00:00Z' })
    const { container, client } = renderCard(sourcesOf(sourceOf({
      latestRun: { ...failed, error: 'Jellyfin did not answer in time.' },
      lastSucceededRun: lastSync,
    })))
    await screen.findByRole('region', { name: 'Library' })
    const ownerSaw = container.textContent
    vi.mocked(libraryApi.sources).mockResolvedValue(sourcesOf(sourceOf({ latestRun: failed, lastSucceededRun: lastSync })))

    // Act
    await client.refetchQueries()

    // Assert
    expect(ownerSaw).toContain(`Sync failed ${shown('2026-10-01T08:00:00Z')}: Jellyfin did not answer in time.`)
    await waitFor(() => expect(container).toHaveTextContent(`Sync failed ${shown('2026-10-01T08:00:00Z')}. The owner can see why.`))
  })

  it('says a library is switched off, never synced, or of a type this version can\'t read', async () => {
    // Act
    renderCard(sourcesOf(
      sourceOf({ integrationId: 'a', name: 'Attic', isEnabled: false }),
      sourceOf({ integrationId: 'b', name: 'Barn', latestRun: null, lastSucceededRun: null }),
      sourceOf({ integrationId: 'c', name: 'Cellar', canReadLibrary: false, latestRun: null, lastSucceededRun: null }),
    ))

    // Assert
    const card = await screen.findByRole('region', { name: 'Library' })
    expect(card).toHaveTextContent('Attic · Switched off')
    expect(card).toHaveTextContent('Barn · Not synced yet')
    expect(card).toHaveTextContent('Cellar · This version of the app can\'t read it')
  })

  it.each([
    ['no library is connected', owner, sourcesOf()],
    ['none has been synced, to a member', member, sourcesOf(sourceOf({ latestRun: null, lastSucceededRun: null }))],
  ])('shows no card while %s', async (_, user, sources) => {
    // Act
    const { container, client } = renderCard(sources, user)

    // Assert
    await waitFor(() => expect(client.isFetching()).toBe(0))
    expect(libraryApi.sources).toHaveBeenCalledOnce()
    expect(container).toBeEmptyDOMElement()
  })

  it('says the status could not be loaded, and shows it on Try again', async () => {
    // Arrange
    const { user } = renderCard(apiError(500, 'The server hit an unexpected error.'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the library\'s status.')
    vi.mocked(libraryApi.sources).mockResolvedValue(sourcesOf(sourceOf({})))

    // Act
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    // Assert
    expect(await screen.findByRole('region', { name: 'Library' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
