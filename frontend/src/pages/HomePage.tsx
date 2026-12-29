import { useTranslation } from 'react-i18next'
import { JobsNow } from '@/components/home/JobsNow'
import { LibraryCard } from '@/components/home/LibraryCard'
import { ServiceStatus } from '@/components/home/ServiceStatus'
import { SetupNote } from '@/components/home/SetupNote'
import { SetupSteps } from '@/components/home/SetupSteps'
import { useAuthStore } from '@/lib/auth-store'
import { useReadiness } from '@/lib/queries'
import '@/styles/home.css' // .home-page, .home-title — this page's layout

/**
 * The landing page, for "what now?": what is still to set up (the owner's steps, or a line for
 * everyone else), the jobs that wait for the user and the ones under way, how the library stands, and
 * whether the server is ready. Each block loads, fails and is retried on its own.
 */
export function HomePage() {
  const { t } = useTranslation('home')
  const isOwner = useAuthStore((state) => state.user?.isOwner === true)
  const readiness = useReadiness()
  // A server that isn't well may be why something below is missing or wrong, so it comes first then.
  const unwell = readiness.data !== undefined && readiness.data.status !== 'Healthy'

  return (
    <div className="home-page">
      <h1 className="home-title">{t('title')}</h1>
      {unwell && <ServiceStatus readiness={readiness} />}
      {isOwner ? <SetupSteps /> : <SetupNote />}
      <JobsNow />
      <LibraryCard />
      {!unwell && <ServiceStatus readiness={readiness} />}
    </div>
  )
}
