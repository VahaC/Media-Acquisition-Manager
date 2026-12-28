import { asksForReleases, nextReleasesState, releasesLink, releasesSteps, withoutReleases, withReleasesSearch } from './releases-address'

const searchId = '5ea4c000-0000-4000-8000-000000000001'

describe('releases-address', () => {
  it.each([
    ['a title to search for', 'tab=Movies&q=Alien', true],
    ['a search made', `id=${searchId}`, true],
    ['the list alone', 'tab=Movies&sort=Rating', false],
    ['a blank title', 'q=%20', false],
    ['a TMDb id without a title', 'tmdbId=348', false],
  ])('says whether an address with %s asks for the dialog', (_, address, expected) => {
    // Arrange
    const params = new URLSearchParams(address)

    // Act
    const asked = asksForReleases(params)

    // Assert
    expect(asked).toBe(expected)
  })

  it('links a film beside the list\'s own parameters, one step from the list', () => {
    // Arrange
    const params = new URLSearchParams('tab=Movies&sort=Rating')

    // Act
    const { to, state } = releasesLink(params, { kind: 'Movie', catalogId: '385128', searchText: 'Fast & Furious #9 (2021)' })

    // Assert
    expect([...new URLSearchParams(to.search)]).toEqual([
      ['tab', 'Movies'], ['sort', 'Rating'], ['q', 'Fast & Furious #9 (2021)'], ['tmdbId', '385128'],
    ])
    expect(releasesSteps(state)).toBe(1)
  })

  it('drops the search of a dialog already in the address from the next link', () => {
    // Arrange
    const params = new URLSearchParams(`tab=Series&id=${searchId}&tmdbId=348&tmdbTvId=1396`)

    // Act
    const { to } = releasesLink(params, { kind: 'Series', catalogId: '73586', searchText: 'Yellowstone (2018)' })

    // Assert
    // A show's id under a name of its own: 73586 is another work among TMDb's films.
    expect([...new URLSearchParams(to.search)]).toEqual([['tab', 'Series'], ['q', 'Yellowstone (2018)'], ['tmdbTvId', '73586']])
  })

  it('puts the search made in place of its text, and takes it out again, leaving the list\'s parameters and its argument', () => {
    // Arrange
    const params = new URLSearchParams('tab=Movies&q=Alien&tmdbId=348&tmdbTvId=1396')

    // Act
    const made = withReleasesSearch(params, searchId)
    const closed = withoutReleases(made)

    // Assert
    expect(made.toString()).toBe(`tab=Movies&id=${searchId}`)
    expect(closed.toString()).toBe('tab=Movies')
    expect(params.toString()).toBe('tab=Movies&q=Alien&tmdbId=348&tmdbTvId=1396')
  })

  it.each([
    ['no state', null],
    ['another state', { from: '/library' }],
    ['a count that isn\'t one', { releasesSteps: '1' }],
    ['no step at all', { releasesSteps: 0 }],
  ])('knows no way back to the list from an entry with %s, nor from the next one', (_, state) => {
    // Act
    const steps = releasesSteps(state)
    const next = nextReleasesState(state, false)

    // Assert
    expect(steps).toBeNull()
    expect(next).toBeNull()
  })

  it('counts a step more for a new entry, and the same for one that replaces its own', () => {
    // Arrange
    const state = { releasesSteps: 1 }

    // Act
    const pushed = nextReleasesState(state, false)
    const replaced = nextReleasesState(state, true)

    // Assert
    expect(releasesSteps(pushed)).toBe(2)
    expect(releasesSteps(replaced)).toBe(1)
  })
})
