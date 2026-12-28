import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { SearchView } from '@/components/search/SearchView'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { nextReleasesState, releasesSteps, withoutReleases, withReleasesSearch } from '@/lib/releases-address'
import '@/styles/settings-dialog.css' // .settings-dialog* — the one scrolling body above the buttons
import '@/styles/recommendations.css' // .recommendation-releases-dialog — the whole screen

/**
 * A recommendation's Releases: the Search page's search and results (SearchView) for the work, in a
 * dialog over the whole screen, so closing it returns to the list as it was. Details and Download open
 * over it as they do over the page.
 *
 * The page mounts it while the address names a search (releases-address.ts). Closing goes back to the
 * list's own history entry, past any search Apply made here, so Back afterwards leads where it did
 * before; a dialog opened from a link has no such entry, and closes by taking the search out of the
 * address. Its body is the one scroller; Close sits last.
 */
export function RecommendationReleasesDialog() {
  const { t } = useTranslation(['recommendations', 'search', 'common'])
  const [searchParams, setSearchParams] = useSearchParams()
  const { state } = useLocation()
  const navigate = useNavigate()
  const content = useRef<HTMLDivElement>(null)
  // The card's Releases, to give the focus back to on close, as RecommendationOverviewDialog does.
  const [opener] = useState(() => document.activeElement)
  // The browser goes back a moment after it is asked to: a second click on Close meanwhile would go
  // back once more, off the list.
  const closing = useRef(false)

  const close = () => {
    if (closing.current) return
    closing.current = true
    const steps = releasesSteps(state)
    if (steps === null) setSearchParams(withoutReleases(searchParams), { replace: true })
    else void navigate(-steps)
  }

  const showSearch = (id: string, replace: boolean) =>
    setSearchParams(withReleasesSearch(searchParams, id), { replace, state: nextReleasesState(state, replace) })

  return (
    <Dialog open onOpenChange={(open) => { if (!open) close() }}>
      <DialogContent
        ref={content}
        className="settings-dialog recommendation-releases-dialog"
        // The dialog itself, not its first field: that is the year, and on a phone it would bring the
        // keyboard up over the results.
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          content.current?.focus()
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (opener instanceof HTMLElement) opener.focus()
        }}
      >
        <DialogHeader>
          {/* A level 1 heading, as the page's own is: the results under it start at level 2. */}
          <DialogTitle asChild>
            <h1>{t('card.releases')}</h1>
          </DialogTitle>
        </DialogHeader>
        <div className="settings-dialog-body">
          {/* In the scroller, not the header: five lines on a phone, where it would keep that much of
              the screen from the results. */}
          <DialogDescription>{t('search:lead')}</DialogDescription>
          <SearchView onSearched={showSearch} />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={close}>{t('common:close')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
