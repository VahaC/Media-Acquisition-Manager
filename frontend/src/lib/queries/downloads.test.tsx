import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { downloadsApi } from '@/lib/downloads-api'
import { qk, useDownloadJobs, useJobActionsPending, useJobCounts, useSettleDownload } from '@/lib/queries'
import type { DownloadJob, DownloadJobList, DownloadJobsQuery } from '@/lib/types'
import { apiError } from '@/test/api-error'
import { downloadingJob, failedJob, jobsPage } from '@/test/downloads'

vi.mock('@/lib/downloads-api')

// The header's count of the jobs that wait for the user has a slow timer of its own, and every page of the list a
// screen loads carries the same count, so a loaded page brings the header up to date. A failed job's Move to Finished
// holds its row's other actions while it is on its way, as Cancel does.

/** The page a tab asks for, and the one after it. */
const firstPage: DownloadJobsQuery = { page: 1, pageSize: 25 }
const secondPage: DownloadJobsQuery = { page: 2, pageSize: 25 }

/** The header's own request: the shortest page. */
const asksForCounts = (query: DownloadJobsQuery) => query.pageSize === 1

/** The server's answer to `query`, with `needsYou` jobs waiting for the user. */
const answerOf = (query: DownloadJobsQuery, needsYou: number) =>
  jobsPage(query, [downloadingJob], 40, { needsYouCount: needsYou, inProgressCount: 1 })

/** The header's hook beside a page's, as they stand on the Jobs page. */
function renderCountsBesideList() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return {
    client,
    ...renderHook(
      ({ query }: { query: DownloadJobsQuery }) => ({ counts: useJobCounts(), list: useDownloadJobs(query) }),
      {
        initialProps: { query: firstPage },
        wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
      },
    ),
  }
}

describe('download hooks', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('useJobCounts', () => {
    it('takes the counts of each answer the list polls, before its own timer asks', async () => {
      // Arrange
      vi.useFakeTimers({ shouldAdvanceTime: true })
      vi.mocked(downloadsApi.list).mockImplementation(async (query) => answerOf(query, 0))
      const { result } = renderCountsBesideList()
      await waitFor(() => expect(result.current.counts.data).toEqual({ needsYouCount: 0, inProgressCount: 1 }))
      vi.mocked(downloadsApi.list).mockClear()
      vi.mocked(downloadsApi.list).mockImplementation(async (query) => answerOf(query, 1))

      // Act
      await act(() => vi.advanceTimersByTimeAsync(2_000))

      // Assert
      await waitFor(() => expect(result.current.counts.data).toEqual({ needsYouCount: 1, inProgressCount: 1 }))
      expect(vi.mocked(downloadsApi.list).mock.calls.map(([query]) => query)).toEqual([firstPage])
    })

    it('keeps its counts while the last page stands in for the next, and takes the next one\'s', async () => {
      // Arrange
      let answerSecondPage: (list: DownloadJobList) => void = () => {}
      vi.mocked(downloadsApi.list).mockImplementation((query) => query.page === 2
        ? new Promise((resolve) => { answerSecondPage = resolve })
        : Promise.resolve(answerOf(query, 1)))
      const { client, result, rerender } = renderCountsBesideList()
      await waitFor(() => expect(result.current.list.data?.needsYouCount).toBe(1))
      // The header learned of a third job since the first page came back.
      act(() => { client.setQueryData(qk.downloads.jobs.counts, { needsYouCount: 3, inProgressCount: 1 }) })

      // Act
      rerender({ query: secondPage })
      await waitFor(() => expect(result.current.list.isPlaceholderData).toBe(true))
      const whileStandingIn = client.getQueryData(qk.downloads.jobs.counts)
      act(() => answerSecondPage(answerOf(secondPage, 4)))

      // Assert
      await waitFor(() => expect(result.current.counts.data).toEqual({ needsYouCount: 4, inProgressCount: 1 }))
      expect(whileStandingIn).toEqual({ needsYouCount: 3, inProgressCount: 1 })
    })

    it('keeps its counts when a page of the list fails', async () => {
      // Arrange
      vi.mocked(downloadsApi.list).mockImplementation(async (query) => {
        if (asksForCounts(query)) return answerOf(query, 2)
        throw apiError(500, 'The database is unavailable.')
      })

      // Act
      const { result } = renderCountsBesideList()

      // Assert
      await waitFor(() => expect(result.current.list.isError).toBe(true))
      await waitFor(() => expect(result.current.counts.data).toEqual({ needsYouCount: 2, inProgressCount: 1 }))
    })

    it('ignores the answer of a request a newer one replaced', async () => {
      // Arrange
      const answers: ((list: DownloadJobList) => void)[] = []
      vi.mocked(downloadsApi.list).mockImplementation((query) => asksForCounts(query)
        ? new Promise(() => {})
        : new Promise((resolve) => { answers.push(resolve) }))
      const { client } = renderCountsBesideList()
      await waitFor(() => expect(answers).toHaveLength(1))
      await act(async () => answers[0](answerOf(firstPage, 0)))
      act(() => { void client.invalidateQueries({ queryKey: qk.downloads.jobs.list(firstPage) }) })
      await waitFor(() => expect(answers).toHaveLength(2))
      act(() => { void client.invalidateQueries({ queryKey: qk.downloads.jobs.list(firstPage) }) })
      await waitFor(() => expect(answers).toHaveLength(3))

      // Act
      await act(async () => answers[2](answerOf(firstPage, 5)))
      await act(async () => answers[1](answerOf(firstPage, 9)))

      // Assert
      expect(client.getQueryData(qk.downloads.jobs.counts)).toEqual({ needsYouCount: 5, inProgressCount: 1 })
    })
  })

  describe('useJobActionsPending', () => {
    it('holds the failed job\'s row, and no other, while its Move to Finished is on its way', async () => {
      // Arrange
      let answer: (job: DownloadJob) => void = () => {}
      vi.mocked(downloadsApi.settle).mockReturnValue(new Promise((resolve) => { answer = resolve }))
      const client = new QueryClient()
      const { result } = renderHook(() => ({
        settle: useSettleDownload(),
        row: useJobActionsPending(failedJob.id, null),
        otherRow: useJobActionsPending(downloadingJob.id, null),
      }), { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> })

      // Act
      act(() => result.current.settle.mutate(failedJob.id))
      await waitFor(() => expect(result.current.row).toBe(true))
      const otherRowMeanwhile = result.current.otherRow
      act(() => answer({ ...failedJob, failureSettledUtc: '2026-10-02T10:00:00Z' }))

      // Assert
      await waitFor(() => expect(result.current.row).toBe(false))
      expect(otherRowMeanwhile).toBe(false)
    })
  })
})
