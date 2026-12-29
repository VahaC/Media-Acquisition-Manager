import { useEffect, useRef } from 'react'

/**
 * Brings the start of a paged list into view once the page asked for is on screen. The pager sits under
 * its list, so the next page used to open at its end: the browser keeps the scroll while the rows change.
 *
 * The list is the element right before the pager. The page before stays on screen until the next one
 * arrives (keepPreviousData), and the pager isn't told when that is, so `showWhenChanged`, called as the
 * page is asked for, waits for the list's rows to change. The observer answers before the browser paints:
 * the old page never jumps, and the new one is never seen from its end.
 *
 * With `moveFocus` the keyboard goes to the start with the view: left on the pager, it was a whole page
 * below the window, 55 Shift+Tab from the first new row.
 */
export function useListStart() {
  const pager = useRef<HTMLElement>(null)
  const waiting = useRef<MutationObserver | null>(null)

  useEffect(() => () => waiting.current?.disconnect(), [])

  const showWhenChanged = ({ moveFocus }: { moveFocus: boolean }) => {
    waiting.current?.disconnect()
    const list = pager.current?.previousElementSibling
    if (!list) return
    waiting.current = new MutationObserver((_, observer) => {
      observer.disconnect()
      // Not when the person has moved on meanwhile, to a field or a link of their own.
      if (showStart(list) && moveFocus && pager.current?.contains(document.activeElement)) focusStart(list)
    })
    // The rows alone, not what is in them: a card opened or a poster loaded meanwhile is no new page.
    waiting.current.observe(rowsOf(list), { childList: true })
  }

  return { pager, showWhenChanged }
}

/** What holds the list's rows: the list itself, or the body of the table in it. */
function rowsOf(list: Element): Element {
  return list.matches('ul, ol') ? list : list.querySelector('tbody') ?? list
}

/**
 * Scrolls up to the start of `list` when it is out of view, and does nothing when it is in view. Only the
 * list's own scroller moves: in a dialog the page behind it stays where it was. At once rather than
 * smoothly, as the rows under the reader have just been replaced. Tells whether it scrolled.
 */
function showStart(list: Element): boolean {
  const scroller = scrollerOf(list)
  const edge = scroller === document.documentElement ? 0 : scroller.getBoundingClientRect().top
  // The page's scroll padding is the height the sticky header covers (app-layout.css); a dialog has none.
  const covered = parseFloat(getComputedStyle(scroller).scrollPaddingTop) || 0
  const above = edge + covered - list.getBoundingClientRect().top
  if (above <= 0) return false
  scroller.scrollTop -= above
  return true
}

/** Puts the focus on the list itself, so the next Tab reaches its first row and a screen reader reads on from there. */
function focusStart(list: Element) {
  const target = list.matches('ul, ol') ? list : list.querySelector('table') ?? list
  if (!(target instanceof HTMLElement)) return
  target.tabIndex = -1
  // For this once: with it kept, a click between two cards would focus the whole list.
  target.addEventListener('blur', () => target.removeAttribute('tabindex'), { once: true })
  target.focus({ preventScroll: true })
}

/** The nearest box around `element` that scrolls: a dialog's body, else the page. */
function scrollerOf(element: Element): Element {
  for (let box = element.parentElement; box !== null; box = box.parentElement) {
    if (/^(auto|scroll)$/.test(getComputedStyle(box).overflowY)) return box
  }
  return document.documentElement
}
