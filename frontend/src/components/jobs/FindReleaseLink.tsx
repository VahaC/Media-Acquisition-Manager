import { Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import '@/styles/settings-list.css' // .settings-actions — the row of actions it stands in
import '@/styles/jobs.css' // .jobs-actions — its label stays on a phone

/**
 * The step on from a failed download: the Search page, searching for the same work. `searchText` is the
 * server's (DownloadJob.searchText): the work's title with its year, or what is left of a release's name
 * that gives neither.
 */
export function FindReleaseLink({ searchText }: { searchText: string }) {
  const { t } = useTranslation('jobs')

  return (
    <Button asChild variant="outline" size="sm">
      <Link to={`/search?${new URLSearchParams({ q: searchText })}`} title={t('findRelease.title', { text: searchText })}>
        <Search className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="label-text">{t('findRelease.action')}</span>
      </Link>
    </Button>
  )
}
