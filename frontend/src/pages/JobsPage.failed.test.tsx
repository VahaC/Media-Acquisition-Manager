import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { ConfirmProvider } from '@/components/shared/ConfirmDialog'
import { downloadsApi } from '@/lib/downloads-api'
import { qk, useJobCounts } from '@/lib/queries'
import type { CurrentUser, DownloadJob, DownloadJobsQuery } from '@/lib/types'
import { JobsPage } from '@/pages/JobsPage'
import { apiError } from '@/test/api-error'
import { member, owner, signInAs } from '@/test/auth-session'
import { downloadedJob, failedJob, jobsPage } from '@/test/downloads'

vi.mock('@/lib/downloads-api')

// A download that failed waits under Needs you until its user moves it to Finished. Its row has the way on: a
// search for another release of the same work, and the move.

const settledJob: DownloadJob = { ...failedJob, failureSettledUtc: '2026-10-02T10:00:00Z' }

const asTitle = { selector: '.settings-name-text' }

const rowOf = (job: DownloadJob) => screen.getByText(job.releaseTitle, asTitle).closest('tr')!

/** The server sorts `failed` as it does: under Needs you until it is settled, then under Finished. */
function serve(failed: DownloadJob) {
  const settled = failed.failureSettledUtc !== null
  vi.mocked(downloadsApi.list).mockImplementation(async (query) => {
    const items = query.view === 'NeedsYou' ? (settled ? [] : [failed])
      : query.view === 'Finished' ? (settled ? [failed, downloadedJob] : [downloadedJob])
        : [failed, downloadedJob]
    return jobsPage(query, items, items.length, { needsYouCount: settled ? 0 : 1 })
  })
}

/** The server settles the job, and sorts it so from then on. */
function settling() {
  vi.mocked(downloadsApi.settle).mockImplementation(async () => {
    serve(settledJob)
    return settledJob
  })
}

/** The header's request for its count: the shortest page. */
const asksForCounts = (query: DownloadJobsQuery) => query.pageSize === 1

/**
 * As `settling`, with the header's count and the list, asked again once the job is settled, held until the test lets
 * each answer.
 */
function settlingWithAnswersHeld() {
  const answers: Record<'counts' | 'list', () => void> = { counts: () => {}, list: () => {} }
  vi.mocked(downloadsApi.settle).mockImplementation(async () => {
    vi.mocked(downloadsApi.list).mockImplementation((query) => new Promise((resolve) => {
      answers[asksForCounts(query) ? 'counts' : 'list'] = () => resolve(jobsPage(query, []))
    }))
    return settledJob
  })
  return answers
}

/** Lets `answer` arrive and the page show it: a query tells the page of its answer in a timer of its own. */
const arrive = (answer: () => void) => act(async () => {
  answer()
  await new Promise((resolve) => { setTimeout(resolve, 10) })
})

function SearchStub() {
  return <p>Search for {new URLSearchParams(useLocation().search).get('q')}</p>
}

/** The header's count of the jobs that wait for the user, asked for beside the page's list. */
function HeaderStub() {
  return <p>Header counts {useJobCounts().data?.needsYouCount}</p>
}

function renderPage(path: string, signedIn: CurrentUser = member) {
  return renderPageWithClient(path, signedIn).user
}

function renderPageWithClient(path: string, signedIn: CurrentUser = member) {
  signInAs(signedIn)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <ConfirmProvider>
          <HeaderStub />
          <Routes>
            <Route path="jobs" element={<JobsPage />} />
            <Route path="search" element={<SearchStub />} />
          </Routes>
        </ConfirmProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { client, user: userEvent.setup() }
}

describe('JobsPage failed downloads', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    localStorage.clear()
    serve(failedJob)
  })

  it.each<[string, CurrentUser]>([['a member', member], ['the owner', owner]])(
    'offers %s a search for another release, then the move to Finished, in words that stay on a phone', async (_, signedIn) => {
      // Arrange
      const path = '/jobs?tab=NeedsYou'

      // Act
      renderPage(path, signedIn)

      // Assert
      await screen.findByText(failedJob.releaseTitle, asTitle)
      const actions = rowOf(failedJob).querySelector('.settings-actions')!
      expect([...actions.children].map((action) => action.textContent)).toEqual(['Find another release', 'Move to Finished'])
      expect(actions).toHaveClass('jobs-actions')
      expect(within(rowOf(failedJob)).getByRole('link', { name: 'Find another release' })).toHaveAttribute('title', 'Search for “Dune (2021)”')
    })

  it('searches for the same work from Find another release', async () => {
    // Arrange
    const user = renderPage('/jobs?tab=NeedsYou')

    // Act
    await user.click(await screen.findByRole('link', { name: 'Find another release' }))

    // Assert
    expect(await screen.findByText('Search for Dune (2021)')).toBeInTheDocument()
  })

  it('takes the job off Needs you from Move to Finished, with its count, and keeps the focus on the page', async () => {
    // Arrange
    settling()
    const user = renderPage('/jobs?tab=NeedsYou')
    await screen.findByRole('tab', { name: 'Needs you (1)' })

    // Act
    await user.click(screen.getByRole('button', { name: 'Move to Finished' }))

    // Assert
    expect(downloadsApi.settle).toHaveBeenCalledExactlyOnceWith(failedJob.id)
    expect(await screen.findByText('Nothing waits for you: every job moves on by itself or has ended.')).toBeInTheDocument()
    expect(screen.queryByText(failedJob.releaseTitle, asTitle)).not.toBeInTheDocument()
    expect(screen.getByText('Header counts 0')).toBeInTheDocument()
    const panel = screen.getByRole('tabpanel', { name: 'Needs you' })
    await vi.waitFor(() => expect(panel).toHaveFocus())
  })

  it.each<['counts' | 'list', 'counts' | 'list']>([['list', 'counts'], ['counts', 'list']])(
    'keeps the focus on the page when the %s answers before the %s', async (first, last) => {
      // Arrange
      const answers = settlingWithAnswersHeld()
      const user = renderPage('/jobs?tab=NeedsYou')
      await user.click(await screen.findByRole('button', { name: 'Move to Finished' }))

      // Act
      await arrive(() => answers[first]())
      await arrive(() => answers[last]())

      // Assert
      expect(screen.getByRole('tabpanel', { name: 'Needs you' })).toHaveFocus()
      expect(screen.queryByText(failedJob.releaseTitle, asTitle)).not.toBeInTheDocument()
    })

  it('leaves the focus alone when the list changes later', async () => {
    // Arrange
    const answers = settlingWithAnswersHeld()
    const { client, user } = renderPageWithClient('/jobs?tab=NeedsYou')
    await user.click(await screen.findByRole('button', { name: 'Move to Finished' }))
    await arrive(() => answers.list())
    await arrive(() => answers.counts())
    const panel = screen.getByRole('tabpanel', { name: 'Needs you' })
    await vi.waitFor(() => expect(panel).toHaveFocus())
    act(() => panel.blur())
    serve(failedJob)

    // Act
    await act(() => client.invalidateQueries({ queryKey: qk.downloads.jobs.lists }))

    // Assert
    expect(await screen.findByText(failedJob.releaseTitle, asTitle)).toBeInTheDocument()
    expect(document.body).toHaveFocus()
  })

  it('still offers the search, and no move, on a failed job under Finished', async () => {
    // Arrange
    serve(settledJob)

    // Act
    renderPage('/jobs?tab=Finished')

    // Assert
    await screen.findByText(failedJob.releaseTitle, asTitle)
    const row = within(rowOf(failedJob))
    expect(row.getByText('Failed')).toBeInTheDocument()
    expect(row.getByRole('link', { name: 'Find another release' })).toBeInTheDocument()
    expect(row.queryByRole('button', { name: 'Move to Finished' })).not.toBeInTheDocument()
    expect(within(rowOf(downloadedJob)).queryByRole('link', { name: 'Find another release' })).not.toBeInTheDocument()
  })

  it('says Moving… while the move is on its way', async () => {
    // Arrange
    vi.mocked(downloadsApi.settle).mockReturnValue(new Promise(() => {}))
    const user = renderPage('/jobs?tab=NeedsYou')

    // Act
    await user.click(await screen.findByRole('button', { name: 'Move to Finished' }))

    // Assert
    expect(await screen.findByRole('button', { name: 'Moving…' })).toBeDisabled()
  })

  it('shows the server sentence above the rows when the move is refused', async () => {
    // Arrange
    vi.mocked(downloadsApi.settle).mockRejectedValue(
      apiError(409, 'This download didn\'t fail, so there\'s nothing to move to Finished.'))
    const user = renderPage('/jobs?tab=NeedsYou')

    // Act
    await user.click(await screen.findByRole('button', { name: 'Move to Finished' }))

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent('This download didn\'t fail, so there\'s nothing to move to Finished.')
    expect(screen.getByText(failedJob.releaseTitle, asTitle)).toBeInTheDocument()
  })
})
