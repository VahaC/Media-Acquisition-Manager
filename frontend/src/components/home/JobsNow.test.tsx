import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { JobsNow } from '@/components/home/JobsNow'
import { downloadsApi } from '@/lib/downloads-api'
import type { CurrentUser, DownloadJob, DownloadJobList, DownloadJobsQuery } from '@/lib/types'
import { apiError } from '@/test/api-error'
import { member, owner, resetAuthStore, signInAs } from '@/test/auth-session'
import { downloadedJob, downloadingJob, jobOf, jobsPage } from '@/test/downloads'
import { replacementOf } from '@/test/replacements'

vi.mock('@/lib/downloads-api')

const quarantinedJob: DownloadJob = { ...downloadedJob, replacement: replacementOf({ state: 'Quarantined', quarantinedCopyCount: 1 }) }
const unlinkedJob = jobOf({ id: 'd0b10000-0000-4000-8000-000000000003', releaseTitle: 'Heat (1995)', status: 'NeedsLinking' })
const checkedJob: DownloadJob = { ...downloadedJob, replacement: replacementOf({ state: 'Inspecting' }) }

/** The list as the server answers it: each view's jobs, and both views' totals whatever was asked. */
function answer(query: DownloadJobsQuery, { needsYou, inProgress }: Jobs, totals: Partial<Record<'needsYou' | 'inProgress', number>> = {}): DownloadJobList {
  const needsYouCount = totals.needsYou ?? needsYou.length
  const inProgressCount = totals.inProgress ?? inProgress.length
  const [items, total] = query.view === 'NeedsYou' ? [needsYou, needsYouCount]
    : query.view === 'InProgress' ? [inProgress, inProgressCount]
      : [[...needsYou, ...inProgress], needsYouCount + inProgressCount]
  return jobsPage(query, items.slice(0, query.pageSize), total, { needsYouCount, inProgressCount })
}

interface Jobs {
  needsYou: DownloadJob[]
  inProgress: DownloadJob[]
}

function serve(jobs: Partial<Jobs>, totals?: Parameters<typeof answer>[2]) {
  vi.mocked(downloadsApi.list).mockImplementation(async (query) => answer(query, { needsYou: [], inProgress: [], ...jobs }, totals))
}

function renderJobs(user: CurrentUser = owner) {
  signInAs(user)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <JobsNow />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { client, user: userEvent.setup() }
}

const isFor = (view: DownloadJobsQuery['view']) => ([query]: [DownloadJobsQuery]) => query.view === view

describe('JobsNow', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
    resetAuthStore()
  })

  it('names the first jobs that wait for the user, each leading to its job, with how many there are and the way to all', async () => {
    // Arrange
    serve({ needsYou: [quarantinedJob, unlinkedJob] }, { needsYou: 5 })

    // Act
    renderJobs()

    // Assert
    const card = await screen.findByRole('region', { name: 'Needs you (5)' })
    expect(within(card).getByRole('link', { name: quarantinedJob.releaseTitle })).toHaveAttribute('href', `/jobs/${quarantinedJob.id}`)
    expect(within(card).getByRole('link', { name: 'Heat (1995)' })).toHaveAttribute('href', `/jobs/${unlinkedJob.id}`)
    expect(within(card).getByText('1 old copy in the quarantine')).toBeInTheDocument()
    expect(within(card).getByText('Needs linking')).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: 'All jobs that need you' })).toHaveAttribute('href', '/jobs?tab=NeedsYou')
    expect(downloadsApi.list).toHaveBeenCalledWith({ view: 'NeedsYou', page: 1, pageSize: 3 })
  })

  it('shows how far the jobs in progress have got, a finished download by its replacement', async () => {
    // Arrange
    serve({ inProgress: [downloadingJob, checkedJob] })

    // Act
    renderJobs()

    // Assert
    const card = await screen.findByRole('region', { name: 'In progress (2)' })
    expect(within(card).getByRole('progressbar', { name: 'Download progress' })).toHaveValue(0.4567)
    expect(within(card).getByText('Checking the new files')).toBeInTheDocument()
    expect(within(card).queryByText('Downloaded')).not.toBeInTheDocument()
    expect(within(card).getByRole('link', { name: 'All jobs in progress' })).toHaveAttribute('href', '/jobs?tab=InProgress')
    expect(screen.getByText('No job needs you.')).toBeInTheDocument()
  })

  it('says in one line that nothing waits and nothing runs, with no card', async () => {
    // Arrange
    serve({})

    // Act
    renderJobs(member)

    // Assert
    expect(await screen.findByText('No job needs you, and none is in progress.')).toBeInTheDocument()
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument()
  })

  it('keeps the other list when one fails, and asks for the failed one alone on Try again', async () => {
    // Arrange
    vi.mocked(downloadsApi.list).mockImplementation(async (query) => {
      if (query.view === 'NeedsYou') throw apiError(500, 'The server hit an unexpected error.')
      return answer(query, { needsYou: [unlinkedJob], inProgress: [downloadedJob] })
    })
    const { user } = renderJobs()
    expect(await screen.findByRole('region', { name: 'In progress (1)' })).toBeInTheDocument()
    const state = await screen.findByRole('alert')
    expect(state).toHaveTextContent('Could not load the jobs that need you.')
    expect(state).toHaveTextContent('The server hit an unexpected error.')
    serve({ needsYou: [unlinkedJob], inProgress: [downloadedJob] })
    vi.mocked(downloadsApi.list).mockClear()

    // Act
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    // Assert
    expect(await screen.findByRole('region', { name: 'Needs you (1)' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(vi.mocked(downloadsApi.list).mock.calls.every(isFor('NeedsYou'))).toBe(true)
  })

  it('keeps the last loaded jobs under a banner when a refresh fails', async () => {
    // Arrange
    serve({ needsYou: [unlinkedJob] })
    const { client } = renderJobs()
    await screen.findByRole('region', { name: 'Needs you (1)' })
    vi.mocked(downloadsApi.list).mockImplementation(async (query) => {
      if (query.view === 'NeedsYou') throw apiError(500)
      return answer(query, { needsYou: [unlinkedJob], inProgress: [] })
    })

    // Act
    await client.refetchQueries()

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent('Refresh failed, showing the last loaded jobs.')
    expect(screen.getByRole('link', { name: 'Heat (1995)' })).toBeInTheDocument()
  })

  it('shows a job that stops for the user as soon as the list in progress brings the news', async () => {
    // Arrange
    vi.useFakeTimers({ shouldAdvanceTime: true })
    serve({ inProgress: [downloadingJob] })
    renderJobs()
    await screen.findByRole('region', { name: 'In progress (1)' })
    await screen.findByText('No job needs you.')
    serve({ needsYou: [{ ...downloadingJob, status: 'NeedsLinking' }] })

    // Act
    await vi.advanceTimersByTimeAsync(2_000)

    // Assert
    expect(await screen.findByRole('region', { name: 'Needs you (1)' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /In progress/ })).not.toBeInTheDocument()
  })

  it('asks the lists again only when the counts have moved', async () => {
    // Arrange
    vi.useFakeTimers({ shouldAdvanceTime: true })
    serve({ needsYou: [unlinkedJob] })
    renderJobs()
    await screen.findByRole('region', { name: 'Needs you (1)' })
    vi.mocked(downloadsApi.list).mockClear()

    // Act
    await vi.advanceTimersByTimeAsync(30_000)
    const asked = vi.mocked(downloadsApi.list).mock.calls.length
    serve({ needsYou: [unlinkedJob, quarantinedJob] })
    await vi.advanceTimersByTimeAsync(30_000)

    // Assert
    expect(asked).toBe(1)
    expect(await screen.findByRole('region', { name: 'Needs you (2)' })).toBeInTheDocument()
    await waitFor(() => expect(vi.mocked(downloadsApi.list).mock.calls.filter(isFor('NeedsYou'))).toHaveLength(1))
  })
})
