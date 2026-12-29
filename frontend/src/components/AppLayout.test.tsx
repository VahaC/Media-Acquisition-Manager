import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AppLayout } from '@/components/AppLayout'
import { useConnectionStore } from '@/lib/connection-store'
import { downloadsApi } from '@/lib/downloads-api'
import { healthApi } from '@/lib/health-api'
import { profileApi } from '@/lib/profile-api'
import { qk } from '@/lib/queries'
import type { DownloadJobList, HealthReport, RecommendationSettings } from '@/lib/types'
import { apiError } from '@/test/api-error'
import { member, owner, resetAuthStore, signInAs } from '@/test/auth-session'
import { resetConnectionStore } from '@/test/connection'
import { jobsPage } from '@/test/downloads'
import { allTabsOff, allTabsOn } from '@/test/recommendations'

vi.mock('@/lib/downloads-api')
vi.mock('@/lib/health-api')
vi.mock('@/lib/profile-api')

function CrashingPage(): never {
  throw new Error('boom')
}

/** The server's answer to the header's count: `needsYou` of the user's jobs wait for them. */
function jobsWaiting(needsYou: number) {
  vi.mocked(downloadsApi.list).mockImplementation(async (query) =>
    jobsPage(query, [], 0, { needsYouCount: needsYou, inProgressCount: 4 }))
}

/** The home link: the logo, then the app name over the version. */
const brandName = `Media Acquisition Manager v${__APP_VERSION__}`

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route index element={<p>Home content</p>} />
            <Route path="search" element={<p>Search content</p>} />
            <Route path="library" element={<p>Library content</p>} />
            <Route path="library/tmdb" element={<p>TMDb content</p>} />
            <Route path="library/duplicates" element={<p>Duplicates content</p>} />
            <Route path="recommendations" element={<p>Recommendations content</p>} />
            <Route path="jobs" element={<p>Jobs content</p>} />
            <Route path="crash" element={<CrashingPage />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return client
}

describe('AppLayout', () => {
  beforeEach(() => {
    resetAuthStore()
    vi.mocked(profileApi.recommendationSettings).mockResolvedValue(allTabsOn)
    jobsWaiting(0)
    // React reports every caught render error to the console; the boundary adds its own line.
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.mocked(downloadsApi.list).mockReset()
    resetConnectionStore()
    document.documentElement.scrollTop = 0
  })

  it('shows a crashed page\'s fallback inside the content column, under the header', () => {
    // Arrange
    const path = '/crash'

    // Act
    renderAt(path)

    // Assert
    expect(within(screen.getByRole('main')).getByRole('heading', { name: 'Something went wrong' }))
      .toBeInTheDocument()
    expect(screen.getByRole('banner')).toContainElement(
      screen.getByRole('link', { name: brandName }),
    )
  })

  it('leaves the crashed page through the header link', async () => {
    // Arrange
    const user = userEvent.setup()
    renderAt('/crash')

    // Act
    await user.click(screen.getByRole('link', { name: brandName }))

    // Assert
    expect(screen.getByText('Home content')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Something went wrong' })).not.toBeInTheDocument()
  })

  it('names the app and the version running in its home link, before anyone is signed in too', () => {
    // Arrange
    const path = '/'

    // Act
    renderAt(path)

    // Assert
    const brand = within(screen.getByRole('banner')).getByRole('link', { name: brandName })
    expect(brand).toHaveAttribute('href', '/')
    expect(brand).toHaveAttribute('title', 'The version you are running')
    expect(within(brand).getByText(`v${__APP_VERSION__}`)).toBeInTheDocument()
  })

  it('shows the user menu in the header once someone is signed in', () => {
    // Arrange
    signInAs(owner)

    // Act
    renderAt('/')

    // Assert
    expect(within(screen.getByRole('banner')).getByRole('button', { name: 'Signed in as vasyl' }))
      .toBeInTheDocument()
  })

  it.each([
    ['the installation owner', owner, ['Library', 'TMDb', 'Duplicates', 'Recommendations', 'Jobs']],
    ['any other user', member, ['Library', 'Duplicates', 'Recommendations', 'Jobs']],
  ])('links to the Library, Duplicates, Recommendations, then Jobs in the header for %s, with the TMDb page after the Library for the owner only, and opens the Library from there', async (_, signedIn, labels) => {
    // Arrange
    signInAs(signedIn)
    const user = userEvent.setup()
    renderAt('/')
    const nav = within(screen.getByRole('banner')).getByRole('navigation', { name: 'Main' })

    // Act
    await user.click(within(nav).getByRole('link', { name: 'Library' }))

    // Assert
    expect(within(nav).getAllByRole('link').map((link) => link.textContent)).toEqual(labels)
    expect(within(nav).getByRole('link', { name: 'Library' })).toHaveAttribute('href', '/library')
    expect(screen.getByText('Library content')).toBeInTheDocument()
  })

  it('opens the TMDb page from its header link for the installation owner, and marks it, not the Library, as the page on screen', async () => {
    // Arrange
    signInAs(owner)
    const user = userEvent.setup()
    renderAt('/')
    const nav = within(screen.getByRole('banner')).getByRole('navigation', { name: 'Main' })

    // Act
    await user.click(within(nav).getByRole('link', { name: 'TMDb' }))

    // Assert
    expect(within(nav).getByRole('link', { name: 'TMDb' })).toHaveAttribute('href', '/library/tmdb')
    expect(within(nav).getByRole('link', { name: 'TMDb' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'Library' })).not.toHaveAttribute('aria-current')
    expect(screen.getByText('TMDb content')).toBeInTheDocument()
  })

  it.each([
    ['the installation owner', owner],
    ['any other user', member],
  ])('opens Duplicates from its header link for %s, and marks it, not the Library, as the page on screen', async (_, signedIn) => {
    // Arrange
    signInAs(signedIn)
    const user = userEvent.setup()
    renderAt('/')
    const nav = within(screen.getByRole('banner')).getByRole('navigation', { name: 'Main' })

    // Act
    await user.click(within(nav).getByRole('link', { name: 'Duplicates' }))

    // Assert
    expect(within(nav).getByRole('link', { name: 'Duplicates' })).toHaveAttribute('href', '/library/duplicates')
    expect(within(nav).getByRole('link', { name: 'Duplicates' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'Library' })).not.toHaveAttribute('aria-current')
    expect(screen.getByText('Duplicates content')).toBeInTheDocument()
  })

  it.each([
    ['the installation owner', owner],
    ['any other user', member],
  ])('opens Search from the search field in the header for %s, which takes the place of a Search link', async (_, signedIn) => {
    // Arrange
    signInAs(signedIn)
    const user = userEvent.setup()
    renderAt('/')
    const banner = screen.getByRole('banner')

    // Act
    await user.type(within(banner).getByRole('searchbox', { name: 'Search for a movie or a series' }), 'Aliens{Enter}')

    // Assert
    expect(screen.getByText('Search content')).toBeInTheDocument()
    expect(within(banner).getByRole('search')).toBeInTheDocument()
    expect(within(banner).queryByRole('link', { name: 'Search' })).not.toBeInTheDocument()
  })

  it.each([
    ['the installation owner', owner],
    ['any other user', member],
  ])('opens Jobs from its header link for %s', async (_, signedIn) => {
    // Arrange
    signInAs(signedIn)
    const user = userEvent.setup()
    renderAt('/')
    const nav = within(screen.getByRole('banner')).getByRole('navigation', { name: 'Main' })

    // Act
    await user.click(within(nav).getByRole('link', { name: 'Jobs' }))

    // Assert
    expect(within(nav).getByRole('link', { name: 'Jobs' })).toHaveAttribute('href', '/jobs')
    expect(within(nav).getByRole('link', { name: 'Jobs' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByText('Jobs content')).toBeInTheDocument()
  })

  it.each([
    ['the installation owner', owner],
    ['any other user', member],
  ])('opens Recommendations from its header link for %s', async (_, signedIn) => {
    // Arrange
    signInAs(signedIn)
    const user = userEvent.setup()
    renderAt('/')
    const nav = within(screen.getByRole('banner')).getByRole('navigation', { name: 'Main' })

    // Act
    await user.click(within(nav).getByRole('link', { name: 'Recommendations' }))

    // Assert
    expect(within(nav).getByRole('link', { name: 'Recommendations' })).toHaveAttribute('href', '/recommendations')
    expect(screen.getByText('Recommendations content')).toBeInTheDocument()
  })

  it('takes Recommendations out of the header once the user\'s settings have every tab off', async () => {
    // Arrange
    vi.mocked(profileApi.recommendationSettings).mockResolvedValue(allTabsOff)
    signInAs(member)

    // Act
    renderAt('/')

    // Assert
    const nav = within(screen.getByRole('banner')).getByRole('navigation', { name: 'Main' })
    await vi.waitFor(() => expect(within(nav).queryByRole('link', { name: 'Recommendations' })).not.toBeInTheDocument())
    expect(within(nav).getAllByRole('link').map((link) => link.textContent)).toEqual(['Library', 'Duplicates', 'Jobs'])
    expect(profileApi.recommendationSettings).toHaveBeenCalledOnce()
  })

  it('keeps Recommendations in the header while one tab is on', async () => {
    // Arrange
    vi.mocked(profileApi.recommendationSettings).mockResolvedValue({ ...allTabsOff, documentaries: true })
    signInAs(member)

    // Act
    const client = renderAt('/')

    // Assert
    await vi.waitFor(() => expect(client.getQueryState(qk.profile.recommendations)?.status).toBe('success'))
    expect(screen.getByRole('link', { name: 'Recommendations' })).toBeInTheDocument()
  })

  it.each<[string, () => void, 'pending' | 'error']>([
    ['while the settings load', () => vi.mocked(profileApi.recommendationSettings).mockReturnValue(new Promise<RecommendationSettings>(() => {})), 'pending'],
    ['when the settings cannot be read', () => vi.mocked(profileApi.recommendationSettings).mockRejectedValue(apiError(500, 'The database is unavailable.')), 'error'],
  ])('keeps Recommendations in the header %s, as a failed read must not hide a feature', async (_, arrange, expected) => {
    // Arrange
    arrange()
    signInAs(member)

    // Act
    const client = renderAt('/')

    // Assert
    await vi.waitFor(() => expect(client.getQueryState(qk.profile.recommendations)?.status).toBe(expected))
    expect(screen.getByRole('link', { name: 'Recommendations' })).toBeInTheDocument()
  })

  it('asks for no settings before anyone is signed in', () => {
    // Arrange
    const path = '/'

    // Act
    renderAt(path)

    // Assert
    expect(profileApi.recommendationSettings).not.toHaveBeenCalled()
  })

  it('gives every header link its label as a title, which names it once a phone shows the icon alone', () => {
    // Arrange
    signInAs(member)

    // Act
    renderAt('/')

    // Assert
    const nav = within(screen.getByRole('banner')).getByRole('navigation', { name: 'Main' })
    expect(within(nav).getAllByRole('link').map((link) => link.getAttribute('title'))).toEqual(['Library', 'Duplicates', 'Recommendations', 'Jobs'])
  })

  it.each<[string, number, string, string]>([
    ['one job', 1, 'Jobs, 1 needs you', '1'],
    ['several jobs', 12, 'Jobs, 12 need you', '12'],
    ['more jobs than the badge has room for', 120, 'Jobs, 120 need you', '99+'],
  ])('counts %s waiting for the user on the Jobs link, in its name and title too', async (_, count, name, badge) => {
    // Arrange
    jobsWaiting(count)
    signInAs(member)

    // Act
    renderAt('/')

    // Assert
    const link = await screen.findByRole('link', { name })
    expect(link).toHaveAttribute('title', name)
    expect(link).toHaveAttribute('href', '/jobs')
    expect(within(link).getByText(badge)).toHaveClass('app-nav-count')
    expect(document.querySelectorAll('.app-nav-count')).toHaveLength(1)
  })

  it.each<[string, () => void, 'success' | 'pending' | 'error']>([
    ['when no job waits', () => jobsWaiting(0), 'success'],
    ['while the count loads', () => vi.mocked(downloadsApi.list).mockReturnValue(new Promise<DownloadJobList>(() => {})), 'pending'],
    ['when the count cannot be read', () => vi.mocked(downloadsApi.list).mockRejectedValue(apiError(500, 'The database is unavailable.')), 'error'],
  ])('shows no count on the Jobs link %s', async (_, arrange, expected) => {
    // Arrange
    arrange()
    signInAs(member)

    // Act
    const client = renderAt('/')

    // Assert
    await vi.waitFor(() => expect(client.getQueryState(qk.downloads.jobs.counts)?.status).toBe(expected))
    expect(screen.getByRole('link', { name: 'Jobs' })).toHaveAttribute('title', 'Jobs')
    expect(document.querySelector('.app-nav-count')).not.toBeInTheDocument()
  })

  it('takes the count off the Jobs link once a refresh of it fails', async () => {
    // Arrange
    jobsWaiting(2)
    signInAs(member)
    const client = renderAt('/')
    await screen.findByRole('link', { name: 'Jobs, 2 need you' })
    vi.mocked(downloadsApi.list).mockRejectedValue(apiError(500, 'The database is unavailable.'))

    // Act
    await client.refetchQueries({ queryKey: qk.downloads.jobs.counts })

    // Assert
    expect(await screen.findByRole('link', { name: 'Jobs' })).toBeInTheDocument()
    expect(document.querySelector('.app-nav-count')).not.toBeInTheDocument()
  })

  it('counts no jobs before anyone is signed in', () => {
    // Arrange
    const path = '/'

    // Act
    renderAt(path)

    // Assert
    expect(downloadsApi.list).not.toHaveBeenCalled()
  })

  it.each([
    ['another page', '/library/duplicates'],
    ['the page already on screen', '/library'],
    ['the page already on screen, filtered', '/library?search=Aliens'],
  ])('shows a page from its top when its header link is pressed on %s', async (_, path) => {
    // Arrange
    signInAs(member)
    const user = userEvent.setup()
    renderAt(path)
    document.documentElement.scrollTop = 1000

    // Act
    await user.click(screen.getByRole('link', { name: 'Library' }))

    // Assert
    expect(screen.getByText('Library content')).toBeInTheDocument()
    expect(document.documentElement.scrollTop).toBe(0)
  })

  it.each([
    ['the home link', () => userEvent.click(screen.getByRole('link', { name: brandName })), '/'],
    ['a search from the header', () => userEvent.type(screen.getByRole('searchbox'), 'Aliens{Enter}'), '/search'],
  ])('brings the page already on screen back to its top by %s too', async (_, press, path) => {
    // Arrange
    signInAs(member)
    renderAt(path)
    document.documentElement.scrollTop = 1000

    // Act
    await press()

    // Assert
    expect(document.documentElement.scrollTop).toBe(0)
  })

  it('marks the header link of the page on screen', () => {
    // Arrange
    signInAs(member)

    // Act
    renderAt('/library')

    // Assert
    expect(screen.getByRole('link', { name: 'Library' })).toHaveAttribute('aria-current', 'page')
  })

  it('has no search field, user menu or links before anyone is signed in', () => {
    // Arrange
    const path = '/'

    // Act
    renderAt(path)

    // Assert
    expect(within(screen.getByRole('banner')).queryByRole('search')).not.toBeInTheDocument()
    expect(within(screen.getByRole('banner')).queryByRole('button')).not.toBeInTheDocument()
    expect(within(screen.getByRole('banner')).queryByRole('navigation')).not.toBeInTheDocument()
    expect(screen.getByText('Home content')).toBeInTheDocument()
  })

  it('shows the offline strip right under the header, outside the page, while the server cannot be reached', () => {
    // Arrange — the strip's probe stays unanswered.
    vi.mocked(healthApi.live).mockReturnValue(new Promise<HealthReport>(() => {}))
    signInAs(member)
    useConnectionStore.setState({ unreachable: true })

    // Act
    renderAt('/')

    // Assert
    const strip = screen.getByRole('alert')
    expect(strip).toHaveTextContent('The server could not be reached.')
    expect(screen.getByRole('banner').nextElementSibling).toBe(strip)
    expect(screen.getByRole('main')).not.toContainElement(strip)
    expect(screen.getByText('Home content')).toBeInTheDocument()
  })
})
