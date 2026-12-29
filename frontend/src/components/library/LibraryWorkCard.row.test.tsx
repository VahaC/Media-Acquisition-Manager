import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LibraryWorkCard } from '@/components/library/LibraryWorkCard'
import { libraryApi } from '@/lib/library-api'
import type { LibraryFile, LibraryVersion, LibraryWork } from '@/lib/types'
import { aliens, aliensInspection, continental, tomAndJerryKids, trackOf, unknownWork, worksPage, yellowstone, yellowstoneEpisodeOf } from '@/test/library'
import { windowIs } from '@/test/match-media'

vi.mock('@/lib/library-api')

// A work as a row that opens: what the closed row says of it, what opens it and what doesn't, and the
// first five versions of many.

const [theatricalCut, specialEdition] = aliens.versions

function withFile(version: LibraryVersion, changes: Partial<LibraryFile>): LibraryVersion {
  return { ...version, files: [{ ...version.files[0], ...changes }] }
}

/** The one line that sums the closed card up, a part per span and per chip. */
const facts = () => {
  const line = document.querySelector('.library-work-facts')
  return line === null ? null : [...line.children].flatMap((part) =>
    part.className === 'library-version-chips' ? [...part.children].map((chip) => chip.textContent) : [part.textContent])
}

const toggle = (title: string) => screen.getByRole('button', { name: title })

/** A drag of the mouse over the first `length` characters of `element`, let go where it ends. */
const selectText = (user: ReturnType<typeof userEvent.setup>, element: HTMLElement, length: number) =>
  user.pointer([
    { keys: '[MouseLeft>]', target: element, offset: 0 },
    { target: element, offset: length },
    { keys: '[/MouseLeft]', target: element, offset: length },
  ])

describe('LibraryWorkCard as a row', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    localStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('closed', () => {
    it('shows the title, the year, the original title, what the copies hold and what is missing, and nothing else', () => {
      // Arrange
      const work = continental

      // Act
      render(<LibraryWorkCard work={work} />)

      // Assert
      expect(screen.getByRole('heading', { level: 2, name: 'The Continental' })).toBeInTheDocument()
      expect(screen.getByText('2023')).toBeInTheDocument()
      expect(facts()).toEqual(['Not inspected yet', '3.62 GiB'])
      expect(within(screen.getByRole('list', { name: 'Warnings' })).getByText('No TMDb id')).toHaveClass('library-badge-warning')
      expect(screen.queryByRole('list', { name: 'Identifiers' })).not.toBeInTheDocument()
      expect(screen.queryByRole('list', { name: 'Versions' })).not.toBeInTheDocument()
      expect(screen.queryByText('From Home Jellyfin')).not.toBeInTheDocument()
    })

    it('sums a single version up as its row does, every audio track by its language', () => {
      // Arrange
      const work: LibraryWork = { ...aliens, versions: [theatricalCut] }

      // Act
      render(<LibraryWorkCard work={work} />)

      // Assert
      expect(facts()).toEqual(['1080p', 'HEVC', 'SDR', 'UKR · UKR · ENG', '13.83 GiB'])
    })

    it('counts several versions and names each value they hold once, the largest picture\'s first, with their size in all', () => {
      // Arrange — the 4K copy comes second.
      const uhd = {
        ...aliensInspection,
        media: {
          ...aliensInspection.media!,
          tracks: [
            trackOf('Video', { codec: 'av1', width: 3840, height: 2160, dynamicRange: 'DolbyVision' }),
            trackOf('Audio', { language: 'pol' }),
            trackOf('Audio', { language: 'ukr' }),
          ],
        },
      }
      const work: LibraryWork = { ...aliens, versions: [theatricalCut, withFile(specialEdition, { inspection: uhd })] }

      // Act
      render(<LibraryWorkCard work={work} />)

      // Assert
      expect(facts()).toEqual(['2 versions', '2160p · 1080p', 'AV1 · HEVC', 'Dolby Vision · SDR', 'POL · UKR · ENG', '32.1 GiB in all'])
    })

    it('says "Not inspected yet" of several versions when none was read, and of how many when some were', () => {
      // Arrange
      const waiting = withFile(theatricalCut, { inspection: null })
      const some = aliens
      const none: LibraryWork = { ...aliens, versions: [waiting, specialEdition] }

      // Act
      const { rerender } = render(<LibraryWorkCard work={some} />)
      const withSome = facts()
      rerender(<LibraryWorkCard work={none} />)

      // Assert
      expect(withSome).toEqual(['2 versions', '1080p', 'HEVC', 'SDR', 'UKR · ENG', '1 not inspected yet', '32.1 GiB in all'])
      expect(facts()).toEqual(['2 versions', 'Not inspected yet', '32.1 GiB in all'])
    })

    it('counts the versions it can say nothing of beside what the others hold, each reason apart', () => {
      // Arrange — one read, two whose file is gone, one of each other reason.
      const inspectedUtc = '2026-09-30T08:05:00Z'
      const gone = withFile(theatricalCut, { inspection: { status: 'NotFound', problem: null, inspectedUtc, media: null } })
      const broken = withFile(theatricalCut, { inspection: { status: 'MediaUnreadable', problem: null, inspectedUtc, media: null } })
      const unmapped = withFile(theatricalCut, { appPath: null, pathStatus: 'NotCovered' })
      const work: LibraryWork = {
        ...aliens,
        versions: [gone, theatricalCut, specialEdition, broken, { ...theatricalCut, files: [] }, unmapped, gone].map((version, index) => ({ ...version, id: `v${index}` })),
      }

      // Act
      render(<LibraryWorkCard work={work} />)

      // Assert
      expect(facts()!.slice(0, -1)).toEqual([
        '7 versions', '1080p', 'HEVC', 'SDR', 'UKR · ENG',
        '2 not found', '1 couldn\'t be read', '1 without a path in this app', '1 without a file', '1 not inspected yet',
      ])
      expect(screen.getByText('2 not found').closest('.library-file-problem')!.querySelector('svg')).not.toBeNull()
      // It passes by itself, so it is no warning.
      expect(screen.getByText('1 not inspected yet').closest('.library-file-problem')).toBeNull()
    })

    it('says one reason that holds for every version as a single version does', () => {
      // Arrange
      const gone = { inspection: { status: 'NotFound', problem: null, inspectedUtc: '2026-09-30T08:05:00Z', media: null } } as const
      const work: LibraryWork = { ...aliens, versions: [withFile(theatricalCut, gone), withFile(specialEdition, gone)] }

      // Act
      render(<LibraryWorkCard work={work} />)

      // Assert
      expect(facts()).toEqual(['2 versions', 'File not found', '32.1 GiB in all'])
    })

    it('says why nothing was read, and that a size is unknown', () => {
      // Arrange
      const work = unknownWork

      // Act
      render(<LibraryWorkCard work={work} />)

      // Assert
      expect(facts()).toEqual(['2 versions', '1 without a path in this app', '1 without a file', 'Size unknown'])
    })

    it('names the larger picture first, though a wide film is less high than a smaller one', () => {
      // Arrange — 1280x536 is 720p, 720x576 is 576p.
      const pictured = (width: number, height: number) =>
        ({ inspection: { ...aliensInspection, media: { ...aliensInspection.media!, tracks: [trackOf('Video', { width, height })] } } })
      const work: LibraryWork = { ...aliens, versions: [withFile(theatricalCut, pictured(720, 576)), withFile(specialEdition, pictured(1280, 536))] }

      // Act
      render(<LibraryWorkCard work={work} />)

      // Assert
      expect(facts()![1]).toBe('720p · 576p')
    })

    it('says when the work has no version, or its version no file', () => {
      // Arrange
      const noVersions: LibraryWork = { ...continental, versions: [] }
      const noFile: LibraryWork = { ...unknownWork, versions: [unknownWork.versions[1]] }

      // Act
      const { rerender } = render(<LibraryWorkCard work={noVersions} />)
      const withoutVersions = facts()
      rerender(<LibraryWorkCard work={noFile} />)

      // Assert
      expect(withoutVersions).toEqual(['No versions reported.'])
      expect(facts()).toEqual(['No file reported for this version.'])
    })

    it('counts a series\' seasons, the specials and the episodes without a season left out, and all its episodes', () => {
      // Arrange — seasons 1 and 2, the specials and a group without a season.
      const work = yellowstone

      // Act
      render(<LibraryWorkCard work={work} />)

      // Assert
      expect(facts()).toEqual(['2 seasons', '22 episodes'])
    })

    it('shows the original title without its label on a phone until the card is opened', async () => {
      // Arrange
      windowIs(true)
      const user = userEvent.setup()
      render(<LibraryWorkCard work={aliens} />)
      const closed = screen.getByText('Aliens')

      // Act
      await user.click(toggle('Чужі'))

      // Assert
      expect(closed).toHaveTextContent(/^Original title: Aliens$/)
      expect(screen.queryByText('Aliens')).not.toBeInTheDocument()
    })
  })

  describe('opening', () => {
    it('opens and closes from its button, which names the work and the part it opens', async () => {
      // Arrange
      const user = userEvent.setup()
      render(<LibraryWorkCard work={aliens} />)
      const button = toggle('Чужі')
      const before = button.getAttribute('aria-expanded')

      // Act
      await user.tab()
      await user.keyboard('{Enter}')
      const details = document.getElementById(button.getAttribute('aria-controls')!)!
      const inside = [
        within(details).getByRole('list', { name: 'Identifiers' }),
        within(details).getByRole('list', { name: 'Versions' }),
        within(details).getByText('From Home Jellyfin'),
      ]
      const opened = [button.getAttribute('aria-expanded'), facts()]
      await user.keyboard('{Enter}')

      // Assert
      expect(before).toBe('false')
      expect(inside).toHaveLength(3)
      // The versions below say the same, each for itself.
      expect(opened).toEqual(['true', null])
      expect(button).toHaveFocus()
      expect(button).toHaveAttribute('aria-expanded', 'false')
      expect(button).not.toHaveAttribute('aria-controls')
      expect(details).not.toBeInTheDocument()
    })

    it('opens from a press on the title too', async () => {
      // Arrange
      const user = userEvent.setup()
      render(<LibraryWorkCard work={aliens} />)

      // Act
      await user.click(screen.getByRole('heading', { name: 'Чужі' }))

      // Assert
      expect(toggle('Чужі')).toHaveAttribute('aria-expanded', 'true')
    })

    it('stays closed when the press selected text of the title', async () => {
      // Arrange
      const user = userEvent.setup()
      render(<LibraryWorkCard work={aliens} />)

      // Act
      await selectText(user, screen.getByRole('heading', { name: 'Чужі' }), 4)

      // Assert
      expect(window.getSelection()?.toString()).toBe('Чужі')
      expect(toggle('Чужі')).toHaveAttribute('aria-expanded', 'false')
    })

    it('leaves the card as it is when its action, or a control in the evidence, is pressed', async () => {
      // Arrange
      const user = userEvent.setup()
      const onAction = vi.fn()
      const onEvidence = vi.fn()
      render(
        <LibraryWorkCard
          work={aliens}
          actions={<button type="button" onClick={onAction}>Act</button>}
          evidence={<button type="button" onClick={onEvidence}>Why</button>}
        />,
      )

      // Act
      await user.click(screen.getByRole('button', { name: 'Act' }))
      await user.click(screen.getByRole('button', { name: 'Why' }))

      // Assert
      expect(onAction).toHaveBeenCalledOnce()
      expect(onEvidence).toHaveBeenCalledOnce()
      expect(toggle('Чужі')).toHaveAttribute('aria-expanded', 'false')
    })

    it('opens a series of one season to its episodes in one press', async () => {
      // Arrange
      vi.mocked(libraryApi.episodes).mockImplementation(async (_, query) => worksPage(query, [yellowstoneEpisodeOf({})]))
      const user = userEvent.setup()
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      const work: LibraryWork = { ...yellowstone, seasons: [{ number: 1, episodeCount: 9 }] }
      render(<QueryClientProvider client={client}><LibraryWorkCard work={work} /></QueryClientProvider>)

      // Act
      await user.click(toggle('Єллоустоун'))

      // Assert
      expect(await screen.findByRole('list', { name: 'Episodes of Season 1' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /^Season 1/ })).toHaveAttribute('aria-expanded', 'true')
    })
  })

  describe('many versions', () => {
    /** The rows of the versions list, in order. */
    const rows = () => within(screen.getByRole('list', { name: 'Versions' })).getAllByRole('button')

    it('lists the first five of seven, then all on Show all, with the focus on the first row it brought', async () => {
      // Arrange
      const user = userEvent.setup()
      const focus = vi.spyOn(HTMLElement.prototype, 'focus')
      render(<LibraryWorkCard work={tomAndJerryKids} />)
      await user.click(toggle('Tom & Jerry Kids'))
      const first = rows().map((row) => row.querySelector('.library-version-name')!.textContent)

      // Act
      await user.click(screen.getByRole('button', { name: 'Show all 7' }))

      // Assert
      expect(first).toEqual(['Version 1', 'Version 2', 'Version 3', 'Version 4', 'Version 5'])
      expect(rows()).toHaveLength(7)
      expect(rows()[5]).toHaveFocus()
      expect(rows()[5]).toHaveTextContent(/^Version 6/)
      // It stands where the button was, so the page has no reason to move.
      expect(focus).toHaveBeenLastCalledWith({ preventScroll: true })
      expect(screen.queryByRole('button', { name: /^Show all/ })).not.toBeInTheDocument()
    })

    it('keeps the row that was open as the rest come', async () => {
      // Arrange
      const user = userEvent.setup()
      render(<LibraryWorkCard work={tomAndJerryKids} />)
      await user.click(toggle('Tom & Jerry Kids'))
      await user.click(rows()[1])

      // Act
      await user.click(screen.getByRole('button', { name: 'Show all 7' }))

      // Assert
      expect(rows()[1]).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByText('Tom & Jerry Kids 02.avi')).toBeInTheDocument()
    })

    it('gives the focus to the list when no version it brought has a row to open', async () => {
      // Arrange
      const user = userEvent.setup()
      const work: LibraryWork = {
        ...tomAndJerryKids,
        versions: tomAndJerryKids.versions.map((version, index) => (index < 5 ? version : { ...version, editionLabel: `Disc ${index}`, files: [] })),
      }
      render(<LibraryWorkCard work={work} />)
      await user.click(toggle('Tom & Jerry Kids'))

      // Act
      await user.click(screen.getByRole('button', { name: 'Show all 7' }))

      // Assert
      expect(screen.getByText('Disc 6')).toBeInTheDocument()
      expect(document.activeElement).toHaveClass('library-work-versions')
    })

    it('lists six whole: a button would save no room', async () => {
      // Arrange
      const user = userEvent.setup()
      const work: LibraryWork = { ...tomAndJerryKids, versions: tomAndJerryKids.versions.slice(0, 6) }
      render(<LibraryWorkCard work={work} />)

      // Act
      await user.click(toggle('Tom & Jerry Kids'))

      // Assert
      expect(rows()).toHaveLength(6)
      expect(screen.queryByRole('button', { name: /^Show all/ })).not.toBeInTheDocument()
    })
  })
})
