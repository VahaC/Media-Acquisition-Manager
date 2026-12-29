import { Info } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useLibrarySources } from '@/lib/queries'
import { hasSyncedLibrary } from '@/lib/setup-steps'
import '@/styles/home.css' // .home-line — the one line

/**
 * For everyone but the owner, while no library has been synced: that the owner still has to finish
 * the setup, so an empty app doesn't read as a broken one. The library is all a member may read of the
 * setup (the settings answer them 403); a failed load is the Library card's to report.
 */
export function SetupNote() {
  const { t } = useTranslation('home')
  const { data } = useLibrarySources()

  if (!data || hasSyncedLibrary(data)) return null

  return (
    <p className="home-line">
      <Info className="h-4 w-4" aria-hidden="true" />
      {t('setup.memberNote')}
    </p>
  )
}
