using MediaAcquisitionManager.Core.Abstractions.Media;
using MediaAcquisitionManager.Core.Abstractions.Metadata;
using MediaAcquisitionManager.Core.Enums;
using MediaAcquisitionManager.Core.Search;

namespace MediaAcquisitionManager.Core.Tests.Search;

// ADR 0012, ADR 0024 — whether a release is of one work, by its title, its description and its listing's ids: the one
// reading a recommendation's card counts by and a search by an id lists by.
public sealed class ReleaseWorkMatchingTests
{
    private static readonly IReadOnlyList<ReportedTitle> TheKid =
        [new("Малюк", MediaTitleKind.Display, 1921), new("The Kid", MediaTitleKind.Original, 1921)];

    private static readonly IReadOnlyList<MediaIdentifier> TheKidIds = [new(MediaIdentifierScheme.Tmdb, "10098")];

    [Theory]
    [InlineData("The Kid (1921) BDRip 1080p", null, null, MatchEvidence.TitleAndYear)]
    // Another film of the title: its title alone.
    [InlineData("The Kid (2019) BDRip 720p", null, null, MatchEvidence.TitleOnly)]
    // The title says nothing, the description everything.
    [InlineData("(1921) DVDRip", "Малюк (1921) DVDRip", null, MatchEvidence.TitleAndYear)]
    // The stronger of the two.
    [InlineData("The Kid (2019) BDRip", "Малюк (1921) BDRip", null, MatchEvidence.TitleAndYear)]
    [InlineData("Chaplin Collection DVD5", null, "10098", MatchEvidence.Identifier)]
    // What Toloka answers "The Kid" with: "Kidoutai", and more words round the title's.
    [InlineData("Ghost in the Shell / Koukaku Kidoutai (1995) BDRip", null, null, null)]
    [InlineData("Billy the Kid (1921) BDRip", null, null, null)]
    // Another film's id says nothing for this one.
    [InlineData("Chaplin Collection DVD5", null, "642", null)]
    public void EvidenceOf_is_the_strongest_a_title_a_description_or_an_id_gives(
        string title, string? description, string? tmdbId, MatchEvidence? expected)
    {
        //Arrange
        List<ReleaseWorkClaim> claims = [ReleaseWorkClaims.Read(title)];
        if (description is not null)
            claims.Add(ReleaseWorkClaims.Read(description));
        IReadOnlyList<MediaIdentifier> ids = tmdbId is null ? [] : [new(MediaIdentifierScheme.Tmdb, tmdbId)];

        //Act
        var evidence = ReleaseWorkMatching.EvidenceOf(claims, ids, TheKid, TheKidIds);

        //Assert
        Assert.Equal(expected, evidence);
    }

    [Fact]
    public void EvidenceOf_a_release_that_claims_nothing_is_none()
    {
        //Arrange

        //Act
        var evidence = ReleaseWorkMatching.EvidenceOf([], [], TheKid, TheKidIds);

        //Assert
        Assert.Null(evidence);
    }
}
