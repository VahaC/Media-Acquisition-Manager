import { useId } from 'react'
import { Circle, CircleCheck, Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Banner } from '@/components/shared/Banner'
import { ErrorState } from '@/components/shared/ErrorState'
import { RetryButton } from '@/components/shared/RetryButton'
import { Button } from '@/components/ui/button'
import { formatNumber } from '@/lib/format'
import { useDestinations, useIntegrations, useLibrarySources } from '@/lib/queries'
import { isSetupIncomplete, SETUP_PAGE_PATHS, setupSteps, type SetupStep } from '@/lib/setup-steps'
import { useLoadRetry } from '@/lib/use-load-retry'
import { getApiErrorMessage, retryCanHelp } from '@/lib/utils'
import '@/styles/home.css' // .home-step* — the numbered list, its icons and buttons

/** Everything there is, in one page of the longest length the API takes: an installation has a handful. */
const EVERYTHING = { page: 1, pageSize: 100 }

/**
 * For the installation owner: what the app still needs before it can work, each step with what it is
 * for and the way to the page where it is done. On screen only while a required step is missing;
 * nothing takes its place while that isn't known, as on nearly every visit there is nothing to say.
 *
 * Mounted for the owner only: the integrations and the destinations answer anyone else with a 403.
 * Whether a media folder is allowed comes with the library's sources, so the media folders themselves
 * aren't asked for. A failed load of the sources is the Library card's to report.
 */
export function SetupSteps() {
  const { t } = useTranslation('home')
  const titleId = useId()
  const integrations = useIntegrations(EVERYTHING)
  const destinations = useDestinations(EVERYTHING)
  const { data: sources } = useLibrarySources()
  const integrationsLoad = useLoadRetry(integrations)
  const destinationsLoad = useLoadRetry(destinations)
  const failedLoads = [integrationsLoad, destinationsLoad].filter((load) => load.error !== null)

  if (failedLoads.length > 0) {
    const retry = () => failedLoads.forEach((load) => load.retry())
    return (
      <ErrorState
        title={t('setup.loadFailed')}
        onRetry={failedLoads.some((load) => retryCanHelp(load.error)) ? retry : undefined}
        retrying={failedLoads.some((load) => load.retrying)}
      >
        {getApiErrorMessage(failedLoads[0].error)}
      </ErrorState>
    )
  }

  if (!integrations.data || !destinations.data || !sources) return null

  const steps = setupSteps({ integrations: integrations.data.items, destinations: destinations.data.items, sources })
  if (!isSetupIncomplete(steps)) return null

  const required = steps.filter((step) => !step.optional)
  const next = required.find((step) => step.state === 'toDo')
  const refreshError = integrations.error ?? destinations.error

  return (
    <section className="ui-card home-card" aria-labelledby={titleId}>
      <div className="home-card-head">
        <h2 id={titleId} className="ui-card-title">{t('setup.title')}</h2>
        <p className="home-muted">
          {t('setup.progress', {
            done: formatNumber(required.filter((step) => step.state === 'done').length),
            total: formatNumber(required.length),
          })}
        </p>
      </div>
      {refreshError && (
        <Banner action={<RetryButton onRetry={() => Promise.all([integrations.refetch(), destinations.refetch()])} />}>
          {t('setup.refreshFailed')}{' '}
          {getApiErrorMessage(refreshError)}
        </Banner>
      )}
      <ol className="home-steps">
        {steps.map((step) => <StepRow key={step.key} step={step} isNext={step === next} />)}
      </ol>
    </section>
  )
}

// ── one step ──

/** A step's state, icon and words, what it is for while it isn't done, and the way to do it. */
function StepRow({ step, isNext }: { step: SetupStep; isNext: boolean }) {
  const { t } = useTranslation('home')

  return (
    <li className="home-step" data-state={step.state}>
      <StepIcon state={step.state} />
      <div className="home-step-text">
        <p className="home-step-title">
          {t(`setup.steps.${step.key}.title`)}
          {step.optional && <span className="ui-badge ui-badge-secondary">{t('setup.optional')}</span>}
        </p>
        {step.state !== 'done' && (
          <p className="home-muted">
            {step.switchedOffName === null
              ? t(`setup.steps.${step.key}.purpose`)
              : t('setup.switchedOff', { name: step.switchedOffName })}
          </p>
        )}
      </div>
      {step.state === 'toDo' ? (
        // One filled button on the card: the step to do next. The others stay reachable in any order.
        <Button asChild variant={isNext ? 'default' : 'outline'} size="sm" className="home-step-action">
          <Link to={SETUP_PAGE_PATHS[step.page]}>{t(`setup.open.${step.page}`)}</Link>
        </Button>
      ) : (
        <span className="home-muted home-step-action">{t(`setup.state.${step.state}`)}</span>
      )}
    </li>
  )
}

function StepIcon({ state }: { state: SetupStep['state'] }) {
  switch (state) {
    case 'done':
      return <CircleCheck className="h-4 w-4" aria-hidden="true" />
    case 'underWay':
      return <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
    case 'toDo':
      return <Circle className="h-4 w-4" aria-hidden="true" />
  }
}
