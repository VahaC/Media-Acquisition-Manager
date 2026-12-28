using MediaAcquisitionManager.Core.Abstractions.Media;
using MediaAcquisitionManager.Core.Abstractions.Metadata;
using MediaAcquisitionManager.Core.Matching;

namespace MediaAcquisitionManager.Core.Search;

/// <summary>
/// Whether a release is of one work, by what its title and its description claim (ADR 0012's rules). One reading
/// for the count on a recommendation's card (ADR 0024) and for the release list of a search that names a work, so
/// the list a card's Releases opens holds every release the card counted.
/// </summary>
public static class ReleaseWorkMatching
{
    /// <summary>
    /// The strongest evidence any of <paramref name="claims"/> gives that the release is the work with
    /// <paramref name="titles"/> and <paramref name="identifiers"/> (<see cref="WorkMatching.Match"/>, never by
    /// words); <c>null</c> when none does.
    /// </summary>
    /// <param name="claims">What the release's title and, when it has one, its description claim.</param>
    /// <param name="releaseIdentifiers">The ids its listing gives.</param>
    /// <param name="titles">The work's titles, each with its year when known.</param>
    /// <param name="identifiers">The work's ids.</param>
    public static MatchEvidence? EvidenceOf(
        IEnumerable<ReleaseWorkClaim> claims,
        IReadOnlyList<MediaIdentifier> releaseIdentifiers,
        IReadOnlyList<ReportedTitle> titles,
        IReadOnlyList<MediaIdentifier> identifiers)
    {
        ArgumentNullException.ThrowIfNull(claims);
        return claims
            .Select(claim => WorkMatching.Match(
                new WorkClaim(claim.Titles, ReleaseWorkClaims.YearsToMatch(claim), releaseIdentifiers), titles, identifiers)?.Evidence)
            .Min();
    }
}
