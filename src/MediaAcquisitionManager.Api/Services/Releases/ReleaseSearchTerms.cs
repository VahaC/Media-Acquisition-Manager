using MediaAcquisitionManager.Core.Abstractions.Media;
using MediaAcquisitionManager.Core.Entities;
using MediaAcquisitionManager.Core.Enums;
using MediaAcquisitionManager.Core.Search;
using MediaAcquisitionManager.Core.Texts;

namespace MediaAcquisitionManager.Api.Services.Releases;

/// <summary>
/// What a release search asks for, read by <see cref="ReleaseSearchRules"/> and trimmed (MAM-10). One
/// reading for the plain release search and the stored search (MAM-12), so both take exactly the same
/// values and answer the same sentences.
/// </summary>
/// <param name="Text">The title, trimmed.</param>
/// <param name="Year">The year; <c>null</c> when none was asked for.</param>
/// <param name="ImdbId">The IMDb id as asked, trimmed; <c>null</c> when none was.</param>
/// <param name="TmdbId">The TMDb id as asked, trimmed; <c>null</c> when none was.</param>
/// <param name="TmdbTvId">The TMDb id of a show as asked, trimmed; <c>null</c> when none was.</param>
/// <param name="Season">The season asked for (MAM-32); <c>null</c> when none was.</param>
public sealed record ReleaseSearchTerms(string Text, int? Year, string? ImdbId, string? TmdbId, string? TmdbTvId, int? Season)
{
    /// <summary>The ids asked for, IMDb before TMDb: the planning sends the first id a source takes.</summary>
    public IReadOnlyList<MediaIdentifier> Identifiers { get; } = IdentifiersOf(ImdbId, TmdbId, TmdbTvId);

    /// <summary>
    /// The sentence saying what is wrong with the first value that is wrong — the title, then the year,
    /// then the IMDb id, then the TMDb ids, a film's before a show's, then (MAM-32) the season — or <c>null</c> with every value read
    /// into <paramref name="terms"/> (<c>null</c> when there is a sentence). A blank year, id or season
    /// asks for none.
    /// </summary>
    public static Message? Read(
        string? text, string? year, string? imdbId, string? tmdbId, string? tmdbTvId, string? season, out ReleaseSearchTerms? terms)
    {
        terms = null;
        if (ReleaseSearchRules.ValidateText(text) is { } textError)
            return textError;
        if (ReleaseSearchRules.ValidateYear(year, out var searchYear) is { } yearError)
            return yearError;
        if (ReleaseSearchRules.ValidateImdbId(imdbId) is { } imdbError)
            return imdbError;
        if (ReleaseSearchRules.ValidateTmdbId(tmdbId) is { } tmdbError)
            return tmdbError;
        if (ReleaseSearchRules.ValidateTmdbId(tmdbTvId) is { } tmdbTvError)
            return tmdbTvError;
        if (ReleaseSearchRules.ValidateSeason(season, out var searchSeason) is { } seasonError)
            return seasonError;

        terms = new ReleaseSearchTerms(text!.Trim(), searchYear, Blank(imdbId), Blank(tmdbId), Blank(tmdbTvId), searchSeason);
        return null;
    }

    /// <summary>A search's ids as a list, IMDb first, leaving out those that are <c>null</c>: its TMDb id is a
    /// movie's (MAM-32), its TMDb TV id a show's (ADR 0017).</summary>
    public static IReadOnlyList<MediaIdentifier> IdentifiersOf(string? imdbId, string? tmdbId, string? tmdbTvId)
    {
        var identifiers = new List<MediaIdentifier>();
        if (imdbId is not null)
            identifiers.Add(new MediaIdentifier(MediaIdentifierScheme.Imdb, imdbId));
        if (tmdbId is not null)
            identifiers.Add(new MediaIdentifier(MediaIdentifierScheme.Tmdb, tmdbId));
        if (tmdbTvId is not null)
            identifiers.Add(new MediaIdentifier(MediaIdentifierScheme.TmdbTv, tmdbTvId));
        return identifiers;
    }

    /// <summary>
    /// The ids a stored release's listing gives (MAM-12), IMDb first. MAM-32 — its TMDb id in the
    /// numbering its <see cref="ReleaseEntity.Kind"/> tells, a show's on a TV release (ADR 0017), so a
    /// show's number never matches a movie with the same one; then its TVDB id.
    /// </summary>
    public static IReadOnlyList<MediaIdentifier> IdentifiersOf(ReleaseEntity release)
    {
        ArgumentNullException.ThrowIfNull(release);
        var identifiers = new List<MediaIdentifier>(3);
        if (release.ImdbId is not null)
            identifiers.Add(new MediaIdentifier(MediaIdentifierScheme.Imdb, release.ImdbId));
        if (release.TmdbId is not null)
        {
            var scheme = release.Kind == ReleaseKind.Tv ? MediaIdentifierScheme.TmdbTv : MediaIdentifierScheme.Tmdb;
            identifiers.Add(new MediaIdentifier(scheme, release.TmdbId));
        }

        if (release.TvdbId is not null)
            identifiers.Add(new MediaIdentifier(MediaIdentifierScheme.Tvdb, release.TvdbId));
        return identifiers;
    }

    private static string? Blank(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
