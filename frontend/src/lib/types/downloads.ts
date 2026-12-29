import type { DownloadDestinationKind } from './destinations'
import type { DownloadJobReplacement } from './replacements'

// MAM-13 — sending a release to a download client through `/api/downloads`. Every signed-in user may
// send one (MAM-13's decision 1), so the dialog reads its clients and destinations here, by name
// only, rather than from the owner-only settings.

/**
 * Where a download job stands. `Created`: being sent, or the outcome is unknown. `Submitted`: the
 * client took it (`clientJobId` is null while the client hasn't listed it yet). `Downloading`: the
 * client is downloading it. `Paused`: paused in the client. `Downloaded`: the client has all of it,
 * and the app stops following it. `Failed`: `error` says why, and nothing new reached the client.
 * `NeedsLinking`: the client took it, but lists more than one job it could be, or gave no id and the
 * release no info hash, so it has to be linked by hand. `Cancelled`: the person stopped following it;
 * the torrent and its files stay in the client.
 *
 * MAM-14 — the app follows `Created` (a send interrupted by a restart), `Submitted`, `Downloading`
 * and `Paused` by reading the client; the others have ended.
 */
export type DownloadJobStatus =
  | 'Created'
  | 'Submitted'
  | 'Downloading'
  | 'Paused'
  | 'Downloaded'
  | 'Failed'
  | 'NeedsLinking'
  | 'Cancelled'

/** One destination of a download client: a category of the client, or (MAM-30) a folder it saves to. */
export interface DownloadDestinationOption {
  id: string
  name: string
  /**
   * The client's own name for the category, exactly as the client spells it. MAM-30 — null for a
   * folder, which members never see (they send too): the dialog names it by its name alone.
   */
  clientDestinationKey: string | null
  /** The installation's default destination; at most one is. */
  isDefault: boolean
}

/** A download client that can take the release, with its destinations by name. */
export interface DownloadClientOption {
  id: string
  name: string
  /** The adapter's display name ("qBittorrent"). */
  typeName: string
  /** By name; never empty — a client without a destination isn't listed. */
  destinations: DownloadDestinationOption[]
  /** MAM-30 — whether its destinations are categories or folders. */
  destinationKind: DownloadDestinationKind
}

/**
 * `GET /api/downloads/options?releaseId=`: every enabled download client this build can send to that
 * takes the release's payload and has a destination, by name.
 */
export interface DownloadOptions {
  clients: DownloadClientOption[]
  /**
   * MAM-32 — the destination the dialog picks first, always one of `clients`': the one the release's
   * tracker section is mapped to, else the installation's default; null when two destinations tie
   * or there is no default (ADR 0020).
   */
  suggestedDestinationId: string | null
}

/**
 * The body of `POST /api/downloads`. `requestId` is the browser's own id for this submission: the
 * same id sent again answers the job it already made instead of sending the release twice.
 */
export interface SendDownloadRequest {
  requestId: string
  releaseId: string
  downloadClientId: string
  destinationId: string
}

/**
 * MAM-38, ADR 0034 — how a sent release was checked for files it would write over: checked, or one of
 * the reasons it went without the check.
 */
export type DownloadOverwriteCheck =
  | 'Checked'
  | 'NotCheckedMagnet'
  | 'NotCheckedFileList'
  | 'NotCheckedFolderUnknown'
  | 'NotCheckedFolderOutsideMediaFolders'
  | 'NotCheckedClientJobs'
  | 'NotCheckedFileName'

/**
 * MAM-38 — the reasons a destination's folder can't be checked, which the Download dialog warns of.
 * MAM-30 — and `NotCheckedFolderNotSeen`, a folder its download client can't see: nothing is sent there
 * at all (D5), so it is never a job's `overwriteCheck`.
 */
export type DownloadFolderNotCheckedReason =
  | Extract<DownloadOverwriteCheck, 'NotCheckedFolderUnknown' | 'NotCheckedFolderOutsideMediaFolders'>
  | 'NotCheckedFolderNotSeen'

/**
 * MAM-31 — why a destination's folder is unknown (`NotCheckedFolderUnknown`), so the Download dialog's
 * warning names the client and the fix: the client couldn't be asked where it saves, no longer has the
 * destination's category (a client of categories), or none of its path mappings brings the folder in.
 */
export type DownloadFolderUnknownCause = 'ClientNotAsked' | 'CategoryMissing' | 'NoPathMapping'

/**
 * MAM-38 — `GET /api/downloads/overwrite-check?destinationId=`: whether a release sent to the
 * destination is checked for files it would write over.
 */
export interface DownloadOverwriteCheckAnswer {
  /** Why the destination's folder can't be checked; null when it can. A reason, never a path. */
  notCheckedReason: DownloadFolderNotCheckedReason | null
  /** MAM-31 — why a folder is unknown; null for every other reason, and when the app can't tell. */
  folderUnknownCause: DownloadFolderUnknownCause | null
  /** MAM-31 — the destination's download client, whenever `folderUnknownCause` is given. */
  clientName: string | null
  /**
   * MAM-31 — for `ClientNotAsked`, the client's own sentence with what to do. The owner's alone, as
   * it can name the client's address; null for everyone else.
   */
  clientError: string | null
}

/**
 * A download job: `POST /api/downloads` and `GET /api/downloads/{id}`. The names are copied when the
 * job is made, so the job still reads after the client or the destination is removed.
 */
export interface DownloadJob {
  id: string
  releaseId: string
  /**
   * The name the release goes by: its listing's description when the listing gave one — Toloka's whole
   * title, where "Strip Cyrillic Letters" can leave the title as punctuation — else its title.
   */
  releaseTitle: string
  sourceName: string
  downloadClientName: string
  destinationName: string | null
  /**
   * The category actually sent. MAM-30 — or the folder, which only the installation owner reads: null
   * for anyone else on a folder job.
   */
  clientDestinationKey: string | null
  status: DownloadJobStatus
  /** MAM-14 — 0 to 1, as the client last reported it; null until it has. */
  progress: number | null
  /** The client's own id for the job once it lists it; null until then. */
  clientJobId: string | null
  /** Why the job failed, every secret masked; null unless it did. */
  error: string | null
  /**
   * MAM-14 — why a followed job isn't moving on (the client can't be asked, reports an error, or no
   * longer lists the torrent); null when nothing blocks it. The job keeps its status meanwhile. A
   * client's own sentence reaches the installation owner only; anyone else reads the app's.
   */
  blockReason: string | null
  /**
   * MAM-38 — how the release was checked, before it was sent, for files it would write over in the
   * destination's folder: `Checked`, or why it was sent without the check; null for a job sent before
   * the check existed, or one the check didn't let through (a refused one fails with its reason). A
   * job whose submission failed after the check keeps its value, which the Jobs page doesn't show.
   */
  overwriteCheck: DownloadOverwriteCheck | null
  /**
   * MAM-24 — the replacement of old copies the installation owner scheduled with this download, and
   * where it stands; null for a download sent with Keep both.
   */
  replacement: DownloadJobReplacement | null
  /**
   * MAM-30 — whether `clientDestinationKey` is a category or a folder, as the client was when the job was
   * made; null for a job made before the app noted it (a category then).
   */
  destinationKind: DownloadDestinationKind | null
  /** UTC with a trailing `Z`. */
  createdUtc: string
  /** UTC with a trailing `Z`. */
  statusChangedUtc: string
  /**
   * When the user moved a failed job to Finished; null until then, and for a job that didn't fail. Until it
   * is set, a failed job is listed under Needs you. UTC with a trailing `Z`.
   */
  failureSettledUtc: string | null
  /** What a search for another release of a failed job's work is made with ("Alien (1979)"); null for any other job. */
  searchText: string | null
}

/** MAM-14 — `GET /api/downloads`: one page of the caller's own jobs, newest first. */
export interface DownloadJobList {
  items: DownloadJob[]
  totalCount: number
  page: number
  pageSize: number
  /** MAM-41 — how many of the caller's jobs wait for them, whatever view was asked: the Needs you tab's count. */
  needsYouCount: number
  /** MAM-41 — how many of the caller's jobs the app still works on by itself, whatever view was asked: the In progress tab's count. */
  inProgressCount: number
}

/**
 * MAM-41 — the views the server sorts every job into, the Jobs page's tabs: NeedsYou while it waits for
 * the caller (its replacement stopped for review or holds copies in the quarantine, the job needs linking,
 * or it failed and the caller hasn't moved it to Finished), InProgress while the app still works on it by itself, Finished otherwise. The server
 * sorts them, so a tab pages and counts every job of its view, not only the ones on screen.
 */
export type DownloadJobView = 'NeedsYou' | 'InProgress' | 'Finished'

/**
 * The query of `GET /api/downloads`; a missing view or status lists every job. MAM-41 — the Jobs page
 * asks by view; the API still takes a status.
 */
export interface DownloadJobsQuery {
  view?: DownloadJobView
  status?: DownloadJobStatus
  page: number
  pageSize: number
}

/** MAM-14 — one file of a job, as the client last listed it. */
export interface DownloadJobFile {
  /** From 0, in the client's order. */
  position: number
  /** Relative to the job's folder in the client, `/`-separated, exactly as the client names it. */
  path: string
  sizeBytes: number | null
  /** 0 to 1; null when the client didn't say. */
  progress: number | null
  /** False when the file is skipped in the client; null when the client didn't say. */
  isWanted: boolean | null
}

/** `GET /api/downloads/{id}/files`: one page of a job's files, by position. */
export interface DownloadJobFileList {
  items: DownloadJobFile[]
  totalCount: number
  page: number
  pageSize: number
}

/** The query of `GET /api/downloads/{id}/files`. */
export interface DownloadJobFilesQuery {
  page: number
  pageSize: number
}
