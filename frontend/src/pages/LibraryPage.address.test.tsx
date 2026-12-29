import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { libraryApi } from '@/lib/library-api'
import { LibraryPage } from '@/pages/LibraryPage'
import { owner, signInAs } from '@/test/auth-session'
import { aliens, continental, locations, sourceOf, sourcesOf, unknownWork, worksPage } from '@/test/library'

vi.mock('@/lib/library-api')

// The list's search, filters, order and page in the address: looking at a job and going Back finds the
// Library as it was, and a link or a typed address opens it so.

const films = locations.items[1]

/** What each request for the works asked for, in order. */
const queries = () => vi.mocked(libraryApi.works).mock.calls.map(([query]) => query)
const lastQuery = () => queries().at(-1)

const searchBox = () => screen.getByRole('searchbox', { name: 'Search the library' })
const select = (name: string) => screen.getByRole('combobox', { name })

/** The address on screen, and another page with a Back button, as the browser's. */
function Address() {
  const { pathname, search } = useLocation()
  return <output aria-label="Address">{pathname}{search}</output>
}

function OtherPage() {
  const navigate = useNavigate()
  return <button type="button" onClick={() => navigate(-1)}>Browser Back</button>
}

function ToJobs() {
  const navigate = useNavigate()
  return <button type="button" onClick={() => navigate('/jobs')}>To Jobs</button>
}

const address = () => screen.getByRole('status', { name: 'Address' }).textContent

function renderPage(path = '/library') {
  signInAs(owner)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/library" element={<><LibraryPage /><ToJobs /></>} />
          <Route path="/jobs" element={<OtherPage />} />
        </Routes>
        <Address />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { user: userEvent.setup() }
}

describe('LibraryPage address', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    localStorage.clear()
    vi.mocked(libraryApi.works).mockImplementation(async (query) => worksPage(query, [aliens, continental, unknownWork], 60))
    vi.mocked(libraryApi.locations).mockResolvedValue(locations)
    vi.mocked(libraryApi.sources).mockResolvedValue(sourcesOf(sourceOf({})))
  })

  it('finds the search, the filters, the order and the page again on Back from another page', async () => {
    // Arrange
    const { user } = renderPage()
    await screen.findByText('1–25 of 60')
    await user.type(searchBox(), 'Агент')
    await vi.waitFor(() => expect(lastQuery()?.search).toBe('Агент'))
    await user.selectOptions(select('Library'), 'Фільми')
    await user.selectOptions(select('Kind'), 'Movie')
    await user.selectOptions(select('Identifiers'), 'Missing')
    await user.selectOptions(select('Sort by'), 'Largest')
    await user.click(await screen.findByRole('button', { name: 'Page 2' }))
    await screen.findByText('26–50 of 60')

    // Act
    await user.click(screen.getByRole('button', { name: 'To Jobs' }))
    await user.click(await screen.findByRole('button', { name: 'Browser Back' }))

    // Assert
    expect(await screen.findByText('26–50 of 60')).toBeInTheDocument()
    expect(searchBox()).toHaveValue('Агент')
    await vi.waitFor(() => expect(select('Library')).toHaveValue(films.id))
    expect(select('Kind')).toHaveValue('Movie')
    expect(select('Identifiers')).toHaveValue('Missing')
    expect(select('Sort by')).toHaveValue('Largest')
    expect(lastQuery()).toEqual({
      search: 'Агент', locationId: films.id, identifiers: 'Missing', kind: 'Movie', sort: 'Largest', page: 2, pageSize: 25,
    })
  })

  it('opens as the address says, and leaves out what it does not know', async () => {
    // Arrange
    const path = '/library?kind=Book&identifiers=All&sort=Newest&page=2'

    // Act
    renderPage(path)

    // Assert
    expect(await screen.findByText('26–50 of 60')).toBeInTheDocument()
    expect(select('Kind')).toHaveValue('')
    expect(select('Identifiers')).toHaveValue('')
    expect(select('Sort by')).toHaveValue('Newest')
    expect(queries()).toEqual([{ sort: 'Newest', page: 2, pageSize: 25 }])
  })

  it('takes a library that is gone out of the address, and starts again at page 1', async () => {
    // Arrange
    const path = '/library?library=10c00000-0000-4000-8000-0000000000ff&kind=Movie&page=2'

    // Act
    renderPage(path)

    // Assert
    await vi.waitFor(() => expect(address()).toBe('/library?kind=Movie'))
    expect(await screen.findByText('1–25 of 60')).toBeInTheDocument()
    expect(select('Library')).toHaveValue('')
    expect(lastQuery()).toEqual({ kind: 'Movie', page: 1, pageSize: 25 })
  })

  it('never asks the server for a library whose id is none', async () => {
    // Arrange
    const path = '/library?library=zzz&kind=Movie&page=2'

    // Act
    renderPage(path)

    // Assert
    await vi.waitFor(() => expect(address()).toBe('/library?kind=Movie'))
    expect(await screen.findByText('1–25 of 60')).toBeInTheDocument()
    expect(queries()).toEqual([{ kind: 'Movie', page: 1, pageSize: 25 }])
  })

  it('clears a search the address already holds together with the filters, and keeps the order', async () => {
    // Arrange
    vi.mocked(libraryApi.works).mockImplementation(async (query) => worksPage(query, query.search ? [] : [aliens]))
    const { user } = renderPage('/library?search=zz&identifiers=Missing&sort=Added')
    await screen.findByText('Nothing in the library matches these filters.')

    // Act
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))

    // Assert
    expect(await screen.findByRole('heading', { level: 2, name: 'Чужі' })).toBeInTheDocument()
    expect(address()).toBe('/library?sort=Added')
    expect(searchBox()).toHaveValue('')
  })

  it('asks once for a new page length, from page 1', async () => {
    // Arrange
    const { user } = renderPage('/library?page=2')
    await screen.findByText('26–50 of 60')

    // Act
    await user.selectOptions(select('Per page'), '50')

    // Assert
    expect(await screen.findByText('1–50 of 60')).toBeInTheDocument()
    expect(address()).toBe('/library')
    expect(queries()).toEqual([{ page: 2, pageSize: 25 }, { page: 1, pageSize: 50 }])
  })

  it('says Loading… while an address past the last page moves to it, never an empty list', async () => {
    // Arrange — the last page's answer is held back, so what stands in for it stays on screen.
    let answer = () => {}
    vi.mocked(libraryApi.works).mockImplementation((query) => (query.page === 9
      ? Promise.resolve(worksPage(query, [], 60))
      : new Promise((resolve) => { answer = () => resolve(worksPage(query, [aliens], 60)) })))
    renderPage('/library?page=9')
    await vi.waitFor(() => expect(lastQuery()?.page).toBe(3))

    // Act
    const meanwhile = { loading: screen.queryAllByText('Loading…').length, pager: screen.queryByRole('navigation', { name: 'Pages' }) }
    answer()

    // Assert
    expect(await screen.findByText('51–60 of 60')).toBeInTheDocument()
    expect(meanwhile.loading).toBeGreaterThan(0)
    expect(meanwhile.pager).toBeNull()
    expect(address()).toBe('/library?page=3')
    expect(within(screen.getByRole('article')).getByRole('heading', { name: 'Чужі' })).toBeInTheDocument()
  })
})
