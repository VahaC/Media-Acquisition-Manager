using System.Globalization;
using System.Text.RegularExpressions;
using MediaAcquisitionManager.Core.Recommendations;

namespace MediaAcquisitionManager.Core.Search;

/// <summary>
/// What the Search page searches for to find another release of a release's work: the work's title and, when known, its
/// year in brackets — "Interstellar (2014)" —, the line the page reads the year out of (ADR 0015). Pure, and read from the
/// release's name whenever it is asked for, as <see cref="ReleaseWorkClaims"/> is.
/// </summary>
/// <remarks>
/// <para>
/// Read from the name the release goes by first — its listing's description, else its title (ADR 0004) —, because a title
/// Prowlarr stripped of its Cyrillic letters can name another work: "9 (2009)" of "Район 9 (2009)". Of the titles a name
/// lists, the first in Latin script (<see cref="RecommendationQueryTitle.IsLatin"/>): it finds the most on Toloka, where a
/// recommendation is searched for by it too.
/// </para>
/// <para>
/// A TV release searches for its show, never for the season it held. Its year goes along only when it is the show's own:
/// "(S5) (2022-2024)" names its season's years (ADR 0020).
/// </para>
/// </remarks>
public static partial class ReleaseSearchText
{
    /// <summary>What a title is trimmed of: the signs that stand between it and what a name says besides.</summary>
    private static readonly char[] EdgeCharacters = [' ', '-', '–', '—', ':', '/', '|', ',', '.'];

    /// <summary>What a title's end is trimmed of besides: the bracket of what was cut off after it — "Ranma 1/2 (" of
    /// "Ranma 1/2 (Season 1,2,3)". Never its start, which can open with a bracket of its own: "(500) Days of Summer".</summary>
    private static readonly char[] CutEndCharacters = [.. EdgeCharacters, '(', '['];

    /// <summary>
    /// The line that searches for the work of the release listed as <paramref name="title"/>, with its listing's
    /// <paramref name="description"/> when it gave one. A name that tells no title apart — one without a year — gives what
    /// stands before its quality, else the whole of it. Never longer than a search takes
    /// (<see cref="ReleaseSearchRules.TextMaximumLength"/>), the year left out.
    /// </summary>
    public static string For(string title, string? description, bool isTv)
    {
        ArgumentNullException.ThrowIfNull(title);

        string[] listed = description is null ? [title] : [description, title];
        // A bar between titles is the slash Toloka mostly writes there: "Блакитна коробка (Сезон 2) | Ao no Hako (Season 2)".
        var names = listed.Select(name => name.Replace(" | ", " / ", StringComparison.Ordinal)).ToList();
        foreach (var name in names)
        {
            var claim = isTv ? ReleaseWorkClaims.ReadTv(name) : ReleaseWorkClaims.Read(name);
            if (Preferred(claim.Titles) is { } work)
            {
                return ReleaseWorkClaims.YearsToMatch(claim)?.Earliest is { } year
                    ? string.Create(CultureInfo.InvariantCulture, $"{Fitted(work)} ({year})")
                    : Fitted(work);
            }
        }

        return names.Select(BeforeQuality).OfType<string>().Select(Fitted).FirstOrDefault() ?? Fitted(names[0].Trim());
    }

    /// <summary>The title to search by: the first in Latin script, else the first with a letter or a digit; <c>null</c>
    /// when none has one, as what "Strip Cyrillic Letters" leaves of a Ukrainian title.</summary>
    private static string? Preferred(IEnumerable<string> titles)
    {
        var works = titles.Select(WithoutDetails).ToList();
        return works.FirstOrDefault(RecommendationQueryTitle.IsLatin) ?? works.FirstOrDefault(work => work.Any(char.IsLetterOrDigit));
    }

    /// <summary>
    /// <paramref name="title"/> up to its first bracket with a number in it: a span of years, "(5 of 163)", "(2 season)".
    /// What stands there says which part of the work this release holds, so a search for it would find this release alone.
    /// </summary>
    private static string WithoutDetails(string title)
    {
        var end = NumberedBracketPattern().Match(title) is { Success: true } bracket ? bracket.Index : title.Length;
        return title[..end].TrimStart(EdgeCharacters).TrimEnd(CutEndCharacters);
    }

    /// <summary>The title before a name's first quality word, written with spaces; <c>null</c> when nothing with a letter or
    /// a digit stands there.</summary>
    private static string? BeforeQuality(string name)
    {
        var end = QualityPattern().Match(name) is { Success: true } quality ? quality.Index : name.Length;
        return Preferred(WordSeparatorPattern().Replace(name[..end], " ").Split(" / "));
    }

    /// <summary><paramref name="text"/> as long as a search takes, cut between two words when it is longer.</summary>
    private static string Fitted(string text)
    {
        if (text.Length <= ReleaseSearchRules.TextMaximumLength)
            return text;
        var space = text.LastIndexOf(' ', ReleaseSearchRules.TextMaximumLength);
        return text[..(space > 0 ? space : ReleaseSearchRules.TextMaximumLength)];
    }

    /// <summary>A word that says how a release was made or how large its picture is, and that no title is likely to hold: not
    /// "web", "4K" or "cam" alone, which one can.</summary>
    [GeneratedRegex(
        @"(?<![\p{L}\p{N}])(?:(?:2160|1080|720|576|480|360)[pi]|[0-9]{3,4}x[0-9]{3,4}|(?:bd|br|blu-?ray|web|web-?dl|hd|hdtv|dvd|tv|sat|dvb|cam|ts)-?rip|(?:bd|uhd)?-?remux|web-?dl|hdtv|blu-?ray|dvd[59]?|(?:x|h\.?)26[45]|hevc|avc|xvid|divx)(?![\p{L}\p{N}])",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex QualityPattern();

    /// <summary>A bracket with a number in it, closed or not, that something stands before: "(500) Days of Summer" opens with
    /// a part of the title.</summary>
    [GeneratedRegex(@"(?<=\S\s*)[(\[][^)\]]*[0-9]", RegexOptions.CultureInvariant)]
    private static partial Regex NumberedBracketPattern();

    /// <summary>What separates the words of a scene name: whitespace, dots and underscores.</summary>
    [GeneratedRegex(@"[\s._]+", RegexOptions.CultureInvariant)]
    private static partial Regex WordSeparatorPattern();
}
