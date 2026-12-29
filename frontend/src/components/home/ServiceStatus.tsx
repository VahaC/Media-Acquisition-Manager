import { useId } from 'react'
import { CircleAlert, CircleCheck, CircleX } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Banner } from '@/components/shared/Banner'
import { ErrorState } from '@/components/shared/ErrorState'
import { RetryButton } from '@/components/shared/RetryButton'
import { HEALTH_STATUS_TEXT } from '@/lib/health-status'
import type { useReadiness } from '@/lib/queries'
import type { HealthReport, HealthStatus } from '@/lib/types'
import { useLoadRetry } from '@/lib/use-load-retry'
import { cn, getApiErrorMessage } from '@/lib/utils'
import '@/styles/home.css' // .home-status* — the line, and the card of a server that isn't well

/**
 * Whether the server is ready to work (`GET /api/health/ready`, polled every minute): a small line
 * while all is well, a card that lists the failing checks when it isn't. The page puts the one last
 * and the other first, so it holds the query and passes it in.
 */
export function ServiceStatus({ readiness }: { readiness: ReturnType<typeof useReadiness> }) {
  const { t } = useTranslation('home')
  const { data, error } = readiness
  // MAM-16 — the report is polled every minute, failed or not: the first failure stays on screen
  // through those polls rather than blinking to "Loading…" each time.
  const load = useLoadRetry(readiness)

  if (load.error) {
    return (
      <ErrorState title={t('status.loadFailed')} onRetry={load.retry} retrying={load.retrying}>
        {getApiErrorMessage(load.error)}
      </ErrorState>
    )
  }
  // The blocks above it already say Loading…, and the line comes in under them, where nothing moves.
  if (!data) return null

  return (
    <>
      {error && (
        <Banner action={<RetryButton onRetry={() => readiness.refetch()} />}>
          {t('status.refreshFailed')}{' '}
          {getApiErrorMessage(error)}
        </Banner>
      )}
      <ReadinessSummary report={data} />
    </>
  )
}

// ── readiness summary ──

// A check's description is the API's own sentence, in the language the page runs in (MAM-47), and is
// shown as sent, like every API message; only the fallback for a check without one is UI text.
function ReadinessSummary({ report }: { report: HealthReport }) {
  const { t } = useTranslation('home')
  const titleId = useId()
  const failing = report.checks.filter((check) => check.status !== 'Healthy')
  const well = report.status === 'Healthy'

  return (
    <section className={cn('home-status', !well && 'ui-card home-card')} data-status={report.status} aria-labelledby={titleId}>
      <div className="home-status-line">
        <StatusIcon status={report.status} />
        <h2 id={titleId} className="home-status-title">{t('status.title')}</h2>
        <p>{t(HEALTH_STATUS_TEXT[report.status])}</p>
      </div>
      {failing.length > 0 && (
        <ul className="home-status-checks">
          {failing.map((check) => (
            <li key={check.name}>{check.description ?? t('status.checkFailed', { name: check.name })}</li>
          ))}
        </ul>
      )}
    </section>
  )
}

function StatusIcon({ status }: { status: HealthStatus }) {
  switch (status) {
    case 'Healthy':
      return <CircleCheck className="h-4 w-4" aria-hidden="true" />
    case 'Degraded':
      return <CircleAlert className="h-4 w-4" aria-hidden="true" />
    case 'Unhealthy':
      return <CircleX className="h-4 w-4" aria-hidden="true" />
  }
}
