import { Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ActionButton } from '@/components/shared/ActionButton'
import { useSettleDownload } from '@/lib/queries'
import type { DownloadJob } from '@/lib/types'
import { getApiErrorMessage } from '@/lib/utils'
import '@/styles/settings-list.css' // .settings-actions — the row of actions it stands in
import '@/styles/jobs.css' // .jobs-actions — its label stays on a phone

interface SettleFailureButtonProps {
  /** A failed job still under Needs you (awaitsSettling). */
  job: DownloadJob
  /** It is about to be sent: the page clears its last news. */
  onStart: () => void
  /** The job is under Finished now, and the page's data has it there: the button has gone, or goes with the next render. */
  onDone: () => void
  /** It was refused or failed: the page shows `message` in a banner. */
  onError: (message: string) => void
}

/**
 * Moves a failed job from Needs you to Finished once its user has seen why it failed. No confirmation:
 * nothing is deleted, and the job stays listed as Failed.
 */
export function SettleFailureButton({ job, onStart, onDone, onError }: SettleFailureButtonProps) {
  const { t } = useTranslation('jobs')
  const settle = useSettleDownload()

  const send = async () => {
    onStart()
    try {
      await settle.mutateAsync(job.id)
      onDone()
    } catch (e: unknown) {
      onError(getApiErrorMessage(e, t('settle.failed')))
    }
  }

  return (
    <ActionButton
      icon={Check}
      label={t('settle.action')}
      pendingLabel={t('settle.pending')}
      title={t('settle.title')}
      pending={settle.isPending}
      disabled={settle.isPending}
      reason={undefined}
      onClick={() => void send()}
    />
  )
}
