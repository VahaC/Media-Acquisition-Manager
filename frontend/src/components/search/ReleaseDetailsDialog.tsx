import { useId, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { SeriesSeasons } from '@/components/library/SeriesSeasons'
import { VersionItem } from '@/components/library/VersionItem'
import { ClaimedQuality } from '@/components/search/ClaimedQuality'
import { MatchBadges } from '@/components/search/MatchBadges'
import { ReleaseSourceLink } from '@/components/search/ReleaseSourceLink'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { formatDateTime, formatFileSize, formatNumber } from '@/lib/format'
import { compareVersions } from '@/lib/library-versions'
import { claimedEpisodeRange, claimedSeasons } from '@/lib/release-claims'
import type { LibraryMatch, LibraryWork, ReleaseLibraryMatch, ReleaseWorkClaim, SearchRelease } from '@/lib/types'
import '@/styles/settings-list.css' // .settings-muted — the "nothing here" lines
import '@/styles/settings-dialog.css' // .settings-dialog* — the one scrolling body above the buttons
import '@/styles/library.css' // .library-work-meta, .library-versions — a work's line and its versions
import '@/styles/search.css' // .search-details-* — the two columns, the facts and the works; .search-release-description

interface ReleaseDetailsDialogProps {
  release: SearchRelease
  /**
   * Every work the search lists, the ones listed by words too (MAM-12): the works the release's own
   * matches point at.
   */
  library: LibraryMatch[]
  /**
   * Closes the dialog and opens the one that sends the release to a download client, which gives the
   * focus back to `opener`, the row's button this dialog was opened from.
   */
  onDownload: (opener: Element | null) => void
  onClose: () => void
}

/**
 * MAM-12 — one release in full, beside the library copies it may be. On the left, what the listing
 * says: its facts, what its title claims about its quality, what the title was read as (its titles
 * and year — the part matched against the library) and the ids the listing gives. On the right,
 * every library work the release matches, strongest first with why, and that work's versions with
 * the facts the app verified — the Library page's own blocks — so a claim and a fact can be
 * compared before anything is downloaded. Two columns on a wide screen, stacked on a phone.
 *
 * MAM-32 — a TV release says it is listed as TV, its title is read with its span of years and the
 * seasons or episodes it claims, and a series it matches shows how many of those episodes the
 * library holds, with its seasons opening to their episodes as on the Library page.
 *
 * MAM-33 — under its title, the listing's own description when it gives one.
 *
 * MAM-30 — and what that description was read as, beside what the title was: the library matches
 * read both (a Jackett title can be the English part alone, its description the Ukrainian one too).
 *
 * The parent mounts it only while it is open. Its body is the one scroller; under it Download first,
 * so the release read about here is sent from here, and Close last.
 */
export function ReleaseDetailsDialog({ release, library, onDownload, onClose }: ReleaseDetailsDialogProps) {
  const { t } = useTranslation(['search', 'library', 'common'])
  const listingId = useId()
  const libraryId = useId()
  const { claimedWork, descriptionWork } = release
  const episodes = claimedWork.episodes
  // A match whose work the search no longer lists (the library was synced since) has nothing to show.
  const matches = release.libraryMatches.flatMap((match) => {
    const work = library.find((candidate) => candidate.work.id === match.workId)?.work
    return work ? [{ match, work }] : []
  })
  const unknown = t('details.unknown')
  // The row's button, to give the focus back to on close, as RecommendationOverviewDialog does.
  const [opener] = useState(() => document.activeElement)
  // Closed by Download, the focus belongs to the dialog that opens in its place.
  const toDownload = useRef(false)

  const download = () => {
    toDownload.current = true
    onDownload(opener)
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent
        className="settings-dialog search-details-dialog"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (!toDownload.current && opener instanceof HTMLElement) opener.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle className="search-details-title">{release.title}</DialogTitle>
          {/* MAM-33 — Toloka's own topic title, which names the work in Ukrainian too. */}
          {release.description !== null && <p className="search-release-description">{release.description}</p>}
          <DialogDescription>{t('details.description', { source: release.sourceName })}</DialogDescription>
        </DialogHeader>
        <div className="settings-dialog-body search-details-body">
          <section className="search-details-column" aria-labelledby={listingId}>
            <h3 id={listingId} className="search-details-heading">{t('details.listing')}</h3>
            <dl className="search-details-facts">
              <dt>{t('details.source')}</dt>
              <dd>{release.sourceName}</dd>
              <dt>{t('details.size')}</dt>
              <dd>{release.sizeBytes === null ? unknown : formatFileSize(release.sizeBytes)}</dd>
              <dt>{t('details.seeders')}</dt>
              <dd>{release.seeders === null ? unknown : formatNumber(release.seeders)}</dd>
              <dt>{t('details.peers')}</dt>
              <dd>{release.peers === null ? unknown : formatNumber(release.peers)}</dd>
              <dt>{t('details.published')}</dt>
              <dd>{release.publishedUtc === null ? unknown : formatDateTime(release.publishedUtc)}</dd>
              <dt>{t('details.kind')}</dt>
              <dd>{t(`details.kinds.${release.kind}`)}</dd>
              <dt>{t('details.payload')}</dt>
              {/* MAM-10 — a gateway's link can turn out to be a magnet, so the listing doesn't always say. */}
              <dd>{release.payloadKind === null ? t('details.payloadUnknown') : t(`details.payloadKind.${release.payloadKind}`)}</dd>
            </dl>
            <ClaimedQuality claimed={release.claimed} kind={release.kind} episodes={episodes} />

            <h3 className="search-details-heading">{t('details.readAs')}</h3>
            {claimedWork.titles.length === 0
              ? <p className="settings-muted">{t('details.noClaimedWork')}</p>
              : <ClaimedWorkFacts claim={claimedWork} />}

            {/* MAM-30 — `!= null`: a server older than the field leaves it out rather than null. */}
            {descriptionWork != null && (
              <>
                <h3 className="search-details-heading">{t('details.readAsDescription')}</h3>
                {descriptionWork.titles.length === 0
                  ? <p className="settings-muted">{t('details.noDescriptionWork')}</p>
                  : <ClaimedWorkFacts claim={descriptionWork} />}
              </>
            )}

            <h3 className="search-details-heading">{t('details.identifiers')}</h3>
            {release.identifiers.length === 0 ? (
              <p className="settings-muted">{t('details.noIdentifiers')}</p>
            ) : (
              <ul className="search-badges" aria-label={t('details.identifiers')}>
                {release.identifiers.map((identifier) => (
                  <li key={`${identifier.scheme}:${identifier.value}`}>
                    <span className="ui-badge ui-badge-outline">
                      {t('library:work.identifier', { scheme: t(`library:schemes.${identifier.scheme}`), value: identifier.value })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="search-details-column" aria-labelledby={libraryId}>
            <h3 id={libraryId} className="search-details-heading">{t('details.library')}</h3>
            {matches.length === 0
              ? <p className="settings-muted">{t('details.noLibrary')}</p>
              : matches.map(({ match, work }) => <MatchedWork key={work.id} match={match} work={work} />)}
          </section>
        </div>
        <DialogFooter>
          <Button type="button" onClick={download}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {t('release.download')}
          </Button>
          <ReleaseSourceLink url={release.sourcePageUrl} size="default" />
          <Button type="button" variant="outline" onClick={onClose}>{t('common:close')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ── what a text of the listing was read as ──

/**
 * The titles, the year (a span for a series), and the seasons and episodes a claim names: what the
 * title, or (MAM-30) the description, was read as.
 */
function ClaimedWorkFacts({ claim }: { claim: ReleaseWorkClaim }) {
  const { t } = useTranslation(['search', 'common'])
  const { episodes } = claim
  const episodeRange = episodes === null ? null : claimedEpisodeRange(episodes)

  return (
    <dl className="search-details-facts">
      <dt>{t('details.titles')}</dt>
      <dd>{claim.titles.join(t('common:separator'))}</dd>
      <dt>{t('details.year')}</dt>
      <dd>
        {claim.year === null
          ? t('details.unknown')
          : claim.lastYear === null
            ? claim.year
            : t('details.yearSpan', { first: claim.year, last: claim.lastYear })}
      </dd>
      {episodes !== null && (
        <>
          <dt>{t('details.seasons')}</dt>
          <dd>{claimedSeasons(episodes)}</dd>
        </>
      )}
      {episodeRange !== null && (
        <>
          <dt>{t('details.episodes')}</dt>
          <dd>{episodeRange}</dd>
        </>
      )}
    </dl>
  )
}

// ── one library work the release matches ──

/**
 * The work's title and year, why the release matched it, and its versions as the Library page shows
 * them — MAM-32: a series' seasons, which open to their episodes and their versions.
 */
function MatchedWork({ match, work }: { match: ReleaseLibraryMatch; work: LibraryWork }) {
  const { t } = useTranslation('library')
  const titleId = useId()
  const versions = work.versions.toSorted(compareVersions)
  const showOriginalTitle = work.originalTitle !== null && work.originalTitle !== work.title

  return (
    <section className="search-details-work" aria-labelledby={titleId}>
      <h4 id={titleId} className="search-details-work-title">{work.title ?? t('work.unknownTitle')}</h4>
      <p className="library-work-meta">
        {work.kind === 'Series' && <span>{t('work.series')}</span>}
        {showOriginalTitle && <span>{t('work.originalTitle', { title: work.originalTitle })}</span>}
        <span>{work.year ?? t('work.unknownYear')}</span>
      </p>
      <MatchBadges
        evidence={match.evidence}
        conflictingSchemes={match.conflictingSchemes}
        heldEpisodeCount={match.heldEpisodeCount}
      />
      {work.kind === 'Series' ? (
        work.seasons !== null && work.seasons.length > 0
          ? <SeriesSeasons seriesId={work.id} seasons={work.seasons} />
          : <p className="settings-muted">{t('work.noEpisodes')}</p>
      ) : versions.length === 0 ? (
        <p className="settings-muted">{t('work.noVersions')}</p>
      ) : (
        <ul className="library-versions" aria-label={t('work.versions')}>
          {versions.map((version) => <VersionItem key={version.id} version={version} />)}
        </ul>
      )}
    </section>
  )
}
