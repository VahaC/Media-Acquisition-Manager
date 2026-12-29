import { useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

/**
 * The history state of a move that leads to the top of its page even from that same page: the header's
 * links and its search field. Without it a move within a page (a filter, a tab, the Releases dialog)
 * leaves the page where it is.
 */
export const TO_PAGE_TOP = { toPageTop: true } as const

/**
 * Shows a page from its top when a link opens it. The browser keeps the window's scroll when the app
 * swaps one page for another, so a page whose data was already loaded, and so was tall at once, opened
 * as far down as the page before it had been read.
 *
 * Back and Forward are left alone: the browser returns to where the page was, as far as the page is as tall
 * at once, which a list still loading isn't. So is a move that changes
 * the address's query only, unless it carries TO_PAGE_TOP.
 *
 * A layout effect of the shell around the pages: the router moves in a transition, so the location
 * changes in the same commit that puts the new page on screen, however long its code took to load. The
 * page before it never jumps, and the new one is never painted scrolled.
 */
export function usePageTop() {
  const location = useLocation()
  const navigationType = useNavigationType()
  const shownPathname = useRef(location.pathname)

  useLayoutEffect(() => {
    const newPage = location.pathname !== shownPathname.current
    shownPathname.current = location.pathname
    if (navigationType === 'POP') return
    if (newPage || asksForTop(location.state)) document.documentElement.scrollTop = 0
  }, [location, navigationType])
}

/** Whether a move carries TO_PAGE_TOP. */
export function asksForTop(state: unknown): boolean {
  return (state as Partial<typeof TO_PAGE_TOP> | null)?.toPageTop === true
}
