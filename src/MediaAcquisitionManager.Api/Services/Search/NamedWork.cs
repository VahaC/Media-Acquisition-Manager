using MediaAcquisitionManager.Core.Abstractions.Media;
using MediaAcquisitionManager.Core.Abstractions.Metadata;
using MediaAcquisitionManager.Core.Enums;
using MediaAcquisitionManager.Core.Search;

namespace MediaAcquisitionManager.Api.Services.Search;

/// <summary>The one work a stored search names by an id (ADR 0012), as its releases are matched against it.</summary>
/// <param name="Kind">A film or a show; <c>null</c> when the search's ids don't tell and the catalog doesn't know
/// them.</param>
/// <param name="Titles">Its titles — the text searched for, and the catalog's — each with its year when known.</param>
/// <param name="Identifiers">Its ids: those searched for, and the catalog's.</param>
/// <param name="LibraryWorkIds">The library's works those ids found: it, when the library holds it.</param>
public sealed record NamedWork(
    MediaWorkKind? Kind,
    IReadOnlyList<ReportedTitle> Titles,
    IReadOnlyList<MediaIdentifier> Identifiers,
    IReadOnlySet<Guid> LibraryWorkIds)
{
    /// <summary>
    /// Whether <paramref name="release"/> is of this work: matched to the library's own copy of it, or by an id or by
    /// title and year from what its title or its description claims, as a recommendation's card counts one (ADR 0024).
    /// By its title alone when no year tells it from another of that title: the release names none, as a scene name of
    /// an episode doesn't ("Yellowstone.S05E01.1080p"), or none of the work is known.
    /// </summary>
    /// <remarks>
    /// <para>
    /// A film's releases are movies (ADR 0020). A show's are TV, or filed as a movie with the show's title and year:
    /// Toloka lists whole documentary series with no season in the name, "Планета людей / Human Planet (2011)", and
    /// where a category holds films and series alike a release that names no season is taken for a film.
    /// </para>
    /// <para>
    /// The title alone, and a show's release filed as a movie, are what the card doesn't count: a count is a claim,
    /// where a person reading the list sees the name and judges it, and a release left out of it would be hidden for
    /// what it doesn't say.
    /// </para>
    /// </remarks>
    public bool IsReleasedAs(SearchRelease release)
    {
        ArgumentNullException.ThrowIfNull(release);
        if (release.LibraryMatches.Any(match =>
                LibraryWorkIds.Contains(match.WorkId) && match.Match.Evidence is MatchEvidence.Identifier or MatchEvidence.TitleAndYear))
        {
            return true;
        }

        var isTv = release.Release.Kind == ReleaseKind.Tv;
        if (Kind == MediaWorkKind.Movie && isTv)
            return false;

        IReadOnlyList<ReleaseWorkClaim> claims = release.DescriptionWork is { } description
            ? [release.ClaimedWork, description]
            : [release.ClaimedWork];
        return ReleaseWorkMatching.EvidenceOf(claims, release.Identifiers, Titles, Identifiers) switch
        {
            MatchEvidence.Identifier or MatchEvidence.TitleAndYear => true,
            MatchEvidence.TitleOnly when Kind != MediaWorkKind.Series || isTv => claims.All(claim => claim.Year is null) || Titles.All(title => title.Year is null),
            _ => false,
        };
    }
}
