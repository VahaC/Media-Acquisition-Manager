import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { ConfirmProvider } from '@/components/shared/ConfirmDialog'
import { libraryApi } from '@/lib/library-api'
import { libraryLinksApi } from '@/lib/library-links-api'
import type { CurrentUser, LibraryWorkLink } from '@/lib/types'
import { LibraryPage } from '@/pages/LibraryPage'
import { member, owner, signInAs } from '@/test/auth-session'
import { aliens, locations, sourceOf, sourcesOf, worksPage } from '@/test/library'
import { dialogOf, landingStripling, workLinkOf } from '@/test/library-links'

vi.mock('@/lib/library-api')
vi.mock('@/lib/library-links-api')
vi.mock('@/lib/recommendations-api')

// MAM-34 — the Library page's "TMDb…" on each card: the owner opens the work's TMDb dialog; a member
// sees the action disabled with the reason. Nothing is asked for it until the dialog opens. A link
// Jellyfin identifies in the background (a film in seconds, a series in minutes) is followed by its
// card: the works are asked for again every 5 s while any card's link waits or is being identified.

/** The TMDb page in these tests: a Back button, as the browser's. */
function TmdbPageStandIn() {
  const navigate = useNavigate()
  return <button type="button" onClick={() => navigate(-1)}>Browser Back</button>
}

function renderPage(signedIn: CurrentUser = owner, path = '/library') {
  signInAs(signedIn)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <ConfirmProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/library" element={<LibraryPage />} />
            <Route path="/library/tmdb" element={<TmdbPageStandIn />} />
          </Routes>
        </MemoryRouter>
      </ConfirmProvider>
    </QueryClientProvider>,
  )
  return { user: userEvent.setup() }
}

const identifiersFilter = () => screen.getByRole('combobox', { name: 'Identifiers' })

/** The Library's works, the short carrying `link`. */
function serveWorksWithLink(link: LibraryWorkLink) {
  vi.mocked(libraryApi.works).mockImplementation(async (query) => worksPage(query, [aliens, { ...landingStripling, link }]))
}

/** Lets `milliseconds` pass, with the answers they bring. */
const pass = (milliseconds: number) => act(() => vi.advanceTimersByTimeAsync(milliseconds))

/** The card of the work titled `title`. */
const cardOf = async (title: string) => (await screen.findByRole('heading', { level: 2, name: title })).closest('article')!

describe('LibraryPage TMDb links', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    localStorage.clear()
    vi.mocked(libraryApi.works).mockImplementation(async (query) => worksPage(query, [aliens, landingStripling]))
    vi.mocked(libraryApi.locations).mockResolvedValue(locations)
    vi.mocked(libraryApi.sources).mockResolvedValue(sourcesOf(sourceOf({})))
    vi.mocked(libraryLinksApi.dialog).mockResolvedValue(dialogOf())
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('gives every card a TMDb action, and asks for no link until one is opened', async () => {
    // Arrange
    renderPage()

    // Act
    const card = await cardOf('Чужі')

    // Assert
    expect(within(card).getByRole('button', { name: 'TMDb…' })).toBeEnabled()
    expect(within(await cardOf('120. Landing Stripling')).getByRole('button', { name: 'TMDb…' })).toBeEnabled()
    expect(libraryLinksApi.dialog).not.toHaveBeenCalled()
  })

  it('opens the work\'s TMDb dialog from its card and closes it on Cancel', async () => {
    // Arrange
    const { user } = renderPage()
    const card = await cardOf('120. Landing Stripling')

    // Act
    await user.click(within(card).getByRole('button', { name: 'TMDb…' }))
    const dialog = await screen.findByRole('dialog', { name: 'Link “120. Landing Stripling” to TMDb' })
    await within(dialog).findByRole('heading', { name: 'Suggestions' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    // Assert
    expect(libraryLinksApi.dialog).toHaveBeenCalledWith(landingStripling.id)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('gives the focus to the dialog as it opens, by a click or a key, and back to the card\'s TMDb… as it closes', async () => {
    // Arrange
    const { user } = renderPage()
    const button = within(await cardOf('120. Landing Stripling')).getByRole('button', { name: 'TMDb…' })

    // Act
    await user.click(button)
    const byClick = await screen.findByRole('dialog', { name: 'Link “120. Landing Stripling” to TMDb' })
    const focusedByClick = document.activeElement
    await within(byClick).findByRole('heading', { name: 'Suggestions' })
    const focusedLoaded = document.activeElement
    await user.keyboard('{Escape}')
    await waitFor(() => expect(button).toHaveFocus())
    await user.keyboard('{Enter}')
    const byKey = await screen.findByRole('dialog', { name: 'Link “120. Landing Stripling” to TMDb' })
    await within(byKey).findByRole('heading', { name: 'Suggestions' })
    const focusedByKey = document.activeElement
    await user.click(within(byKey).getByRole('button', { name: 'Cancel' }))

    // Assert
    // The dialog itself each time, whatever had loaded: never a control of its body.
    expect(focusedByClick).toBe(byClick)
    expect(focusedLoaded).toBe(byClick)
    expect(focusedByKey).toBe(byKey)
    await waitFor(() => expect(button).toHaveFocus())
  })

  it('asks for the works again every 5 s while a card\'s link is under way, and stops once none is', async () => {
    // Arrange
    vi.useFakeTimers({ shouldAdvanceTime: true })
    serveWorksWithLink(workLinkOf({ writeState: 'Queued', identified: false, underWay: true }))
    renderPage()
    const card = await cardOf('120. Landing Stripling')
    expect(within(card).getByText('Waiting to identify')).toBeInTheDocument()
    expect(libraryApi.works).toHaveBeenCalledOnce()

    // Act
    await pass(4_000)
    const before = vi.mocked(libraryApi.works).mock.calls.length
    serveWorksWithLink(workLinkOf({ writeState: 'Written', identified: true, underWay: false }))
    await pass(1_000)

    // Assert
    expect(before).toBe(1)
    expect(await within(await cardOf('120. Landing Stripling')).findByText('Identified in Jellyfin')).toBeInTheDocument()
    const settled = vi.mocked(libraryApi.works).mock.calls.length
    expect(settled).toBe(2)

    // Act
    await pass(30_000)

    // Assert: no poll once nothing is under way.
    expect(vi.mocked(libraryApi.works)).toHaveBeenCalledTimes(settled)
  })

  it('follows a work whose worst state is not identified but whose other item is queued', async () => {
    // Arrange — the card's state is the worst of its items' (`NotWritten`); `underWay` is the fact that
    // one of them still waits, and the poll reads that, not the state.
    vi.useFakeTimers({ shouldAdvanceTime: true })
    serveWorksWithLink(workLinkOf({ writeState: 'NotWritten', identified: false, underWay: true }))
    renderPage()
    const card = await cardOf('120. Landing Stripling')
    expect(within(card).getByText('Not identified yet')).toBeInTheDocument()

    // Act
    await pass(5_000)

    // Assert
    await waitFor(() => expect(libraryApi.works).toHaveBeenCalledTimes(2))
  })

  it('never polls the works when no card\'s link is under way', async () => {
    // Arrange
    vi.useFakeTimers({ shouldAdvanceTime: true })
    serveWorksWithLink(workLinkOf({ writeState: 'NotWritten', identified: false, underWay: false }))
    renderPage()
    await cardOf('120. Landing Stripling')

    // Act
    await pass(30_000)

    // Assert
    expect(libraryApi.works).toHaveBeenCalledOnce()
  })

  it('shows a member the action disabled with the reason', async () => {
    // Arrange
    renderPage(member)

    // Act
    const button = within(await cardOf('Чужі')).getByRole('button', { name: 'TMDb…' })

    // Assert
    expect(button).toBeDisabled()
    expect(button.parentElement).toHaveAttribute('title', 'Only the owner can link works to TMDb.')
  })

  it('offers "Review works without a TMDb id" only with the "Missing an id" filter on, as a link to the TMDb page', async () => {
    // Arrange
    const { user } = renderPage()
    await cardOf('Чужі')
    const before = screen.queryByRole('link', { name: 'Review works without a TMDb id' })

    // Act
    await user.selectOptions(identifiersFilter(), 'Missing')

    // Assert
    expect(before).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Review works without a TMDb id' })).toHaveAttribute('href', '/library/tmdb')
  })

  it('shows a member the entry disabled with the reason', async () => {
    // Arrange
    const { user } = renderPage(member)
    await cardOf('Чужі')

    // Act
    await user.selectOptions(identifiersFilter(), 'Missing')

    // Assert
    const button = screen.getByRole('button', { name: 'Review works without a TMDb id' })
    expect(button).toBeDisabled()
    expect(button.parentElement).toHaveAttribute('title', 'Only the owner can link works to TMDb.')
    expect(screen.queryByRole('link', { name: 'Review works without a TMDb id' })).not.toBeInTheDocument()
  })

  it('opens with "Missing an id" on when its address says so, as the TMDb page links back', async () => {
    // Arrange
    renderPage(owner, '/library?identifiers=Missing')

    // Act
    await cardOf('Чужі')

    // Assert
    expect(identifiersFilter()).toHaveValue('Missing')
    expect(libraryApi.works).toHaveBeenCalledWith(expect.objectContaining({ identifiers: 'Missing', page: 1 }))
    expect(screen.getByRole('link', { name: 'Review works without a TMDb id' })).toBeInTheDocument()
  })

  it('finds the search and the filter again on Back from the TMDb page', async () => {
    // Arrange
    const { user } = renderPage()
    await cardOf('Чужі')
    await user.type(screen.getByRole('searchbox', { name: 'Search the library' }), 'Landing')
    await user.selectOptions(identifiersFilter(), 'Missing')
    await waitFor(() => expect(libraryApi.works).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'Landing', identifiers: 'Missing' })))

    // Act
    await user.click(screen.getByRole('link', { name: 'Review works without a TMDb id' }))
    await user.click(await screen.findByRole('button', { name: 'Browser Back' }))

    // Assert
    expect(await screen.findByRole('searchbox', { name: 'Search the library' })).toHaveValue('Landing')
    expect(identifiersFilter()).toHaveValue('Missing')
  })
})
