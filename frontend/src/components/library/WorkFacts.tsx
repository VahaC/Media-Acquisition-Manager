import { useTranslation } from 'react-i18next'
import { FileChips, FileProblem } from '@/components/library/FileChips'
import { formatFileSize, formatNumber } from '@/lib/format'
import { mergedCopyFacts, versionProblem, versionSize, type VersionProblem } from '@/lib/library-versions'
import type { LibraryWork } from '@/lib/types'
import '@/styles/settings-list.css' // .settings-muted — a work or a version with nothing to sum up
import '@/styles/library.css' // .library-work-facts, .library-version-chips, .library-version-chip

/**
 * What a closed work holds, in one line under its title, so a page of works can be looked over: how many
 * versions when there are several, what tells copies apart (resolution, codec, HDR, audio languages) and
 * the room they take. A series counts its seasons and episodes instead, as its episodes hold the versions.
 *
 * One version reads as its row does (FileChips). Several are summed up together, each value once, and by
 * their first files, as a row sums up its version, with how many of them the app can't show, and why; the
 * opened work tells them apart.
 */
export function WorkFacts({ work }: { work: LibraryWork }) {
  return <p className="library-work-facts">{work.kind === 'Series' ? <SeriesFacts work={work} /> : <VersionsFacts work={work} />}</p>
}

function SeriesFacts({ work }: { work: LibraryWork }) {
  const { t } = useTranslation('library')
  const groups = work.seasons ?? []
  // The specials and the episodes without a season are listed among the seasons, but are none.
  const seasons = groups.filter((season) => season.number !== null && season.number > 0).length
  const episodes = groups.reduce((total, season) => total + season.episodeCount, 0)

  if (groups.length === 0) return <span className="settings-muted">{t('work.noEpisodes')}</span>
  return (
    <>
      {seasons > 0 && <span>{t('seasons.count', { count: seasons, value: formatNumber(seasons) })}</span>}
      <span>{t('seasons.episodes', { count: episodes, value: formatNumber(episodes) })}</span>
    </>
  )
}

function VersionsFacts({ work: { versions } }: { work: LibraryWork }) {
  const { t } = useTranslation('library')
  const files = versions.flatMap((version) => version.files)
  const size = versionSize({ files })

  if (versions.length === 0) return <span className="settings-muted">{t('work.noVersions')}</span>
  return (
    <>
      {versions.length > 1 && (
        <span>{t('run.versions', { count: versions.length, value: formatNumber(versions.length) })}</span>
      )}
      {files.length === 0 ? (
        <span className="settings-muted">{t('version.noFile')}</span>
      ) : (
        <>
          <span className="library-version-chips"><CopyChips versions={versions} /></span>
          <span className="library-version-size">
            {size === null
              ? t('file.sizeUnknown')
              : versions.length > 1 ? t('work.totalSize', { size: formatFileSize(size) }) : formatFileSize(size)}
          </span>
        </>
      )}
    </>
  )
}

/** The problems in the order they are told: what has gone wrong with a copy before what passes by itself. */
const PROBLEMS: readonly VersionProblem[] = ['notFound', 'unreadable', 'noAppPath', 'noFile', 'notInspected']

/**
 * The chips of one copy, or of several together, then how many of the several say nothing and why: left out,
 * a copy whose file is gone would hide behind the others' chips. What holds for all of them reads as a
 * single copy's does.
 */
function CopyChips({ versions }: { versions: LibraryWork['versions'] }) {
  const { t } = useTranslation('library')
  const problems = versions.map(versionProblem)
  const [file] = versions.flatMap((version) => version.files)
  const read = versions.flatMap(({ files: [first] }) => (first?.appPath != null && first.inspection?.media ? [first.inspection.media] : []))
  const chips = mergedCopyFacts(read)
  const alike = problems.every((problem) => problem === problems[0])

  if (versions.length === 1 || (alike && chips.length === 0)) return <FileChips file={file} />

  return (
    <>
      {/* The chips have no id, and their order is fixed. */}
      {chips.map((chip, index) => <span key={index} className="library-version-chip">{chip}</span>)}
      {PROBLEMS.map((problem) => {
        const count = problems.filter((of) => of === problem).length
        if (count === 0) return null
        const text = t(`work.copies.${problem}`, { value: formatNumber(count) })
        return problem === 'notInspected' ? <span key={problem} className="settings-muted">{text}</span> : <FileProblem key={problem} text={text} />
      })}
    </>
  )
}
