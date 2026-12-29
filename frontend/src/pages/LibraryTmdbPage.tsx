import { useId } from 'react'
import { ArrowLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { TmdbCatchUpPanel } from '@/components/library/TmdbCatchUpPanel'
import { TmdbConfidentList } from '@/components/library/TmdbConfidentList'
import { TmdbLinkRows } from '@/components/library/TmdbLinkRows'
import { TmdbLinkTabs, type TmdbLinkTab } from '@/components/library/TmdbLinkTabs'
import { TmdbReviewQueue } from '@/components/library/TmdbReviewQueue'
import { TmdbSuggestionRunPanel } from '@/components/library/TmdbSuggestionRunPanel'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/lib/auth-store'
import { oneOf, useListAddress } from '@/lib/use-list-address'
import '@/styles/settings-list.css' // .settings-* — the title, the lead and the member's sentence
import '@/styles/recommendations.css' // .recommendation-attribution — TMDb's notice
import '@/styles/library-links.css' // .tmdb-page-title, .tmdb-page-panel — the title beside the way back, the tab's column

/** The tabs, in their order; the first is the address's default. */
const TABS: readonly TmdbLinkTab[] = ['Review', 'Confident', 'NotIdentified', 'Conflicts', 'Unattached']

/**
 * Where "Library" leads: the Library with its "Missing an id" filter on, the works this page is about.
 * The browser's Back returns to the list as the owner left it, its other filters and its page too.
 */
const LIBRARY_MISSING = '/library?identifiers=Missing'

/**
 * MAM-34 — the TMDb page (`/library/tmdb`, reached from the header's TMDb link, the owner's, or the
 * Library's "Missing an id" filter): the
 * works without a TMDb id linked to their film or show by hand, the owner's (decision 5). A link makes
 * Jellyfin identify the item as that film or show (ADR 0026), in the background. Above the tabs,
 * "Update Jellyfin" repairs the links set under the first rules, which only put TMDb's ids on the items
 * (Vasyl's decision of 2026-10-06), and is there only while it has something to say; its "Show them" opens
 * the Not identified tab. Then how the suggestions were last prepared, with Prepare again, right above the
 * tabs that show them. Both are bars of a line or two, so the tabs are on the first screen. The tabs
 * (R24): **Review** — one work at a time with the TMDb dialog's content inline, and keys for every
 * step; **Confident** — every confident suggestion, linked a page at a time in one click; **Not
 * identified** — the links Jellyfin or the app refused or failed to identify, each with its reason;
 * **Conflicts** — the links Jellyfin holds another TMDb id against; **Unattached** — the links whose
 * item the library no longer reports.
 *
 * The tab is in the address (`?tab=Confident`, `?tab=NotIdentified`, left out for Review), and beside it
 * the page of its list and the Confident tab's library, so F5 and Back keep them; another tab starts
 * without them. A member reads why the page isn't theirs, with Update Jellyfin off for the same
 * reason, and nothing is asked for: every route behind it is the owner's.
 * The header's TMDb link is the one marked here; the Library's NavLink is `end`, so it isn't.
 */
export function LibraryTmdbPage() {
  const { t } = useTranslation(['libraryLinks', 'recommendations'])
  const isOwner = useAuthStore((state) => state.user?.isOwner === true)
  // The library is the Confident tab's: named here too, so another tab takes it out of the address.
  const { values, setValues } = useListAddress({ tab: TABS[0], library: '' })
  const tab = oneOf(values.tab, TABS, TABS[0])
  const idPrefix = useId()
  const panelId = `${idPrefix}-panel`
  const tabId = (of: TmdbLinkTab) => `${idPrefix}-tab-${of}`

  const selectTab = (next: TmdbLinkTab) => {
    if (next !== tab) setValues({ tab: next, library: '' })
  }

  return (
    <div className="settings-page">
      <div className="settings-intro">
        {/* The way back shares the title's row: on one of its own it pushed the tabs down. */}
        <div className="tmdb-page-title">
          <h1 className="settings-title">{t('page.title')}</h1>
          <Button asChild variant="outline" size="sm">
            <Link to={LIBRARY_MISSING}>
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              {t('page.back')}
            </Link>
          </Button>
        </div>
        <p className="settings-lead">{t('page.lead')}</p>
      </div>

      {!isOwner ? (
        <div className="settings-empty">
          <p>{t('card.notOwner')}</p>
        </div>
      ) : (
        <>
          <TmdbCatchUpPanel onShowNotIdentified={() => selectTab('NotIdentified')} />
          <TmdbSuggestionRunPanel />

          <TmdbLinkTabs tabs={TABS} current={tab} panelId={panelId} tabId={tabId} onSelect={selectTab} />

          <div id={panelId} role="tabpanel" aria-labelledby={tabId(tab)} className="tmdb-page-panel">
            {/* Each tab mounts only while it is on screen: the Review tab's keys are taken only then. */}
            {tab === 'Review' ? (
              <TmdbReviewQueue />
            ) : tab === 'Confident' ? (
              <TmdbConfidentList />
            ) : (
              <TmdbLinkRows key={tab} filter={tab === 'Conflicts' ? 'Conflict' : tab === 'Unattached' ? 'Unattached' : 'NotWritten'} />
            )}
          </div>

          {/* The Review tab's editor carries TMDb's notice, as the dialog does; the lists need it here. */}
          {tab !== 'Review' && <p className="recommendation-attribution">{t('recommendations:attribution')}</p>}
        </>
      )}
    </div>
  )
}
