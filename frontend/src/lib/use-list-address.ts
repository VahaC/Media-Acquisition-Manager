import { useContext, useEffect, useState } from 'react'
import { UNSAFE_NavigationContext, useLocation, useSearchParams, type Location } from 'react-router-dom'
import { useDebounced } from './use-debounced'
import { asksForTop } from './use-page-top'

/** A pause in typing, before the text goes to the address and the server is asked. */
const SEARCH_DEBOUNCE_MS = 300

/** The address's page of a list; page 1 is left out of it. */
const PAGE_PARAM = 'page'

/** Where a list stands, as its address says, and the ways to move it. */
interface ListAddress<K extends string> {
  /** Every parameter of the list: the address's own text, or its default where the address leaves it out. */
  values: Record<K, string>
  /** From 1; anything in the address that isn't a page number reads as 1. */
  page: number
  /** Changes some of the parameters and starts again at page 1. */
  setValues: (changes: Partial<Record<K, string>>) => void
  setPage: (page: number) => void
}

/**
 * A server-paged list's tab, filters, order and page, kept in the page's address: Back and F5 bring the
 * list back as it was, and the header's link to the page, which carries none of them, starts it afresh.
 * They were in the page's state alone, so looking at a job and going Back lost a search.
 *
 * `defaults` names the parameters and what each is when the address leaves it out; a value equal to its
 * default is never written, so an untouched list keeps a bare address. The values are the address's raw
 * text: a page narrows each to what it knows (`oneOf`), as an address can be typed by hand. The page
 * length isn't here: it is a preference of the device (usePageSize).
 *
 * Every change replaces the history entry, so Back leaves the list rather than undoing one filter at a
 * time. Parameters the list doesn't name are left as they are.
 */
export function useListAddress<K extends string>(defaults: Readonly<Record<K, string>>): ListAddress<K> {
  const [params, setParams] = useSearchParams()
  const { pathname, key } = useLocation()
  // The router's own record of where it is. It moves at once, and what is rendered follows in a transition,
  // which takes as long as a slow list or a page still loading: a write from the rendered address would undo
  // a filter picked meanwhile, or, once a link was pressed, bring the person back to the list.
  const { navigator } = useContext(UNSAFE_NavigationContext)
  const names = Object.keys(defaults) as K[]
  const values = Object.fromEntries(names.map((name) => [name, params.get(name) ?? defaults[name]])) as Record<K, string>

  const write = (changes: Partial<Record<K, string>>, page: number) => {
    const now = (navigator as unknown as { location: Location }).location
    // The header's link to this very page is a move too, which starts the list afresh.
    if (now.pathname !== pathname || (now.key !== key && asksForTop(now.state))) return
    const next = new URLSearchParams(now.search)
    for (const name of names) {
      const value = changes[name]
      if (value === undefined) continue
      if (value === defaults[name]) next.delete(name)
      else next.set(name, value)
    }
    if (page <= 1) next.delete(PAGE_PARAM)
    else next.set(PAGE_PARAM, String(page))
    setParams(next, { replace: true })
  }

  const page = pageFrom(params.get(PAGE_PARAM))

  return {
    values,
    page,
    setValues: (changes) => write(changes, 1),
    setPage: (next) => write({}, next),
  }
}

function pageFrom(text: string | null): number {
  const page = /^\d{1,6}$/.test(text ?? '') ? Number(text) : 1
  return Math.max(1, page)
}

/** `value` when it is one of `allowed`, else `fallback`: what an address says, narrowed to what a page knows. */
export function oneOf<T extends string, F extends string>(value: string, allowed: readonly T[], fallback: F): T | F {
  return allowed.find((candidate) => candidate === value) ?? fallback
}

/**
 * Moves the list to its last page when the page in the address lies past it: rows left the list, or the
 * address was typed or kept from a longer one. `lastPage` is null while the page's own answer isn't here
 * (it loads, or another page's answer stands in for it), when there is nothing to judge by.
 */
export function useLastPage(page: number, lastPage: number | null, setPage: (page: number) => void) {
  // An effect, unlike the pages' own state before it: moving to an address can't be done while rendering.
  useEffect(() => {
    if (lastPage !== null && page > lastPage) setPage(lastPage)
  })
}

/**
 * The text of a search box whose search is in the address: `[what the box shows, what typing calls]`.
 * Typing waits for a pause before `apply` puts the text, trimmed, into the address; emptying the box
 * applies at once. The box follows the address when something else moves it — Back, a link, Clear
 * filters —, and what is being typed stays while the address catches up with it. The header's link to the
 * page on screen drops it even so: it starts the list afresh, though the address it leads to has no search
 * either.
 */
export function useAddressText(applied: string, apply: (text: string) => void): [string, (text: string) => void] {
  // What was typed; null while the box follows the address.
  const [draft, setDraft] = useState<string | null>(null)
  const settled = useDebounced(draft, SEARCH_DEBOUNCE_MS)
  const [seen, setSeen] = useState(applied)
  const { key, state } = useLocation()
  const [seenKey, setSeenKey] = useState(key)
  if (key !== seenKey) {
    setSeenKey(key)
    if (asksForTop(state)) setDraft(null)
  }
  // Whether the box was emptied since the address last moved: that applies at once, with no pause to tell it by.
  const [emptied, setEmptied] = useState(false)
  if (applied !== seen) {
    setSeen(applied)
    setEmptied(false)
    // Text the box itself applied is the text typing last paused at, or none, and the person may be typing on.
    const ownText = settled?.trim() === applied || (emptied && applied === '')
    if (!ownText) setDraft(null)
  }

  const text = draft?.trim()
  const ready = text === '' || (text !== undefined && draft === settled)

  // The address is outside React's state, and is written once the pause is over rather than on a key.
  useEffect(() => {
    if (ready && text !== undefined && text !== applied) apply(text)
  })

  const setText = (next: string) => {
    setDraft(next)
    if (next.trim() === '') setEmptied(true)
  }

  return [draft ?? applied, setText]
}
