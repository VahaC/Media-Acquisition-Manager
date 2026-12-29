import { useState } from 'react'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ListPager } from '@/components/shared/ListPager'

// ListPager's scroll to the start of its list, over lists shaped like the app's: rows directly in a
// list, or in a table's body, on the page or in a dialog that scrolls its own body.

const TOTAL = 60

/** Where a list starts in what its scroller scrolls, in px. */
const LIST_START = 400

interface PagedProps {
  table?: boolean
  dialog?: boolean
  total?: number
  /** The next page arrives with `deliver()` rather than at once, the one before staying meanwhile. */
  slow?: boolean
  firstPage?: number
}

let deliver = () => {}

/** A server-paged list: the pager follows the page asked for at once, the rows once they arrive. */
function Paged({ table = false, dialog = false, total = TOTAL, slow = false, firstPage = 1 }: PagedProps) {
  const [asked, setAsked] = useState({ page: firstPage, pageSize: 25 })
  const [shown, setShown] = useState(asked)
  const [opened, setOpened] = useState(false)
  const ask = (next: typeof asked) => {
    setAsked(next)
    if (!slow) setShown(next)
    deliver = () => setShown(next)
  }
  const first = (shown.page - 1) * shown.pageSize + 1
  const count = Math.max(0, Math.min(shown.pageSize, total - first + 1))
  const rows = Array.from({ length: count }, (_, index) => first + index)

  return (
    <div data-testid="scroller" style={dialog ? { overflowY: 'auto' } : undefined}>
      <button type="button" onClick={() => setOpened(true)}>Open a card</button>
      {table ? (
        <div data-testid="list">
          <table><tbody>{rows.map((row) => <tr key={row}><td>{`Row ${row}`}</td></tr>)}</tbody></table>
        </div>
      ) : (
        <ul data-testid="list">
          {rows.map((row) => <li key={row}>{`Row ${row}`}{opened && <p>Details</p>}</li>)}
        </ul>
      )}
      <ListPager
        page={asked.page}
        pages={Math.ceil(total / asked.pageSize)}
        pageSize={asked.pageSize}
        pageSizes={[25, 50]}
        totalCount={total}
        onPage={(page) => ask({ ...asked, page })}
        onPageSize={(pageSize) => ask({ page: 1, pageSize })}
      />
    </div>
  )
}

/**
 * The list on screen, its scroller moved down to `scrolled`. jsdom lays nothing out, so the boxes are
 * given: the scroller starts `scrollerTop` px under the window's top, the page's own at the top itself.
 */
function renderPaged(props: PagedProps, scrolled: number, scrollerTop = 0) {
  render(<Paged {...props} />)
  const scroller = props.dialog ? screen.getByTestId('scroller') : document.documentElement
  scroller.scrollTop = scrolled
  screen.getByTestId('scroller').getBoundingClientRect = () => new DOMRect(0, scrollerTop, 800, 600)
  screen.getByTestId('list').getBoundingClientRect = () =>
    new DOMRect(0, scrollerTop + LIST_START - scroller.scrollTop, 800, 9_000)
  return { scroller, user: userEvent.setup() }
}

const pageButton = (page: number) => screen.getByRole('button', { name: `Page ${page}` })

describe('ListPager, after a page is picked', () => {
  afterEach(() => {
    document.documentElement.scrollTop = 0
    document.documentElement.removeAttribute('style')
  })

  it.each([
    ['a list', false],
    ['a table', true],
  ])('scrolls the page up to the start of %s', async (_, table) => {
    // Arrange
    const { scroller, user } = renderPaged({ table }, 8_215)

    // Act
    await user.click(pageButton(2))

    // Assert
    expect(screen.getByText('Row 26')).toBeInTheDocument()
    expect(scroller.scrollTop).toBe(LIST_START)
  })

  it('stops the list under the sticky header, whose height is the page\'s scroll padding', async () => {
    // Arrange
    const styleOf = window.getComputedStyle.bind(window)
    vi.spyOn(window, 'getComputedStyle').mockImplementation((element) =>
      element === document.documentElement ? { scrollPaddingTop: '112px' } as CSSStyleDeclaration : styleOf(element))
    const { scroller, user } = renderPaged({}, 8_215)

    // Act
    await user.click(pageButton(2))
    vi.restoreAllMocks()

    // Assert
    expect(scroller.scrollTop).toBe(LIST_START - 112)
  })

  it('keeps the page before in place until the next one arrives', async () => {
    // Arrange
    const { scroller, user } = renderPaged({ slow: true }, 8_215)

    // Act
    await user.click(pageButton(2))

    // Assert
    expect(screen.getByText('Row 1')).toBeInTheDocument()
    expect(scroller.scrollTop).toBe(8_215)
    await act(async () => deliver())
    expect(screen.getByText('Row 26')).toBeInTheDocument()
    expect(scroller.scrollTop).toBe(LIST_START)
  })

  it('takes a card opened meanwhile for no new page', async () => {
    // Arrange
    const { scroller, user } = renderPaged({ slow: true }, 8_215)
    await user.click(pageButton(2))

    // Act
    await user.click(screen.getByRole('button', { name: 'Open a card' }))

    // Assert
    expect(screen.getAllByText('Details')).toHaveLength(25)
    expect(scroller.scrollTop).toBe(8_215)
  })

  it('does not move a list whose start is in view', async () => {
    // Arrange
    const { scroller, user } = renderPaged({}, 120)

    // Act
    await user.click(pageButton(2))

    // Assert
    expect(screen.getByText('Row 26')).toBeInTheDocument()
    expect(scroller.scrollTop).toBe(120)
  })

  it('scrolls the dialog the list is in, and not the page behind it', async () => {
    // Arrange
    const { scroller, user } = renderPaged({ dialog: true }, 5_000, 90)
    document.documentElement.scrollTop = 700

    // Act
    await user.click(pageButton(2))

    // Assert
    expect(scroller.scrollTop).toBe(LIST_START)
    expect(document.documentElement.scrollTop).toBe(700)
  })

  it('counts another page length as another page', async () => {
    // Arrange
    const { scroller, user } = renderPaged({ firstPage: 2 }, 8_215)

    // Act
    await user.selectOptions(screen.getByRole('combobox', { name: 'Per page' }), '50')

    // Assert
    expect(screen.getByText('Row 1')).toBeInTheDocument()
    expect(scroller.scrollTop).toBe(LIST_START)
  })

  it('waits for nothing when a list fits a page of either length', async () => {
    // Arrange
    const observe = vi.spyOn(MutationObserver.prototype, 'observe')
    const { scroller, user } = renderPaged({ total: 20 }, 2_000)
    const before = observe.mock.calls.length

    // Act
    await user.selectOptions(screen.getByRole('combobox', { name: 'Per page' }), '50')
    const after = observe.mock.calls.length
    observe.mockRestore()

    // Assert
    expect(after).toBe(before)
    expect(scroller.scrollTop).toBe(2_000)
  })

  it.each([
    ['the list', false, 'list'],
    ['the table', true, 'table'],
  ] as const)('takes the focus to %s it scrolled to, and leaves it no tab stop', async (_, table, role) => {
    // Arrange
    const { user } = renderPaged({ table, slow: true }, 8_215)
    pageButton(2).focus()
    await user.keyboard('{Enter}')
    expect(pageButton(2)).toHaveFocus()

    // Act
    await act(async () => deliver())

    // Assert
    const list = screen.getByRole(role)
    expect(list).toHaveFocus()
    act(() => list.blur())
    expect(list).not.toHaveAttribute('tabindex')
  })

  it('leaves the focus where the person moved it while the page loaded', async () => {
    // Arrange
    const { scroller, user } = renderPaged({ slow: true }, 8_215)
    await user.click(pageButton(2))
    const elsewhere = screen.getByRole('button', { name: 'Open a card' })
    elsewhere.focus()

    // Act
    await act(async () => deliver())

    // Assert
    expect(scroller.scrollTop).toBe(LIST_START)
    expect(elsewhere).toHaveFocus()
  })

  it('leaves the focus on the page length picked', async () => {
    // Arrange
    const { scroller, user } = renderPaged({}, 8_215)
    const lengths = screen.getByRole('combobox', { name: 'Per page' })

    // Act
    await user.selectOptions(lengths, '50')

    // Assert
    expect(scroller.scrollTop).toBe(LIST_START)
    expect(lengths).toHaveFocus()
  })

  it('leaves the focus on the page number pressed while the start of the list is in view', async () => {
    // Arrange
    const { user } = renderPaged({}, 120)
    pageButton(2).focus()

    // Act
    await user.keyboard('{Enter}')

    // Assert
    expect(pageButton(2)).toHaveFocus()
    expect(pageButton(2)).toHaveAttribute('aria-current', 'page')
  })

  it.each([
    ['Next page', 2, 3],
    ['Previous page', 2, 1],
  ])('moves the focus from %s, once it is disabled, to the current page without scrolling back to it', async (arrow, from, to) => {
    // Arrange
    const { scroller, user } = renderPaged({ firstPage: from }, 120)
    const focus = vi.spyOn(HTMLElement.prototype, 'focus')
    screen.getByRole('button', { name: arrow }).focus()

    // Act
    await user.keyboard('{Enter}')
    const options = focus.mock.lastCall?.[0]
    focus.mockRestore()

    // Assert
    expect(screen.getByRole('button', { name: arrow })).toBeDisabled()
    expect(pageButton(to)).toHaveFocus()
    expect(options).toEqual({ preventScroll: true })
    expect(scroller.scrollTop).toBe(120)
  })
})
