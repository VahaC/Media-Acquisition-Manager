import { useId } from 'react'
import type { TFunction } from 'i18next'
import { CircleAlert, CircleCheck, CircleDashed, Loader2, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Banner } from '@/components/shared/Banner'
import { ErrorState } from '@/components/shared/ErrorState'
import { RetryButton } from '@/components/shared/RetryButton'
import { useAuthStore } from '@/lib/auth-store'
import { formatDateTime, formatFileSize, formatNumber } from '@/lib/format'
import { isSyncUnderWay } from '@/lib/library-runs'
import { useLibrarySources } from '@/lib/queries'
import { hasSyncedLibrary } from '@/lib/setup-steps'
import type { LibrarySource, LibrarySyncRun, LibrarySyncStatus } from '@/lib/types'
import { useLoadRetry } from '@/lib/use-load-retry'
import { cn, getApiErrorMessage } from '@/lib/utils'
import '@/styles/library.css' // .library-link, .library-source-status — the link and each library's status line
import '@/styles/home.css' // .home-card*, .home-library* — the card and its rows

/** Date and time without the seconds, as the Library's sync lines show an instant. */
const INSTANT_FORMAT: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' }

const STATUS_ICONS: Record<LibrarySyncStatus, LucideIcon> = {
  Queued: Loader2,
  Running: Loader2,
  Succeeded: CircleCheck,
  Failed: CircleAlert,
}

/**
 * Each media library in a line or two: how its last sync ended or how far the one under way is
 * (polled by the query meanwhile), and what it holds. The counts are the last good sync's own, so
 * nothing more is asked for them.
 *
 * No card without a library: the setup steps say so to the owner, and a member — who can't sync one
 * either, so sees none until its first sync — reads the line that the setup isn't finished.
 */
export function LibraryCard() {
  const { t } = useTranslation('home')
  const isOwner = useAuthStore((state) => state.user?.isOwner === true)
  const titleId = useId()
  const sources = useLibrarySources()
  const { data, error } = sources
  const load = useLoadRetry(sources)

  if (load.error) {
    return (
      <ErrorState title={t('library.loadFailed')} onRetry={load.retry} retrying={load.retrying}>
        {getApiErrorMessage(load.error)}
      </ErrorState>
    )
  }
  if (!data || data.items.length === 0 || (!isOwner && !hasSyncedLibrary(data))) return null

  return (
    <section className="ui-card home-card" aria-labelledby={titleId}>
      <div className="home-card-head">
        <h2 id={titleId} className="ui-card-title">{t('library.title')}</h2>
        <Link className="library-link" to="/library">{t('library.open')}</Link>
      </div>
      {error && (
        <Banner action={<RetryButton onRetry={() => sources.refetch()} />}>
          {t('library.refreshFailed')}{' '}
          {getApiErrorMessage(error)}
        </Banner>
      )}
      <ul className="home-libraries">
        {data.items.map((source) => <LibraryRow key={source.integrationId} source={source} />)}
      </ul>
    </section>
  )
}

// ── one library ──

function LibraryRow({ source }: { source: LibrarySource }) {
  const { t } = useTranslation(['home', 'common'])
  const usable = source.isEnabled && source.canReadLibrary
  const run = usable ? source.latestRun : null
  const Icon = run === null ? CircleDashed : STATUS_ICONS[run.status]
  const status = usable
    ? syncWords(run, t)
    : source.isEnabled ? t('library.cannotRead') : t('library.switchedOff')
  const synced = source.lastSucceededRun

  return (
    <li className="home-library">
      <p className="library-source-status" data-status={run?.status}>
        <Icon className={cn('h-3.5 w-3.5', isSyncUnderWay(run) && 'animate-spin')} aria-hidden="true" />
        {/* A failure's sentence can be long: two lines here, all of it on hover and on the Library page. */}
        <span className="home-clamp" title={status}>
          <strong className="home-library-name">{source.name}</strong>{t('common:separator')}{status}
        </span>
      </p>
      {synced !== null && (
        <p className="home-muted home-library-facts">
          {[
            // While the last sync isn't the one on show, the facts say which one they are of.
            synced.id === run?.id ? null : t('library.asSynced', { time: endedAt(synced) }),
            synced.worksCount === null
              ? null
              : t('library.works', { count: synced.worksCount, value: formatNumber(synced.worksCount) }),
            synced.seriesCount === null
              ? null
              : t('library.series', { count: synced.seriesCount, value: formatNumber(synced.seriesCount) }),
            source.space.fileCount === 0 ? null : t('library.size', { size: formatFileSize(source.space.sizeBytes) }),
          ].filter((fact) => fact !== null).join(t('common:separator'))}
        </p>
      )}
    </li>
  )
}

/** When a run ended; a finished run always has it, the request time stands in otherwise. */
const endedAt = (run: LibrarySyncRun) => formatDateTime(run.finishedUtc ?? run.createdUtc, INSTANT_FORMAT)

function syncWords(run: LibrarySyncRun | null, t: TFunction<['home', 'common']>): string {
  if (run === null) return t('library.neverSynced')
  switch (run.status) {
    case 'Queued':
      return t('library.queued')
    case 'Running':
      return run.itemsTotal === null
        ? t('library.syncing')
        : t('library.syncingProgress', { read: formatNumber(run.itemsRead), total: formatNumber(run.itemsTotal) })
    case 'Succeeded':
      return t('library.synced', { time: endedAt(run) })
    case 'Failed':
      // Only the owner gets the reason; the API leaves it out for everyone else.
      return run.error === null
        ? t('library.failedHidden', { time: endedAt(run) })
        : t('library.failed', { time: endedAt(run), error: run.error })
  }
}
