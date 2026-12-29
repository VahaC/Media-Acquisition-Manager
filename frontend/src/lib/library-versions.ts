import { i18n } from './i18n'
import { codecName, languageCode, resolutionClass } from './media-labels'
import type { LibraryFileInspection, LibraryVersion, MediaFacts } from './types'

/**
 * MAM-8 — versions by edition label (unlabelled first), then by their first file's path, so the
 * two copies of one movie keep their places from one sync to the next.
 *
 * MAM-12 — moved out of LibraryWorkCard: the search page's Details dialog lists a work's versions
 * too, and in the same order as its card.
 */
export function compareVersions(a: LibraryVersion, b: LibraryVersion): number {
  return (a.editionLabel ?? '').localeCompare(b.editionLabel ?? '')
    || (a.files[0]?.servicePath ?? '').localeCompare(b.files[0]?.servicePath ?? '')
}

/**
 * A path's last segment and the folder holding it, split at the last `/` or `\` (a Windows path).
 * A path without a folder part is all name.
 *
 * MAM-16 — moved out of FileLines, so the versions table names a file exactly as its expanded row
 * does.
 */
export function splitPath(path: string): { name: string; folder: string | null } {
  const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  if (cut < 0 || cut === path.length - 1) return { name: path, folder: null }
  // A file right under the root keeps the root as its folder rather than an empty line.
  return { name: path.slice(cut + 1), folder: cut === 0 ? path.slice(0, 1) : path.slice(0, cut) }
}

/**
 * MAM-16 — the bytes a version takes on disk: its files' sizes added up (Jellyfin stacks a movie in
 * parts as one version of several files). Null when a size is missing, which leaves the total
 * unknown rather than too small, or when the version has no file.
 *
 * MAM-21 — of anything with files: the Duplicates page shows each file of a group as a version.
 */
export function versionSize(version: Pick<LibraryVersion, 'files'>): number | null {
  if (version.files.length === 0) return null
  let total = 0
  for (const file of version.files) {
    if (file.sizeBytes === null) return null
    total += file.sizeBytes
  }
  return total
}

/**
 * What a row or a cell says of a file the app looked at and read nothing from. A file that isn't there is
 * told apart from one that can't be read: it is gone, or its folder isn't mounted. A key of `library`.
 */
export function unreadKey({ status }: LibraryFileInspection) {
  return status === 'NotFound' ? 'versions.notFound' : 'versions.unreadable'
}

/** What keeps a version from showing what it holds, by its first file, which describes it everywhere. */
export type VersionProblem = 'notFound' | 'unreadable' | 'noAppPath' | 'noFile' | 'notInspected'

export function versionProblem({ files: [file] }: Pick<LibraryVersion, 'files'>): VersionProblem | null {
  if (file === undefined) return 'noFile'
  if (file.appPath === null) return 'noAppPath'
  if (file.inspection === null) return 'notInspected'
  if (file.inspection.media !== null) return null
  return file.inspection.status === 'NotFound' ? 'notFound' : 'unreadable'
}

/** What tells one copy from another at a glance, in words; null where ffprobe gave nothing. */
interface CopyFacts {
  /** The picture's class (`1080p`), or its size below 480p, which has none. */
  resolution: string | null
  codec: string | null
  dynamicRange: string | null
  /** Every audio track's language, repeats included: two Ukrainian dubs are two tracks to choose from. */
  languages: string[]
}

/** A file's CopyFacts from what ffprobe read: the chips of a version's row, and of a closed work. */
export function copyFacts({ tracks }: MediaFacts): CopyFacts {
  const video = tracks.find((track) => track.kind === 'Video')
  const width = video?.width ?? null
  const height = video?.height ?? null
  const codec = video?.codec ?? null
  const dynamicRange = video?.dynamicRange ?? null
  const picture = width === null || height === null ? null : resolutionClass(width, height)
  return {
    resolution: width === null || height === null
      ? null
      : picture === null
        ? i18n.t('library:media.resolution', { width, height })
        : i18n.t('library:versions.resolutionClass', { value: picture }),
    codec: codec === null ? null : codecName(codec),
    dynamicRange: dynamicRange === null ? null : i18n.t(`library:media.dynamicRange.${dynamicRange}`),
    languages: tracks.flatMap((track) =>
      track.kind === 'Audio' && track.language !== null ? [languageCode(track.language)] : []),
  }
}

/**
 * The CopyFacts of several copies as one line of chips, a chip a fact: "2160p · 1080p", "HEVC · H.264",
 * "UKR · ENG". Each value once, the largest picture's first. None where no copy gave any.
 */
export function mergedCopyFacts(copies: readonly MediaFacts[]): string[] {
  // By area: a 720p film of 1280x536 is less high than a 576p one of 720x576.
  const area = (media: MediaFacts) => {
    const video = media.tracks.find((track) => track.kind === 'Video')
    return (video?.width ?? 0) * (video?.height ?? 0)
  }
  const facts = copies.toSorted((a, b) => area(b) - area(a)).map(copyFacts)
  return [
    facts.map((copy) => copy.resolution),
    facts.map((copy) => copy.codec),
    facts.map((copy) => copy.dynamicRange),
    facts.flatMap((copy) => copy.languages),
  ].flatMap((values) => {
    const distinct = new Set(values.filter((value) => value !== null))
    return distinct.size === 0 ? [] : [[...distinct].join(i18n.t('common:separator'))]
  })
}
