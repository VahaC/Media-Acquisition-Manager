import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AxiosError, AxiosHeaders } from 'axios'
import { MemoryRouter } from 'react-router-dom'
import { destinationsApi } from '@/lib/destinations-api'
import { downloadsApi } from '@/lib/downloads-api'
import { healthApi } from '@/lib/health-api'
import { integrationsApi } from '@/lib/integrations-api'
import { libraryApi } from '@/lib/library-api'
import type { HealthReport } from '@/lib/types'
import { HomePage } from '@/pages/HomePage'
import { member, owner, resetAuthStore, signInAs } from '@/test/auth-session'
import { destinationsPage } from '@/test/destinations'
import { jobsPage } from '@/test/downloads'
import { sourceOf, sourcesOf } from '@/test/library'

vi.mock('@/lib/destinations-api')
vi.mock('@/lib/downloads-api')
vi.mock('@/lib/health-api')
vi.mock('@/lib/integrations-api')
vi.mock('@/lib/library-api')

const healthy: HealthReport = {
  status: 'Healthy',
  checks: [{ name: 'database', status: 'Healthy', description: 'The database is reachable and up to date.' }],
}

const unhealthy: HealthReport = {
  status: 'Unhealthy',
  checks: [{ name: 'database', status: 'Unhealthy', description: 'The database has 1 pending migration.' }],
}

/** An axios failure the way the API sends one: a status plus an `{ error }` body. */
function apiError(status: number, error: string): AxiosError {
  const config = { headers: new AxiosHeaders() }
  return new AxiosError('Request failed', 'ERR_BAD_RESPONSE', config, undefined, {
    status,
    statusText: '',
    headers: {},
    config,
    data: { error },
  })
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { client }
}

const neverSynced = sourcesOf(sourceOf({ latestRun: null, lastSucceededRun: null }))

/** Whether `first` comes before `second` on the page. */
const isBefore = (first: HTMLElement, second: HTMLElement) =>
  (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0

describe('HomePage', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    signInAs(member)
    vi.mocked(healthApi.ready).mockResolvedValue(healthy)
    vi.mocked(downloadsApi.list).mockImplementation(async (query) => jobsPage(query, []))
    vi.mocked(libraryApi.sources).mockResolvedValue(sourcesOf(sourceOf({})))
    vi.mocked(integrationsApi.list).mockImplementation(async (query) =>
      ({ items: [], totalCount: 0, page: query.page, pageSize: query.pageSize }))
    vi.mocked(destinationsApi.list).mockImplementation(async (query) => destinationsPage(query, []))
  })

  afterEach(() => {
    vi.useRealTimers()
    resetAuthStore()
  })

  it('leads the owner through the setup first, while a step is missing', async () => {
    // Arrange
    signInAs(owner)

    // Act
    renderPage()

    // Assert
    const steps = await screen.findByRole('region', { name: 'Finish setting up' })
    expect(isBefore(steps, await screen.findByText('No job needs you, and none is in progress.'))).toBe(true)
    expect(screen.queryByText(/the owner still has to finish/)).not.toBeInTheDocument()
  })

  it('tells a member that the setup isn\'t finished, and asks the settings nothing', async () => {
    // Arrange
    vi.mocked(libraryApi.sources).mockResolvedValue(neverSynced)

    // Act
    const { client } = renderPage()

    // Assert
    expect(await screen.findByText('This app isn\'t ready yet: the owner still has to finish setting it up.')).toBeInTheDocument()
    await waitFor(() => expect(client.isFetching()).toBe(0))
    expect(screen.queryByRole('region', { name: 'Finish setting up' })).not.toBeInTheDocument()
    expect(integrationsApi.list).not.toHaveBeenCalled()
    expect(destinationsApi.list).not.toHaveBeenCalled()
  })

  it('shows a member no word of the setup once a library has been synced', async () => {
    // Act
    renderPage()

    // Assert
    expect(await screen.findByRole('region', { name: 'Library' })).toBeInTheDocument()
    expect(screen.queryByText(/the owner still has to finish/)).not.toBeInTheDocument()
  })

  it('puts the service status last while all is well, and first when it isn\'t', async () => {
    // Arrange
    const { client } = renderPage()
    const library = await screen.findByRole('region', { name: 'Library' })
    const wasLast = isBefore(library, await screen.findByRole('region', { name: 'Service status' }))
    vi.mocked(healthApi.ready).mockResolvedValue(unhealthy)

    // Act
    await client.refetchQueries()

    // Assert
    expect(await screen.findByText('Not ready')).toBeInTheDocument()
    expect(wasLast).toBe(true)
    expect(isBefore(screen.getByRole('region', { name: 'Service status' }), screen.getByRole('region', { name: 'Library' }))).toBe(true)
  })

  it('keeps the rest of the page when one block fails', async () => {
    // Arrange
    vi.mocked(libraryApi.sources).mockRejectedValue(apiError(500, 'The server hit an unexpected error.'))

    // Act
    renderPage()

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the library\'s status.')
    expect(await screen.findByText('No job needs you, and none is in progress.')).toBeInTheDocument()
    expect(await screen.findByText('Ready')).toBeInTheDocument()
  })

  it('says it is loading until the first answers arrive', () => {
    // Arrange
    vi.mocked(downloadsApi.list).mockReturnValue(new Promise(() => {}))

    // Act
    renderPage()

    // Assert
    expect(screen.getByText('Loading…')).toBeInTheDocument()
  })

  it('shows Ready when every check passes', async () => {
    // Arrange
    vi.mocked(healthApi.ready).mockResolvedValue(healthy)

    // Act
    renderPage()

    // Assert
    expect(await screen.findByText('Ready')).toBeInTheDocument()
    expect(screen.queryByText('The database is reachable and up to date.')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows Not ready with the failing check description', async () => {
    // Arrange
    vi.mocked(healthApi.ready).mockResolvedValue(unhealthy)

    // Act
    renderPage()

    // Assert
    expect(await screen.findByText('Not ready')).toBeInTheDocument()
    expect(screen.getByText('The database has 1 pending migration.')).toBeInTheDocument()
  })

  it('shows Ready, with warnings and the check description when a check is degraded', async () => {
    // Arrange
    vi.mocked(healthApi.ready).mockResolvedValue({
      status: 'Degraded',
      checks: [{ name: 'database', status: 'Degraded', description: 'The database is slow to answer.' }],
    })

    // Act
    renderPage()

    // Assert
    expect(await screen.findByText('Ready, with warnings')).toBeInTheDocument()
    expect(screen.getByText('The database is slow to answer.')).toBeInTheDocument()
  })

  it('names the failing check when it carries no description', async () => {
    // Arrange
    vi.mocked(healthApi.ready).mockResolvedValue({
      status: 'Unhealthy',
      checks: [{ name: 'database', status: 'Unhealthy', description: null }],
    })

    // Act
    renderPage()

    // Assert
    expect(await screen.findByText('Not ready')).toBeInTheDocument()
    expect(screen.getByText('The database check failed.')).toBeInTheDocument()
  })

  it('checks again after a minute and shows the new status', async () => {
    // Arrange
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.mocked(healthApi.ready).mockResolvedValueOnce(healthy).mockResolvedValueOnce(unhealthy)
    renderPage()
    await screen.findByText('Ready')

    // Act
    await vi.advanceTimersByTimeAsync(60_000)

    // Assert
    expect(await screen.findByText('Not ready')).toBeInTheDocument()
    expect(screen.getByText('The database has 1 pending migration.')).toBeInTheDocument()
    expect(screen.queryByText('Ready')).not.toBeInTheDocument()
    expect(healthApi.ready).toHaveBeenCalledTimes(2)
  })

  it('says what failed and the API sentence, with Try again, when the first load fails', async () => {
    // Arrange
    vi.mocked(healthApi.ready).mockRejectedValue(
      apiError(500, 'The server hit an unexpected error. Quote trace id abc-123 when reporting it.'),
    )

    // Act
    renderPage()

    // Assert
    const state = await screen.findByRole('alert')
    expect(state).toHaveTextContent('Could not check the service status.')
    expect(state).toHaveTextContent('The server hit an unexpected error. Quote trace id abc-123 when reporting it.')
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled()
    expect(screen.queryByText('Ready')).not.toBeInTheDocument()
  })

  it('checks again on Try again and shows the status', async () => {
    // Arrange
    vi.mocked(healthApi.ready).mockRejectedValueOnce(new AxiosError('Network Error', 'ERR_NETWORK'))
    vi.mocked(healthApi.ready).mockResolvedValueOnce(healthy)
    renderPage()
    const user = userEvent.setup()
    await screen.findByRole('alert')

    // Act
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    // Assert
    expect(await screen.findByText('Ready')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('keeps the failed first load on screen through the minute\'s check, without reading Retrying…', async () => {
    // Arrange
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.mocked(healthApi.ready)
      .mockRejectedValueOnce(new AxiosError('Network Error', 'ERR_NETWORK'))
      .mockReturnValueOnce(new Promise<HealthReport>(() => {}))
    renderPage()
    await screen.findByRole('alert')

    // Act
    await vi.advanceTimersByTimeAsync(60_000)

    // Assert
    expect(healthApi.ready).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('alert')).toHaveTextContent('Could not check the service status.')
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled()
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument()
  })

  it('keeps the last known status on screen under a banner when a refresh fails', async () => {
    // Arrange
    vi.mocked(healthApi.ready).mockResolvedValueOnce(healthy)
    const { client } = renderPage()
    await screen.findByText('Ready')
    vi.mocked(healthApi.ready).mockRejectedValueOnce(new AxiosError('Network Error', 'ERR_NETWORK'))

    // Act
    await client.refetchQueries()

    // Assert
    const banner = await screen.findByRole('alert')
    expect(banner).toHaveTextContent('Refresh failed, showing the last known status.')
    expect(banner).toHaveTextContent('The server could not be reached.')
    expect(screen.getByText('Ready')).toBeInTheDocument()
  })

  it('asks again from Retry on the banner, and drops the banner once the status is back', async () => {
    // Arrange
    vi.mocked(healthApi.ready).mockResolvedValueOnce(healthy)
    const { client } = renderPage()
    const user = userEvent.setup()
    await screen.findByText('Ready')
    vi.mocked(healthApi.ready).mockRejectedValueOnce(new AxiosError('Network Error', 'ERR_NETWORK'))
    await client.refetchQueries()
    await screen.findByRole('alert')
    vi.mocked(healthApi.ready).mockResolvedValueOnce(unhealthy)

    // Act
    await user.click(screen.getByRole('button', { name: 'Retry' }))

    // Assert
    expect(await screen.findByText('Not ready')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(healthApi.ready).toHaveBeenCalledTimes(3)
  })
})
