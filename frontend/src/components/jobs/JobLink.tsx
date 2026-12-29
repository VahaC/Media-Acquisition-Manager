import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import type { JobOrigin } from '@/lib/download-jobs'
import type { DownloadJob } from '@/lib/types'
import { cn } from '@/lib/utils'
import '@/styles/library.css' // .library-link — the link's colour and underline

/**
 * A link from the Jobs list to a job's page. It carries the list's tab and page along, so the page's own
 * way back leads to them (jobsListAddress), as the browser's Back does.
 */
export function JobLink({ job, className, children }: { job: DownloadJob; className?: string; children: ReactNode }) {
  const { search } = useLocation()

  return (
    <Link className={cn('library-link', className)} to={`/jobs/${job.id}`} state={{ jobsSearch: search } satisfies JobOrigin}>
      {children}
    </Link>
  )
}
