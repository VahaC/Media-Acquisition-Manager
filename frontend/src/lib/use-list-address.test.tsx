import { lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { oneOf, useAddressText, useLastPage, useListAddress } from './use-list-address'
import { TO_PAGE_TOP } from './use-page-top'

const DEFAULTS = { search: '', kind: '', sort: 'Title' }

/** A list page in miniature: a search box, a filter, an order and pages, all in the address. */
function List({ lastPage = null }: { lastPage?: number | null }) {
  const { values, page, setValues, setPage } = useListAddress(DEFAULTS)
  const [text, setText] = useAddressText(values.search, (search) => setValues({ search }))
  useLastPage(page, lastPage, setPage)
  const location = useLocation()

  return (
    <>
      <input aria-label="Search" value={text} onChange={(event) => setText(event.target.value)} />
      <button type="button" onClick={() => setValues({ kind: 'Series' })}>Series</button>
      <button type="button" onClick={() => setValues({ search: '', kind: '' })}>Clear</button>
      <button type="button" onClick={() => setValues({ sort: 'Title' })}>By title</button>
      <button type="button" onClick={() => setPage(3)}>Page 3</button>
      <button type="button" onClick={() => setPage(1)}>Page 1</button>
      <Link to="/list">List</Link>
      <Link to="/list" state={TO_PAGE_TOP}>List in the header</Link>
      <output aria-label="Address">{location.pathname + location.search}</output>
      <output aria-label="State">{JSON.stringify({ ...values, page })}</output>
    </>
  )
}

function renderList(address: string, lastPage: number | null = null) {
  return render(<MemoryRouter initialEntries={[address]}><List lastPage={lastPage} /></MemoryRouter>)
}

const address = () => screen.getByLabelText('Address').textContent
const state = () => JSON.parse(screen.getByLabelText('State').textContent ?? '') as Record<string, unknown>
const type = (text: string) => fireEvent.change(screen.getByLabelText('Search'), { target: { value: text } })
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const pause = (ms: number) => act(() => vi.advanceTimersByTime(ms))

describe('useListAddress', () => {
  it('reads the parameters and the page from the address, and defaults for what it leaves out', () => {
    renderList('/list?search=alien&page=2')

    expect(state()).toEqual({ search: 'alien', kind: '', sort: 'Title', page: 2 })
  })

  it.each(['0', '-1', '2.5', 'two', '', '99999999'])('reads the page "%s" as 1', (page) => {
    renderList(`/list?page=${page}`)

    expect(state().page).toBe(1)
  })

  it('starts again at page 1 when a filter changes, and keeps parameters that are not the list\'s', () => {
    renderList('/list?id=7&page=4')

    press('Series')

    expect(address()).toBe('/list?id=7&kind=Series')
  })

  it('writes neither a default nor page 1', () => {
    renderList('/list?sort=Year&kind=Series&page=3')

    press('Page 1')
    expect(address()).toBe('/list?sort=Year&kind=Series')
    press('By title')

    expect(address()).toBe('/list?kind=Series')
  })

  it('keeps the filters when the page changes', () => {
    renderList('/list?kind=Series')

    press('Page 3')

    expect(address()).toBe('/list?kind=Series&page=3')
  })
})

describe('useLastPage', () => {
  it('moves a page past the end to the last one', () => {
    renderList('/list?kind=Series&page=9', 2)

    expect(address()).toBe('/list?kind=Series&page=2')
  })

  it('leaves the page alone while there is no answer to judge by', () => {
    renderList('/list?page=9', null)

    expect(address()).toBe('/list?page=9')
  })
})

describe('useAddressText', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('opens on the address\'s text', () => {
    renderList('/list?search=alien')

    expect(screen.getByLabelText('Search')).toHaveValue('alien')
  })

  it('applies the trimmed text after a pause, not on each key, and goes to page 1', () => {
    renderList('/list?page=5')

    type('ali')
    pause(200)
    type('alien ')
    pause(200)
    expect(address()).toBe('/list?page=5')
    pause(100)

    expect(address()).toBe('/list?search=alien')
    expect(screen.getByLabelText('Search')).toHaveValue('alien ')
  })

  it('applies an emptied box at once', () => {
    renderList('/list?search=alien')

    type('')

    expect(address()).toBe('/list')
  })

  it('keeps what is typed after the pause while the address catches up', () => {
    renderList('/list')
    type('ali')
    pause(300)

    type('alien')

    expect(screen.getByLabelText('Search')).toHaveValue('alien')
    expect(address()).toBe('/list?search=ali')
    pause(300)
    expect(address()).toBe('/list?search=alien')
  })

  it('keeps a filter picked during the pause', () => {
    renderList('/list')
    type('alien')

    press('Series')
    pause(300)

    expect(address()).toBe('/list?kind=Series&search=alien')
  })

  it('follows the address when a link or Clear moves it, and drops the text still waiting', () => {
    renderList('/list?search=alien')
    type('aliens')

    fireEvent.click(screen.getByRole('link', { name: 'List' }))
    expect(screen.getByLabelText('Search')).toHaveValue('')
    pause(300)

    expect(address()).toBe('/list')
  })
})

describe('useAddressText and the header\'s link to the same page', () => {
  it.each([0, 299])('drops what was typed %i ms before the press', (since) => {
    // Arrange
    vi.useFakeTimers()
    renderList('/list')
    type('alien')
    pause(since)

    // Act
    fireEvent.click(screen.getByRole('link', { name: 'List in the header' }))
    pause(1000)
    vi.useRealTimers()

    // Assert
    expect(screen.getByLabelText('Search')).toHaveValue('')
    expect(address()).toBe('/list')
  })
})

describe('useAddressText while the page is slow', () => {
  it('follows a link pressed during the pause, though the page it leads to is still loading', async () => {
    // Arrange
    vi.useFakeTimers()
    let arrive = () => {}
    const Jobs = lazy(() => new Promise<{ default: () => React.ReactNode }>((resolve) => {
      arrive = () => resolve({ default: () => <h1>Jobs</h1> })
    }))
    render(
      <MemoryRouter initialEntries={['/list']}>
        <Link to="/jobs">Jobs</Link>
        <Suspense fallback="Loading">
          <Routes>
            <Route path="/list" element={<List />} />
            <Route path="/jobs" element={<Jobs />} />
          </Routes>
        </Suspense>
      </MemoryRouter>,
    )
    type('alien')

    // Act
    fireEvent.click(screen.getByRole('link', { name: 'Jobs' }))
    expect(screen.getByLabelText('Search')).toBeInTheDocument()
    pause(300)
    vi.useRealTimers()
    await act(async () => arrive())

    // Assert
    expect(await screen.findByRole('heading', { name: 'Jobs' })).toBeInTheDocument()
  })

  it('keeps a key pressed right after the box was emptied, while the whole list still renders', async () => {
    // Arrange
    // Without act, which would finish the list's render before the next key.
    const flag = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    const before = flag.IS_REACT_ACT_ENVIRONMENT
    flag.IS_REACT_ACT_ENVIRONMENT = false
    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
    const host = document.body.appendChild(document.createElement('div'))
    const root = createRoot(host)
    const box = () => host.querySelector('input')!
    const key = (text: string) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box(), text)
      box().dispatchEvent(new Event('input', { bubbles: true }))
    }

    try {
      root.render(<MemoryRouter initialEntries={['/list?search=alien']}><SlowList /></MemoryRouter>)
      await vi.waitFor(() => expect(box()).toHaveValue('alien'))

      // Act
      key('')
      await sleep(30)
      key('p')

      // Assert
      await vi.waitFor(() => expect(host.querySelector('output')).toHaveTextContent('search: p'), { timeout: 3000 })
      expect(box()).toHaveValue('p')
    } finally {
      root.unmount()
      host.remove()
      await sleep(0)
      flag.IS_REACT_ACT_ENVIRONMENT = before
    }
  })
})

/** A list whose rows take about 100 ms to render, as a hundred cards do on a phone. */
function SlowList() {
  const { values, setValues } = useListAddress({ search: '' })
  const [text, setText] = useAddressText(values.search, (search) => setValues({ search }))
  return (
    <>
      <input value={text} onChange={(event) => setText(event.target.value)} />
      <output>search: {values.search}</output>
      {Array.from({ length: 20 }, (_, index) => <SlowRow key={index} search={values.search} />)}
    </>
  )
}

function SlowRow({ search }: { search: string }) {
  work(5)
  return <p>{search}</p>
}

function work(ms: number) {
  const end = performance.now() + ms
  while (performance.now() < end) { /* busy */ }
}

describe('oneOf', () => {
  it('narrows a value to a known one, else to the fallback', () => {
    expect(oneOf('Series', ['Movie', 'Series'], '')).toBe('Series')
    expect(oneOf('junk', ['Movie', 'Series'], '')).toBe('')
  })
})
