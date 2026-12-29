import { useId, useState, type MouseEvent, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, Rows3, Table2, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { LibraryPoster } from '@/components/library/LibraryPoster'
import { SeriesSeasons } from '@/components/library/SeriesSeasons'
import { VersionTable } from '@/components/library/VersionTable'
import { WorkFacts } from '@/components/library/WorkFacts'
import { WorkVersionRows } from '@/components/library/WorkVersionRows'
import { LinkStateBadge } from '@/components/library/LinkStateBadge'
import { SegmentedControl } from '@/components/shared/SegmentedControl'
import { formatDateTime } from '@/lib/format'
import { i18n } from '@/lib/i18n'
import { episodePlace } from '@/lib/library-episodes'
import { groupedIdentifierKey, groupIdentifiers } from '@/lib/library-identifiers'
import { linkBadgeOf } from '@/lib/library-links'
import { compareVersions } from '@/lib/library-versions'
import type { LibraryEpisodeFilters, LibraryIdentifier, LibraryWork, LibraryWorkLink } from '@/lib/types'
import { useNarrowScreen } from '@/lib/use-narrow-screen'
import { useVersionsView } from '@/lib/use-versions-view'
import '@/styles/settings-list.css' // .settings-muted — the "nothing reported" line
import '@/styles/library.css' // .library-work*, .library-badge-warning

interface LibraryWorkCardProps {
  work: LibraryWork
  /** MAM-12 — what the search page says about why the work matched, under the title and year. */
  evidence?: ReactNode
  /**
   * MAM-12 — the title's heading level: 2 on the Library page, 3 under a section's own h2 (the
   * search page's "In your library"), so the page's outline stays one level per step.
   */
  headingLevel?: 2 | 3
  /**
   * MAM-32 — the works list's search and filters, which a series' seasons were counted by and its
   * opened seasons list their episodes by; none on the Search page, whose series show every season.
   */
  episodeFilters?: LibraryEpisodeFilters
  /**
   * MAM-34 — the card's actions, at the row's right end: the Library page's "TMDb…". None on the Search
   * page, which shows the same cards to read.
   */
  actions?: ReactNode
}

const INSTANT_FORMAT: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' }

/**
 * MAM-32 — the most versions the table compares. A column each leaves a few characters a column past
 * six, and the Library holds an episode of 65 copies: rows read it, a table of 65 columns doesn't.
 */
const MAX_TABLE_VERSIONS = 6

/**
 * MAM-8 — one work of the Library page, as a row that opens. Closed, it is what a person looking over a
 * collection reads: the poster, the title, the year and the original title, what the copies hold in one
 * line (WorkFacts), and what is wrong with the work. Open, everything else: the identifiers it is matched
 * by, its source and every version with its files. A card that showed it all at once let two films onto a
 * screen. A value the library didn't report says so ("Year unknown", "Size unknown") rather than leaving a gap.
 *
 * The chevron is the button that opens it, named by the title. A press on the title block opens it too,
 * for a mouse or a finger, but the title is plain text rather than part of the button, so it can be
 * selected and copied; a press that ends a selection opens nothing.
 *
 * MAM-12 — the search page shows its library matches as these same cards, with why each matched
 * under the title (`evidence`). Its Details dialog lists the versions through VersionItem, with the
 * same file and fact lines.
 *
 * MAM-16 — the versions as rows (VersionRows, the first five of many) or, from two versions on, as a
 * table that compares them (VersionTable), switched over them in the open card. One choice for every card
 * on the Library and Search pages, kept in this browser (useVersionsView).
 *
 * MAM-32 — a series is a card too, with the same head (its ids are a show's: IMDb, TMDb TV, TVDB),
 * and its seasons in place of the versions (SeriesSeasons). An episode of no series is a card of its
 * own that says where it sits ("Season 1 · Episode 4"). The table compares two to six versions.
 *
 * MAM-34 — an id the owner linked by hand is one of the work's ids, with "Set by … on …" on hover;
 * one badge per id whatever claims it (a linked id Jellyfin reports too is still one id). Beside them,
 * where the link stands against Jellyfin ("Identified in Jellyfin"), which the closed card shows as well
 * while the owner has something to do or to wait for ("Not identified yet", "Identifying…"); so does it a
 * warning when Jellyfin holds a third TMDb id. A work linked as an episode of a show says so beside its
 * source. The Library page puts its "TMDb…" action at the end of the row.
 *
 * MAM-35 — beside the title block, the work's own picture from its library (LibraryPoster), or a film or
 * TV icon when it has none; on the Search page's cards too. A series shows the series' picture, and the
 * episodes inside an opened season show none (SeriesSeasons).
 */
export function LibraryWorkCard({ work, evidence, headingLevel = 2, episodeFilters, actions }: LibraryWorkCardProps) {
  const { t } = useTranslation(['library', 'libraryLinks'])
  const titleId = useId()
  const detailsId = useId()
  const narrow = useNarrowScreen()
  const [open, setOpen] = useState(false)
  const link = work.link
  // An identification seen under way keeps its badge once it ends: the end is what the owner waits for,
  // and a badge that just went would leave it unsaid.
  const underWay = link?.underWay === true
  const [followed, setFollowed] = useState(underWay)
  if (underWay && !followed) setFollowed(true)
  const showLinkState = link !== null && (underWay || followed || linkNeedsOwner(link))
  const hasWarnings = showLinkState || (link !== null && link.conflictingValue !== null) || work.missingIdentifiers.length > 0
  const showOriginalTitle = work.originalTitle !== null && work.originalTitle !== work.title
  const place = work.episode === null ? null : episodePlace(work.episode)
  const Heading = headingLevel === 3 ? 'h3' : 'h2'
  const Chevron = open ? ChevronDown : ChevronRight
  const title = work.title ?? t('work.unknownTitle')

  const pressTitleBlock = (event: MouseEvent<HTMLDivElement>) => {
    // The chevron, and any control in the evidence, answers its own press.
    if ((event.target as Element).closest('button, a, input, select, label') !== null) return
    // The mouse let go at the end of a selection of the title, which opening the card would answer oddly.
    if (window.getSelection()?.isCollapsed === false) return
    setOpen(!open)
  }

  return (
    <article className="ui-card library-work" aria-labelledby={titleId}>
      <div className="library-work-header">
        <div className="library-work-lead" onClick={pressTitleBlock}>
          <button
            type="button"
            className="library-work-toggle"
            aria-labelledby={titleId}
            aria-expanded={open}
            aria-controls={open ? detailsId : undefined}
            onClick={() => setOpen(!open)}
          >
            <Chevron className="h-4 w-4" aria-hidden="true" />
          </button>
          <LibraryPoster url={work.posterUrl} title={title} kind={work.kind} />
          <div className="library-work-heading">
            <Heading id={titleId} className="ui-card-title library-work-title">{title}</Heading>
            <p className="library-work-meta">
              {work.kind === 'Series' && <span>{t('work.series')}</span>}
              {place !== null && <span>{place}</span>}
              <span>{work.year ?? t('work.unknownYear')}</span>
              {/* On a phone the title alone while the card is closed: the words before it would take the line. */}
              {showOriginalTitle && (
                <span>{narrow && !open ? work.originalTitle : t('work.originalTitle', { title: work.originalTitle })}</span>
              )}
            </p>
            {evidence}
            {/* The open card has the same facts below, version by version. */}
            {!open && <WorkFacts work={work} />}
          </div>
        </div>
        {(hasWarnings || actions !== undefined) && (
          <div className="library-work-side">
            {hasWarnings && (
              <ul className="library-work-ids library-work-warnings" aria-label={t('work.warnings')}>
                {link !== null && showLinkState && (
                  <li>
                    <LinkStateBadge state={link.writeState} error={link.writeError} identified={link.identified} />
                  </li>
                )}
                {link !== null && link.conflictingValue !== null && (
                  <li>
                    <span className="ui-badge library-badge-warning" title={t('libraryLinks:card.conflictHint')}>
                      <TriangleAlert className="h-3 w-3" aria-hidden="true" />
                      {t('libraryLinks:card.conflict', { library: link.conflictingValue, link: link.catalogId })}
                    </span>
                  </li>
                )}
                {work.missingIdentifiers.map((scheme) => (
                  <li key={scheme}>
                    <span className="ui-badge library-badge-warning">
                      <TriangleAlert className="h-3 w-3" aria-hidden="true" />
                      {t('work.missingIdentifier', { scheme: t(`schemes.${scheme}`) })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {actions !== undefined && <div className="library-work-actions">{actions}</div>}
          </div>
        )}
      </div>
      {open && (
        <WorkDetails
          id={detailsId}
          work={work}
          episodeFilters={episodeFilters}
          linkState={showLinkState ? null : link}
          narrow={narrow}
        />
      )}
    </article>
  )
}

/** Whether a link waits for the owner: not identified in Jellyfin, or lost there. */
function linkNeedsOwner(link: LibraryWorkLink): boolean {
  const state = linkBadgeOf(link.writeState, link.identified)
  return state === 'NotWritten' || state === 'Lost' || state === 'NotIdentified'
}

// ── the open card ──

/** The rest of a work: its ids and source, then its versions or its seasons. */
function WorkDetails({ id, work, episodeFilters, linkState, narrow }: {
  id: string
  work: LibraryWork
  episodeFilters: LibraryWorkCardProps['episodeFilters']
  /** The link whose state stands among the ids; null when there is none, or the row above shows it. */
  linkState: LibraryWorkLink | null
  /**
   * Owner's choice: on a phone the versions are always rows, as a table of several leaves a few
   * characters a column at 375px. library.css hides the switch at the same width; the stored choice
   * stays for a wider screen.
   */
  narrow: boolean
}) {
  const { t } = useTranslation(['library', 'libraryLinks', 'common'])
  const [view, setView] = useVersionsView()
  // ADR 0008 — a work holds the facts of one source only, so the first fact that names a source
  // names it; shown once on the card instead of on every version. MAM-34 — a library's fact only: a
  // series has no versions, and a linked id names the user who set it, or TMDb for its IMDb id.
  const source = work.versions.find((version) => version.sourceName)?.sourceName
    ?? work.identifiers.find((identifier) => identifier.sourceKind === 'MediaLibrary' && identifier.sourceName)?.sourceName
    ?? null
  const versions = work.versions.toSorted(compareVersions)
  const identifiers = groupIdentifiers(work.identifiers)
  const episodeLink = work.link?.target === 'ShowEpisode' ? work.link : null
  // One version has nothing to compare it with, so no table and no switch; nor have more than a
  // table can show.
  const comparable = versions.length > 1 && versions.length <= MAX_TABLE_VERSIONS

  /** Who claims an id, for its tooltip: "Reported by Home Jellyfin · Set by vasyl on 5 Oct 2026, 21:40". */
  const sourceText = (identifier: LibraryIdentifier) => {
    if (identifier.sourceKind === 'Person') {
      // The setter's name is the owner's to see (MAM-8's rule for who did what); a member reads "by hand".
      const time = identifier.setUtc === null ? null : formatDateTime(identifier.setUtc, INSTANT_FORMAT)
      if (identifier.sourceName !== null) {
        return time === null
          ? t('libraryLinks:card.setByUser', { user: identifier.sourceName })
          : t('libraryLinks:card.setBy', { user: identifier.sourceName, time })
      }
      return time === null ? t('libraryLinks:card.setByHandUndated') : t('libraryLinks:card.setByHand', { time })
    }
    return identifier.sourceName ? t('work.identifierSource', { source: identifier.sourceName }) : null
  }

  return (
    <div id={id} className="library-work-details">
      <div className="library-work-about">
        {(identifiers.length > 0 || linkState !== null) && (
          <ul className="library-work-ids" aria-label={t('work.identifiers')}>
            {identifiers.map((identifier) => {
              const sources = identifier.sources.flatMap((claim) => sourceText(claim) ?? [])
              return (
                <li key={groupedIdentifierKey(identifier)}>
                  <span
                    className="ui-badge ui-badge-outline"
                    title={sources.length > 0 ? sources.join(t('common:separator')) : undefined}
                  >
                    {t('work.identifier', { scheme: t(`schemes.${identifier.scheme}`), value: identifier.value })}
                  </span>
                </li>
              )
            })}
            {linkState !== null && (
              <li>
                <LinkStateBadge state={linkState.writeState} error={linkState.writeError} identified={linkState.identified} />
              </li>
            )}
          </ul>
        )}
        {(source !== null || episodeLink !== null) && (
          <p className="library-work-meta">
            {episodeLink !== null && <span>{episodeLinkLine(episodeLink)}</span>}
            {source !== null && <span>{t('work.from', { source })}</span>}
          </p>
        )}
        {comparable && (
          <div className="library-work-view">
            <SegmentedControl
              label={t('versions.view.label')}
              options={[
                { value: 'rows', label: t('versions.view.rows'), title: t('versions.view.rowsTitle'), icon: Rows3 },
                { value: 'table', label: t('versions.view.table'), title: t('versions.view.tableTitle'), icon: Table2 },
              ]}
              value={view}
              onChange={setView}
              showLabels
            />
          </div>
        )}
      </div>
      {work.kind === 'Series' ? (
        work.seasons !== null && work.seasons.length > 0
          ? <SeriesSeasons seriesId={work.id} seasons={work.seasons} filters={episodeFilters} openLoneSeason />
          : <p className="settings-muted">{t('work.noEpisodes')}</p>
      ) : versions.length === 0 ? (
        <p className="settings-muted">{t('work.noVersions')}</p>
      ) : comparable && view === 'table' && !narrow ? (
        <VersionTable versions={versions} />
      ) : (
        <WorkVersionRows versions={versions} />
      )}
    </div>
  )
}

/**
 * MAM-34 — a work linked as an episode of a TMDb show: "Episode of Планета Земля · S1 E8", the season
 * alone when no episode was given, the show alone when neither was.
 */
function episodeLinkLine(link: LibraryWorkLink): string {
  const show = link.catalogTitle ?? i18n.t('libraryLinks:card.showFallback', { id: link.catalogId })
  if (link.seasonNumber === null) return i18n.t('libraryLinks:card.episodeShow', { show })
  if (link.episodeNumber === null) return i18n.t('libraryLinks:card.episodeSeason', { show, season: link.seasonNumber })
  return i18n.t('libraryLinks:card.episode', { show, season: link.seasonNumber, episode: link.episodeNumber })
}
