import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { VersionRows } from '@/components/library/VersionRows'
import { Button } from '@/components/ui/button'
import { formatNumber } from '@/lib/format'
import type { LibraryVersion } from '@/lib/types'
import '@/styles/library.css' // .library-work-versions — the rows over their button

/** How many versions are listed until the rest are asked for: the Library holds a work of 66 copies. */
const FIRST_VERSIONS = 5

/**
 * A work's or an episode's versions as rows (VersionRows), the first five of many with a button that lists
 * the rest. Six are listed whole: a button in the place of one row would save nothing.
 *
 * The button goes once pressed, and the first row it brought takes its place and the focus, so neither the
 * scroll nor a keyboard's place in the page moves.
 */
export function WorkVersionRows({ versions }: { versions: LibraryVersion[] }) {
  const { t } = useTranslation('library')
  const [all, setAll] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const cut = !all && versions.length > FIRST_VERSIONS + 1

  const showAll = () => {
    // The new rows must be there for the focus to go to them.
    flushSync(() => setAll(true))
    // A version without a file has no button in its row, so the first row from there on that has one;
    // the list itself when none does.
    const next = list.current?.querySelector<HTMLElement>(`.library-version-rows > li:nth-child(n + ${FIRST_VERSIONS + 1}) button`)
    ;(next ?? list.current)?.focus({ preventScroll: true })
  }

  return (
    <div ref={list} className="library-work-versions" tabIndex={all ? -1 : undefined}>
      <VersionRows versions={cut ? versions.slice(0, FIRST_VERSIONS) : versions} />
      {cut && (
        <Button type="button" variant="outline" size="sm" onClick={showAll}>
          {t('versions.showAll', { value: formatNumber(versions.length) })}
        </Button>
      )}
    </div>
  )
}
