import { useEffect, useId, type ReactNode } from 'react'
import { CircleCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { JobDownloadSummary } from '@/components/jobs/JobDownloadSummary'
import { ReplacementSummary } from '@/components/jobs/ReplacementSummary'
import { Banner } from '@/components/shared/Banner'
import { ErrorState } from '@/components/shared/ErrorState'
import { RetryButton } from '@/components/shared/RetryButton'
import { useAuthStore } from '@/lib/auth-store'
import { isJobFollowed } from '@/lib/download-jobs'
import { formatNumber } from '@/lib/format'
import { useDownloadJobs, useJobCounts } from '@/lib/queries'
import type { DownloadJob } from '@/lib/types'
import { useLoadRetry } from '@/lib/use-load-retry'
import { getApiErrorMessage } from '@/lib/utils'
import '@/styles/library.css' // .library-link — the job's title and the link to its tab
import '@/styles/home.css' // .home-card*, .home-job*, .home-line — the cards, their rows and the calm line

/** The two of the Jobs page's tabs the home page shows the top of. */
type JobsView = 'NeedsYou' | 'InProgress'

/** How many jobs each card names; its link leads to the rest. */
const SHOWN_JOBS = 3

type JobsQuery = ReturnType<typeof useDownloadJobs>

/**
 * What waits for the user, then what the app is working on now: the first jobs of the Jobs page's
 * Needs you and In progress tabs, each leading to its job. With nothing waiting, one calm line stands
 * in the first card's place and says so for both; nothing in progress shows no card.
 *
 * Each list loads and fails on its own. The one in progress asks again every 2 s by itself; a job
 * that ends there to wait for the user, or one that arrives from another page or tab, moves the
 * counts every answer carries, and the list that shows another count is asked for again.
 */
export function JobsNow() {
  const { t } = useTranslation(['home', 'common'])
  const needsYou = useDownloadJobs({ view: 'NeedsYou', page: 1, pageSize: SHOWN_JOBS })
  const inProgress = useDownloadJobs({ view: 'InProgress', page: 1, pageSize: SHOWN_JOBS })
  const counts = useJobCounts()
  const [newest] = [counts, needsYou, inProgress]
    .filter((query) => query.data !== undefined)
    .toSorted((one, other) => other.dataUpdatedAt - one.dataUpdatedAt)
  useAskAgainWhenCountMoves(needsYou, 'needsYouCount', newest)
  useAskAgainWhenCountMoves(inProgress, 'inProgressCount', newest)

  return (
    <>
      <JobsCard
        view="NeedsYou"
        jobs={needsYou}
        loading={<p className="home-line">{t('common:loading')}</p>}
        empty={(
          <p className="home-line">
            <CircleCheck className="h-4 w-4" aria-hidden="true" />
            {inProgress.data?.totalCount === 0 ? t('jobs.allQuiet') : t('jobs.noneNeedsYou')}
          </p>
        )}
      />
      {/* Nothing while it loads: the line above already says Loading…, and a second one would only come and go. */}
      <JobsCard view="InProgress" jobs={inProgress} loading={null} empty={null} />
    </>
  )
}

/** Asks `jobs` again when the newest answer counts its jobs otherwise than its own did. */
function useAskAgainWhenCountMoves(
  jobs: JobsQuery,
  countKey: 'needsYouCount' | 'inProgressCount',
  newest: Pick<ReturnType<typeof useJobCounts>, 'data' | 'dataUpdatedAt'> | undefined,
) {
  const { data, dataUpdatedAt, refetch } = jobs
  const countedAt = newest?.dataUpdatedAt ?? 0
  const behind = data !== undefined && countedAt > dataUpdatedAt && newest?.data?.[countKey] !== data[countKey]

  useEffect(() => {
    // A request already on its way is left to answer: cancelled by each newer count, it might never.
    if (behind) void refetch({ cancelRefetch: false })
  }, [behind, countedAt, refetch])
}

// ── one list ──

interface JobsCardProps {
  view: JobsView
  jobs: JobsQuery
  loading: ReactNode
  /** In the card's place when the list is empty. */
  empty: ReactNode
}

function JobsCard({ view, jobs, loading, empty }: JobsCardProps) {
  const { t } = useTranslation('home')
  const titleId = useId()
  const { data, error } = jobs
  const load = useLoadRetry(jobs)

  if (load.error) {
    return (
      <ErrorState title={t(`jobs.loadFailed.${view}`)} onRetry={load.retry} retrying={load.retrying}>
        {getApiErrorMessage(load.error)}
      </ErrorState>
    )
  }
  if (!data) return loading

  const refreshFailed = error && (
    <Banner action={<RetryButton onRetry={() => jobs.refetch()} />}>
      {t('jobs.refreshFailed')}{' '}
      {getApiErrorMessage(error)}
    </Banner>
  )
  if (data.items.length === 0) return <>{refreshFailed}{empty}</>

  return (
    <section className="ui-card home-card" aria-labelledby={titleId}>
      <div className="home-card-head">
        <h2 id={titleId} className="ui-card-title">
          {t(`jobs.title.${view}`, { value: formatNumber(data.totalCount) })}
        </h2>
        <Link className="library-link" to={`/jobs?tab=${view}`}>{t(`jobs.all.${view}`)}</Link>
      </div>
      {refreshFailed}
      <ul className="home-jobs">
        {data.items.map((job) => <JobRow key={job.id} job={job} />)}
      </ul>
    </section>
  )
}

/**
 * A job's name and, in the Jobs page's own words, why it is on the list: where its download stands, or
 * — once that is done — its replacement of old copies, which only the owner's jobs carry.
 */
function JobRow({ job }: { job: DownloadJob }) {
  const isOwner = useAuthStore((state) => state.user?.isOwner === true)
  const replacement = isOwner && !isJobFollowed(job.status) ? job.replacement : null

  return (
    <li className="home-job">
      {/* A release's whole title can run to several lines; the hover has what the two shown leave out. */}
      <Link className="library-link home-job-title" to={`/jobs/${job.id}`} title={job.releaseTitle}>{job.releaseTitle}</Link>
      {replacement === null ? <JobDownloadSummary job={job} /> : <ReplacementSummary replacement={replacement} />}
    </li>
  )
}
