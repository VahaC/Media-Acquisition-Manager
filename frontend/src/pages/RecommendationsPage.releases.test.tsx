import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { downloadsApi } from '@/lib/downloads-api'
import { profileApi } from '@/lib/profile-api'
import { recommendationsApi } from '@/lib/recommendations-api'
import { replacementsApi } from '@/lib/replacements-api'
import { searchApi } from '@/lib/search-api'
import type { Recommendation, SearchResponse } from '@/lib/types'
import { RecommendationsPage } from '@/pages/RecommendationsPage'
import { apiError } from '@/test/api-error'
import { owner, signInAs } from '@/test/auth-session'
import { localClient, optionsOf, overwriteOf } from '@/test/downloads'
import { allTabsOn, guardians, listOf, martian, runOf, yellowstone } from '@/test/recommendations'
import { optionsUnavailable } from '@/test/replacements'
import { aliensSearch, otherUhd, releasesPage, searchId, searchOf, tolokaRemux } from '@/test/search'

vi.mock('@/lib/recommendations-api')
vi.mock('@/lib/profile-api')
vi.mock('@/lib/search-api')
vi.mock('@/lib/downloads-api')
vi.mock('@/lib/replacements-api')

// A recommendation's Releases: the Search page's search and results in a dialog over the whole screen,
// kept in the address, and the list under it as it was once it closes. SearchPage.test.tsx has what the
// search itself does.

const narrowedId = '5ea4c000-0000-4000-8000-000000000002'
const LIST = '/recommendations?tab=Movies&sort=Rating'

/** The address the app is at, path and search. */
function AddressProbe() {
  const { pathname, search } = useLocation()
  return <output data-testid="address">{pathname + search}</output>
}

const address = () => screen.getByTestId('address').textContent

/** The browser's Back button. */
function BackButton() {
  const navigate = useNavigate()
  return <button type="button" onClick={() => void navigate(-1)}>Back</button>
}

/** Presses it. Not with userEvent: an open dialog hides the rest of the page and takes no click there. */
const goBack = () => screen.getByRole('button', { name: 'Back', hidden: true }).click()

/** The page with the history `entries`, the last one open. */
function renderPage(entries: string[] = ['/library', LIST], items: Recommendation[] = [guardians, martian, yellowstone]) {
  signInAs(owner)
  vi.mocked(recommendationsApi.list).mockImplementation(async (query) => listOf(query, items))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
        <Routes>
          <Route path="/recommendations" element={<RecommendationsPage />} />
          <Route path="/library" element={<p>The Library page</p>} />
        </Routes>
        <AddressProbe />
        <BackButton />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return userEvent.setup()
}

/** The Releases link of the card titled `title`, once the list has arrived. */
const releasesOf = async (title: string) =>
  within(await screen.findByRole('article', { name: title })).getByRole('link', { name: 'Releases' })

const dialog = () => screen.findByRole('dialog', { name: 'Releases' })
const noDialog = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

/** Opens the Releases of `item`, and returns the dialog once its search has answered. */
async function openReleases(user: ReturnType<typeof userEvent.setup>, item = guardians) {
  await user.click(await releasesOf(item.title))
  const opened = await dialog()
  await within(opened).findByRole('heading', { level: 3, name: tolokaRemux.title })
  return opened
}

/** Opens the form that narrows the search in the dialog. */
const openForm = (user: ReturnType<typeof userEvent.setup>, opened: HTMLElement) =>
  user.click(within(opened).getByRole('button', { name: 'Narrow' }))

describe('RecommendationsPage releases', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    localStorage.clear()
    vi.mocked(profileApi.recommendationSettings).mockResolvedValue(allTabsOn)
    vi.mocked(recommendationsApi.latestRun).mockResolvedValue(runOf())
    vi.mocked(recommendationsApi.poster).mockRejectedValue(apiError(404))
    vi.mocked(searchApi.create).mockResolvedValue(aliensSearch)
    vi.mocked(searchApi.get).mockImplementation(async (id) => searchOf({ id }))
    vi.mocked(searchApi.releases).mockImplementation(async (_, query) => releasesPage(query, [tolokaRemux]))
  })

  it.each([
    ['a film, narrowed by its TMDb id', guardians, { text: 'Guardians of the Galaxy Vol. 3', year: '2023', tmdbId: '447365' }],
    ['a show, narrowed by its own TMDb id', yellowstone, { text: 'Yellowstone', year: '2018', tmdbTvId: '73586' }],
  ])('searches for %s in a dialog, once, and keeps the list\'s tab and order in the address', async (_, item, expected) => {
    // Arrange
    const user = renderPage()

    // Act
    const opened = await openReleases(user, item)

    // Assert
    expect(searchApi.create).toHaveBeenCalledExactlyOnceWith(expected)
    expect(within(opened).getByRole('heading', { level: 1, name: 'Releases' })).toBeInTheDocument()
    expect(address()).toBe(`${LIST}&id=${searchId}`)
  })

  it('takes the focus itself on opening, not its first control', async () => {
    // Arrange
    const user = renderPage()

    // Act
    const opened = await openReleases(user)

    // Assert
    expect(opened).toHaveFocus()
  })

  it.each([
    ['Close below the results', (user: ReturnType<typeof userEvent.setup>, opened: HTMLElement) =>
      user.click(within(opened).getAllByRole('button', { name: 'Close' })[0])],
    ['the X', (user: ReturnType<typeof userEvent.setup>, opened: HTMLElement) =>
      user.click(within(opened).getAllByRole('button', { name: 'Close' })[1])],
    ['Escape', (user: ReturnType<typeof userEvent.setup>) => user.keyboard('{Escape}')],
    ['the browser\'s Back', () => act(() => goBack())],
  ])('returns to the list as it was on %s: its filter, its cards and the focus', async (_, leave) => {
    // Arrange
    const user = renderPage()
    await user.click(await screen.findByRole('checkbox', { name: 'Available only' }))
    await waitFor(() => expect(recommendationsApi.list).toHaveBeenCalledTimes(2))
    const opened = await openReleases(user)

    // Act
    await leave(user, opened)

    // Assert
    await noDialog()
    expect(address()).toBe(`${LIST}&available=true`)
    expect(screen.getByRole('checkbox', { name: 'Available only' })).toBeChecked()
    expect(recommendationsApi.list).toHaveBeenCalledTimes(2)
    await waitFor(async () => expect(await releasesOf(guardians.title)).toHaveFocus())
  })

  it('leaves Back leading to the page before the list once closed', async () => {
    // Arrange
    const user = renderPage()
    await openReleases(user)
    await user.keyboard('{Escape}')
    await noDialog()

    // Act
    act(() => goBack())

    // Assert
    expect(await screen.findByText('The Library page')).toBeInTheDocument()
  })

  it('goes back once on two quick clicks on Close, never past the list', async () => {
    // Arrange
    const user = renderPage()
    const close = within(await openReleases(user)).getAllByRole('button', { name: 'Close' })[0]

    // Act
    // In one act, so the dialog is still there for the second, as while the browser is going back.
    act(() => {
      close.click()
      close.click()
    })

    // Assert
    await noDialog()
    expect(address()).toBe(LIST)
  })

  it('narrows the search in the dialog: Back returns to the search before', async () => {
    // Arrange
    const user = renderPage()
    const opened = await openReleases(user)
    vi.mocked(searchApi.create).mockResolvedValue(searchOf({ id: narrowedId, year: 1986 }))
    await openForm(user, opened)
    await user.type(within(opened).getByRole('textbox', { name: 'Year (optional)' }), '1986')
    await user.click(within(opened).getByRole('button', { name: 'Apply' }))
    await waitFor(() => expect(address()).toBe(`${LIST}&id=${narrowedId}`))

    // Act
    act(() => goBack())

    // Assert
    await waitFor(() => expect(address()).toBe(`${LIST}&id=${searchId}`))
    expect(await dialog()).toBeInTheDocument()
  })

  it('closes past every search made in the dialog, straight to the list', async () => {
    // Arrange
    const user = renderPage()
    const opened = await openReleases(user)
    vi.mocked(searchApi.create).mockResolvedValue(searchOf({ id: narrowedId, year: 1986 }))
    await openForm(user, opened)
    await user.click(within(opened).getByRole('button', { name: 'Apply' }))
    await waitFor(() => expect(address()).toBe(`${LIST}&id=${narrowedId}`))

    // Act
    await user.keyboard('{Escape}')

    // Assert
    await noDialog()
    expect(address()).toBe(LIST)
    act(() => goBack())
    expect(await screen.findByText('The Library page')).toBeInTheDocument()
  })

  it('opens from an address of its own, as in a new tab, and closes to the list without leaving the page', async () => {
    // Arrange
    const user = renderPage(['/library', `${LIST}&id=${searchId}`])
    await within(await dialog()).findByRole('heading', { level: 3, name: tolokaRemux.title })

    // Act
    await user.keyboard('{Escape}')

    // Assert
    await noDialog()
    expect(address()).toBe(LIST)
    expect(searchApi.create).not.toHaveBeenCalled()
    expect(await screen.findByRole('article', { name: guardians.title })).toBeInTheDocument()
  })

  it('lists the work\'s own releases, says how many others the sources found, and shows them on request', async () => {
    // Arrange
    vi.mocked(searchApi.releases).mockImplementation(async (_, query) =>
      query.otherWorks ? releasesPage(query, [otherUhd, tolokaRemux], 2, 1) : releasesPage(query, [tolokaRemux], 1, 1))
    const user = renderPage()
    const opened = await openReleases(user)
    expect(within(opened).queryByRole('heading', { level: 3, name: otherUhd.title })).not.toBeInTheDocument()
    expect(within(opened).getByText('1 release is hidden: its title or year doesn\'t match.')).toBeInTheDocument()

    // Act
    await user.click(within(opened).getByRole('button', { name: 'Show them' }))

    // Assert
    expect(await within(opened).findByRole('heading', { level: 3, name: otherUhd.title })).toBeInTheDocument()
    expect(within(opened).getByRole('heading', { level: 3, name: tolokaRemux.title })).toBeInTheDocument()
  })

  it('names a show\'s id, which has no field, and keeps it when its search is narrowed by a season', async () => {
    // Arrange
    vi.mocked(searchApi.create).mockResolvedValueOnce(searchOf({ text: 'Yellowstone', year: 2018, imdbId: null, tmdbTvId: '73586' }))
      .mockResolvedValue(searchOf({ id: narrowedId }))
    const user = renderPage()
    const opened = await openReleases(user, yellowstone)
    expect(within(within(opened).getByRole('list', { name: 'Narrowed by' })).getAllByRole('listitem').map((item) => item.textContent))
      .toEqual(['Year 2018', 'TMDb TV 73586'])
    await openForm(user, opened)
    await user.type(within(opened).getByRole('textbox', { name: 'Season (optional)' }), '4')

    // Act
    await user.click(within(opened).getByRole('button', { name: 'Apply' }))

    // Assert
    await waitFor(() => expect(address()).toBe(`${LIST}&id=${narrowedId}`))
    expect(searchApi.create).toHaveBeenLastCalledWith({ text: 'Yellowstone', year: '2018', season: '4', tmdbTvId: '73586' })
  })

  it('stays closed when the search answers after it was closed', async () => {
    // Arrange
    let answer!: (search: SearchResponse) => void
    vi.mocked(searchApi.create).mockReturnValue(new Promise((resolve) => { answer = resolve }))
    const user = renderPage()
    await user.click(await releasesOf(guardians.title))
    await dialog()
    await user.keyboard('{Escape}')
    await noDialog()

    // Act
    await act(async () => answer(aliensSearch))

    // Assert
    expect(address()).toBe(LIST)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('opens a release\'s Details over it, and Escape closes them alone', async () => {
    // Arrange
    const user = renderPage()
    const opened = await openReleases(user)
    await user.click(within(opened).getByRole('button', { name: 'Details' }))
    await screen.findByRole('dialog', { name: tolokaRemux.title })

    // Act
    await user.keyboard('{Escape}')

    // Assert
    await waitFor(() => expect(screen.queryByRole('dialog', { name: tolokaRemux.title })).not.toBeInTheDocument())
    expect(await dialog()).toBeInTheDocument()
    expect(address()).toBe(`${LIST}&id=${searchId}`)
  })

  it('goes from a release\'s Details to its Download dialog over it, and back to the row\'s button once that closes', async () => {
    // Arrange
    vi.mocked(downloadsApi.options).mockResolvedValue(optionsOf(localClient))
    vi.mocked(downloadsApi.overwriteCheck).mockResolvedValue(overwriteOf(null))
    vi.mocked(replacementsApi.options).mockResolvedValue(optionsUnavailable('SwitchedOff'))
    const user = renderPage()
    const opened = await openReleases(user)
    await user.click(within(opened).getByRole('button', { name: 'Details' }))
    const details = await screen.findByRole('dialog', { name: tolokaRemux.title })

    // Act
    await user.click(within(details).getByRole('button', { name: 'Download' }))

    // Assert
    const download = await screen.findByRole('dialog', { name: `Download ${tolokaRemux.title}` })
    await within(download).findByRole('combobox', { name: 'Download client' })
    expect(details).not.toBeInTheDocument()
    expect(download).toContainElement(document.activeElement as HTMLElement)
    await user.keyboard('{Escape}')
    await waitFor(() => expect(download).not.toBeInTheDocument())
    expect(await dialog()).toBe(opened)
    await waitFor(() => expect(within(opened).getByRole('button', { name: 'Details' })).toHaveFocus())
  })
})
