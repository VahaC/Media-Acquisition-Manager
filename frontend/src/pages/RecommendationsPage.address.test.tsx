import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { downloadsApi } from '@/lib/downloads-api'
import { profileApi } from '@/lib/profile-api'
import { recommendationsApi } from '@/lib/recommendations-api'
import { searchApi } from '@/lib/search-api'
import type { RecommendationsQuery } from '@/lib/types'
import { RecommendationsPage } from '@/pages/RecommendationsPage'
import { apiError } from '@/test/api-error'
import { member, signInAs } from '@/test/auth-session'
import { allTabsOn, documentaryFacets, firstQueryOf, guardians, listOf, runOf } from '@/test/recommendations'
import { releasesPage, searchId, searchOf, tolokaRemux } from '@/test/search'

vi.mock('@/lib/recommendations-api')
vi.mock('@/lib/profile-api')
vi.mock('@/lib/search-api')
vi.mock('@/lib/downloads-api')

// The filters and the page of a tab in the page's address, beside the tab and the order: leaving the page
// and coming Back, or F5, brings the same list back. They were in the page's state, so looking at another
// page lost them. What the filters ask the server for is in RecommendationsPage.filters.test.tsx, the
// Releases dialog that shares the address in RecommendationsPage.releases.test.tsx.

/** The search part of the address the app is at. */
function LocationProbe() {
  return <output data-testid="location">{useLocation().search}</output>
}

const addressSearch = () => screen.getByTestId('location').textContent

/** Another page of the app, with the browser's Back. */
function LibraryPage() {
  const navigate = useNavigate()
  return <button type="button" onClick={() => void navigate(-1)}>Back</button>
}

/** The query of the last request for a list. */
const lastQuery = () => vi.mocked(recommendationsApi.list).mock.lastCall?.[0]

type Entry = string | { pathname: string; search: string; state: unknown }

/** The page with the history `entries`, the last one open. */
function renderPage(...entries: Entry[]) {
  signInAs(member)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
        <Link to="/library">Library</Link>
        <Routes>
          <Route path="/recommendations" element={<RecommendationsPage />} />
          <Route path="/library" element={<LibraryPage />} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { user: userEvent.setup() }
}

/** Sixty works, whatever the filters, offering every filter there is. */
const sixty = (query: RecommendationsQuery) =>
  Promise.resolve(listOf(query, [guardians], { totalCount: 60, facets: documentaryFacets }))

const card = () => screen.findByRole('heading', { level: 2, name: guardians.title })

describe('RecommendationsPage address', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    localStorage.clear()
    vi.mocked(profileApi.recommendationSettings).mockResolvedValue(allTabsOn)
    vi.mocked(recommendationsApi.list).mockImplementation(sixty)
    vi.mocked(recommendationsApi.latestRun).mockResolvedValue(runOf())
    vi.mocked(recommendationsApi.poster).mockRejectedValue(apiError(404))
  })

  it('returns to the same filters, order and page after another page and Back', async () => {
    // Arrange
    const { user } = renderPage('/recommendations?tab=Documentaries&sort=Votes')
    await card()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Films or series' }), 'Series (1)')
    await user.click(screen.getByRole('checkbox', { name: 'Available only' }))
    await screen.findByText('1–25 of 60')
    await user.click(screen.getByRole('button', { name: 'Next page' }))
    await screen.findByText('26–50 of 60')
    const left = addressSearch()
    await user.click(screen.getByRole('link', { name: 'Library' }))

    // Act
    await user.click(screen.getByRole('button', { name: 'Back' }))

    // Assert
    expect(left).toBe('?tab=Documentaries&sort=Votes&kind=Series&available=true&page=2')
    expect(addressSearch()).toBe(left)
    expect(await screen.findByText('26–50 of 60')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Films or series' })).toHaveValue('Series')
    expect(screen.getByRole('checkbox', { name: 'Available only' })).toBeChecked()
    expect(lastQuery()).toEqual({ ...firstQueryOf('Documentaries'), sort: 'Votes', kind: 'Series', available: true, page: 2 })
  })

  it('opens with every filter and the page its address names, as after F5, in one request', async () => {
    // Arrange
    const path = '/recommendations?tab=Documentaries&reason=Director&genre=18&decade=2010&kind=Movie&available=true&page=3'

    // Act
    renderPage(path)

    // Assert
    await card()
    expect(vi.mocked(recommendationsApi.list).mock.calls.map(([query]) => query)).toEqual([
      { ...firstQueryOf('Documentaries'), reason: 'Director', genreId: 18, decade: 2010, kind: 'Movie', available: true, page: 3 },
    ])
  })

  it('shows the first tab afresh when the address names one switched off since, its filters and page with it', async () => {
    // Arrange
    vi.mocked(profileApi.recommendationSettings).mockResolvedValue({ ...allTabsOn, series: false })

    // Act
    renderPage('/recommendations?tab=Series&sort=Votes&reason=MissingSeasons&genre=18&page=3')

    // Assert
    await card()
    await waitFor(() => expect(addressSearch()).toBe('?sort=Votes'))
    expect(vi.mocked(recommendationsApi.list).mock.calls.map(([query]) => query)).toEqual([{ ...firstQueryOf('Movies'), sort: 'Votes' }])
  })

  it('takes the filters and the page out of the address on another tab, and keeps the order', async () => {
    // Arrange
    const { user } = renderPage('/recommendations?tab=Movies&sort=Rating&reason=Director&available=true&page=2')
    await card()

    // Act
    await user.click(screen.getByRole('tab', { name: 'Series' }))

    // Assert
    expect(addressSearch()).toBe('?tab=Series&sort=Rating')
    await vi.waitFor(() => expect(lastQuery()).toEqual({ ...firstQueryOf('Series'), sort: 'Rating' }))
  })

  it('opens the whole tab for filters it doesn\'t know, rather than the server\'s refusal', async () => {
    // Arrange
    const path = '/recommendations?tab=Movies&reason=Mood&genre=drama&decade=1994&available=maybe&page=last'

    // Act
    renderPage(path)

    // Assert
    await card()
    expect(vi.mocked(recommendationsApi.list).mock.calls.map(([query]) => query)).toEqual([firstQueryOf('Movies')])
    expect(screen.getByRole('checkbox', { name: 'Available only' })).not.toBeChecked()
  })

  it('leaves the order in the address when the filters are cleared', async () => {
    // Arrange
    vi.mocked(recommendationsApi.list).mockImplementation(async (query) => listOf(query, query.decade === undefined ? [guardians] : []))
    const { user } = renderPage('/recommendations?tab=Movies&sort=Rating&decade=1950&page=2')

    // Act
    await user.click(await screen.findByRole('button', { name: 'Clear filters' }))

    // Assert
    await card()
    expect(addressSearch()).toBe('?tab=Movies&sort=Rating')
  })

  it('says Loading… for a page past the last one, and moves to the last', async () => {
    // Arrange
    let answerLastPage = () => {}
    const lastPage = new Promise<void>((resolve) => { answerLastPage = resolve })
    vi.mocked(recommendationsApi.list).mockImplementation(async (query) => {
      if (query.page === 2) await lastPage
      return listOf(query, query.page === 2 ? [guardians] : [], { totalCount: 30 })
    })
    renderPage('/recommendations?tab=Movies&page=9')
    await waitFor(() => expect(addressSearch()).toBe('?tab=Movies&page=2'))

    // Act
    const loading = within(screen.getByRole('tabpanel')).getByText('Loading…')
    answerLastPage()

    // Assert
    expect(await card()).toBeInTheDocument()
    expect(loading).not.toBeInTheDocument()
  })

  it('leaves a page past the last one alone under the Releases dialog, whose entry knows the way back, and moves once it closes', async () => {
    // Arrange: F5 with the dialog open, over a list that has lost its later pages meanwhile.
    vi.mocked(downloadsApi.options).mockRejectedValue(apiError(503))
    vi.mocked(searchApi.get).mockImplementation(async (id) => searchOf({ id }))
    vi.mocked(searchApi.releases).mockImplementation(async (_, query) => releasesPage(query, [tolokaRemux]))
    vi.mocked(recommendationsApi.list).mockImplementation(async (query) => listOf(query, query.page === 1 ? [guardians] : [], { totalCount: 1 }))
    const { user } = renderPage(
      '/library',
      '/recommendations?tab=Movies&page=4',
      { pathname: '/recommendations', search: `?tab=Movies&page=4&id=${searchId}`, state: { releasesSteps: 1 } },
    )
    const dialog = await screen.findByRole('dialog', { name: 'Releases' })
    await within(dialog).findByRole('heading', { level: 3, name: tolokaRemux.title })
    await waitFor(() => expect(recommendationsApi.list).toHaveBeenCalled())
    await act(async () => {})
    const under = addressSearch()

    // Act
    await user.keyboard('{Escape}')

    // Assert: one entry back, at the list, and from there to its last page.
    expect(under).toBe(`?tab=Movies&page=4&id=${searchId}`)
    await waitFor(() => expect(addressSearch()).toBe('?tab=Movies'))
    expect(await card()).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
