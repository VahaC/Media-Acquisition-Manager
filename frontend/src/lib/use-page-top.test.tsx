import { lazy, Suspense } from 'react'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Outlet, Route, Routes, useNavigate, useSearchParams } from 'react-router-dom'
import { TO_PAGE_TOP, usePageTop } from '@/lib/use-page-top'

/** A shell like AppLayout's: its links stay on screen, and the pages change in the outlet. */
function Shell() {
  usePageTop()
  const navigate = useNavigate()
  const [, setSearchParams] = useSearchParams()
  return (
    <>
      <Link to="/library">Library</Link>
      <Link to="/library" replace>Library in place</Link>
      <Link to="/library" state={TO_PAGE_TOP}>Library in the header</Link>
      <Link to="/slow">Slow</Link>
      <button type="button" onClick={() => navigate(-1)}>Back</button>
      <button type="button" onClick={() => setSearchParams({ q: 'Aliens' })}>Releases</button>
      <button type="button" onClick={() => setSearchParams({ sort: 'Size' }, { replace: true })}>Sort</button>
      <Suspense fallback={<p>Loading…</p>}><Outlet /></Suspense>
    </>
  )
}

/** The app at the last of `entries`, its window scrolled 1000px down. */
function renderScrolled(entries: string[], slowPage = <p>Slow page</p>) {
  render(
    <MemoryRouter initialEntries={entries}>
      <Routes>
        <Route element={<Shell />}>
          <Route path="library" element={<p>Library page</p>} />
          <Route path="library/duplicates" element={<p>Duplicates page</p>} />
          <Route path="slow" element={slowPage} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
  document.documentElement.scrollTop = 1000
  return userEvent.setup()
}

const scrolled = () => document.documentElement.scrollTop

describe('usePageTop', () => {
  afterEach(() => {
    document.documentElement.scrollTop = 0
  })

  it.each(['Library', 'Library in place'])('shows another page from its top when its link is pressed (%s)', async (link) => {
    // Arrange
    const user = renderScrolled(['/library/duplicates'])

    // Act
    await user.click(screen.getByRole('link', { name: link }))

    // Assert
    expect(screen.getByText('Library page')).toBeInTheDocument()
    expect(scrolled()).toBe(0)
  })

  it('leaves Back to the browser, which returns to where the page was', async () => {
    // Arrange
    const user = renderScrolled(['/library', '/library/duplicates'])

    // Act
    await user.click(screen.getByRole('button', { name: 'Back' }))

    // Assert
    expect(screen.getByText('Library page')).toBeInTheDocument()
    expect(scrolled()).toBe(1000)
  })

  it.each([
    ['a new entry, as the Releases dialog makes', 'Releases'],
    ['a replaced one, as a filter makes', 'Sort'],
  ])('keeps the page where it is when only its query changes: %s', async (_, button) => {
    // Arrange
    const user = renderScrolled(['/library'])

    // Act
    await user.click(screen.getByRole('button', { name: button }))

    // Assert
    expect(scrolled()).toBe(1000)
  })

  it.each(['/library', '/library?search=Aliens'])('brings the page on screen back to its top from the header, at %s', async (address) => {
    // Arrange
    const user = renderScrolled([address])

    // Act
    await user.click(screen.getByRole('link', { name: 'Library in the header' }))

    // Assert
    expect(scrolled()).toBe(0)
  })

  it('leaves the page alone when its query changes after the header brought it to its top', async () => {
    // Arrange
    const user = renderScrolled(['/library'])
    await user.click(screen.getByRole('link', { name: 'Library in the header' }))
    document.documentElement.scrollTop = 1000

    // Act
    await user.click(screen.getByRole('button', { name: 'Sort' }))

    // Assert
    expect(scrolled()).toBe(1000)
  })

  it('leaves the page before where it is until the new page\'s code has loaded', async () => {
    // Arrange
    let arrive = () => {}
    const SlowPage = lazy(() => new Promise<{ default: () => React.JSX.Element }>((resolve) => {
      arrive = () => resolve({ default: () => <p>Slow page</p> })
    }))
    const user = renderScrolled(['/library'], <SlowPage />)

    // Act
    await user.click(screen.getByRole('link', { name: 'Slow' }))

    // Assert
    expect(screen.getByText('Library page')).toBeInTheDocument()
    expect(scrolled()).toBe(1000)
    await act(async () => arrive())
    expect(await screen.findByText('Slow page')).toBeInTheDocument()
    expect(scrolled()).toBe(0)
  })
})
