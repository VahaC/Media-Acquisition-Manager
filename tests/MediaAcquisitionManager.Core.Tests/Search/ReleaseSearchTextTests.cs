using MediaAcquisitionManager.Core.Search;

namespace MediaAcquisitionManager.Core.Tests.Search;

// What Find another release searches for, from the names trackers and Prowlarr give: the work's title with its year in
// brackets, the Latin title of the two Toloka writes, a show rather than the season it held, and something to search by
// even when the name tells no title apart.
public sealed class ReleaseSearchTextTests
{
    [Theory]
    [InlineData("Interstellar (2014) BDRemux 1080p Ukr/Eng | Sub Eng", null, "Interstellar (2014)")]
    [InlineData("Interstellar.2014.1080p.BluRay.x264", null, "Interstellar (2014)")]
    // Toloka's whole title is the listing's description: the Latin title of the two finds the most.
    [InlineData("Interstellar (2014) BDRip 1080p", "Інтерстеллар / Interstellar (2014) BDRip 1080p Ukr/Eng", "Interstellar (2014)")]
    [InlineData("' (2016) HDTV 1080p", "Сім'я (2016) HDTV 1080p", "Сім'я (2016)")]
    // What Prowlarr leaves of a Ukrainian title can be another film's: the whole title comes first.
    [InlineData("9 (2009) BDRip", "Район 9 (2009) BDRip", "Район 9 (2009)")]
    // A description that names no title of a year leaves it to the listed title.
    [InlineData("Alien (1979) BDRip", "Uploaded by a robot", "Alien (1979)")]
    [InlineData("Blade.Runner.2049.2017.1080p", null, "Blade Runner 2049 (2017)")]
    [InlineData("Rambo: Last Blood [Extended Cut] (2019) BDRip", null, "Rambo: Last Blood (2019)")]
    public void For_a_film_is_its_title_with_its_year(string title, string? description, string expected)
    {
        //Arrange

        //Act
        var text = ReleaseSearchText.For(title, description, isTv: false);

        //Assert
        Assert.Equal(expected, text);
    }

    [Theory]
    // Season 1 among the seasons: the first year is the show's own.
    [InlineData("Yellowstone (S1-5) (2018-2024) WEB-DL", null, "Yellowstone (2018)")]
    [InlineData(
        "Yellowstone (Seasons 1-5) (2018-2024)", "Єллоустоун (Сезони 1-5) / Yellowstone (Seasons 1-5) (2018-2024)", "Yellowstone (2018)")]
    // A later season's year is the season's, not the show's (ADR 0020).
    [InlineData("Yellowstone (S5) (2022-2024) WEB-DL", null, "Yellowstone")]
    [InlineData("Yellowstone.S05E01.1080p.WEB-DL", null, "Yellowstone")]
    [InlineData("(2026) WEB-DL", "Мавка (Сезон 2, серії 1-9 з 9) (2026) WEB-DL", "Мавка")]
    // Episodes without a season: a series filed with one year.
    [InlineData("Death Note (E1-31 of 37) (2006) BDRip", null, "Death Note (2006)")]
    public void For_a_tv_release_is_its_show_with_the_shows_own_year_only(string title, string? description, string expected)
    {
        //Arrange

        //Act
        var text = ReleaseSearchText.For(title, description, isTv: true);

        //Assert
        Assert.Equal(expected, text);
    }

    // Toloka's names, as VendorSamples/Torznab lists them. The season marker is read up to what it doesn't know and leaves
    // its bracket open: "Ranma 1/2 (" of "(Season 1,2,3)".
    [Theory]
    [InlineData("Ранма 1/2 (Сезон 1,2, Сезон 3: серії 01 з 12) / Ranma 1/2 (Season 1,2,3) (2024-2026) WEB-DL 1080p H.265", "Ranma 1/2 (2024)")]
    [InlineData(
        "Вісімдесят шість (Сезон 1, Частина 1-2, серії 1-9 з 23) / 86 Eighty Six (Season 1, Part 1-2) (2021-2022) BDRip 1080p",
        "86 Eighty Six (2021)")]
    [InlineData("Блакитна коробка (Сезон 1, Сезон 2: серії 01-02 з хх) / Ao no Hako (Season 1,2) (2024-2026) WEB-DL 1080p", "Ao no Hako (2024)")]
    [InlineData("Сасакі та Пі (Сезон 1, Сезон 2; серії 01 з 12) / Sasaki to Pii-chan (Season 1,2) (2024-2026) WEB-DL 1080p", "Sasaki to Pii-chan (2024)")]
    [InlineData(
        "Загін Нінджя Какурейнджер (Сезон 1. Серії 1-8 з 53) / Ninja Sentai Kakuranger (Season 1. Episodes 1-8 out of 53) (1994) DVDRip-AVC",
        "Ninja Sentai Kakuranger (1994)")]
    [InlineData(
        "Мобільна броня Ґандам: Залізнокровні сироти (Сезон 1, Сезон 2: 01-13 з 25) / Kidou Senshi Gundam Iron-Blooded Orphans (Season 1, 2) (2015-2016) BDRip",
        "Kidou Senshi Gundam Iron-Blooded Orphans (2015)")]
    [InlineData("Чорна конюшина / Black Clover (Сезон 2, частина 1, серії 1-2 з 12) (2026) WEBDL 1080р", "Black Clover")]
    [InlineData("Мавка (Сезон 1, 2) (2024) WEB-DL", "Мавка (2024)")]
    public void For_a_season_marker_read_in_part_keeps_no_open_bracket(string title, string expected)
    {
        //Arrange

        //Act
        var text = ReleaseSearchText.For(title, null, isTv: true);

        //Assert
        Assert.Equal(expected, text);
    }

    // Which part of the work a release holds is this release's alone: with it, the search would find the failed release again.
    [Theory]
    [InlineData("Том і Джеррі: Класична колекція (5 зі 163) / Tom and Jerry: Classic Collection (5 of 163) (1940-1967) BDRemux", false, "Tom and Jerry: Classic Collection")]
    [InlineData("Секретні матеріали: Хочу вірити / The X-Files: I Want to Believe – Vrach Frankenshteyn (2008/2026) WEB-DL", false, "The X-Files: I Want to Believe – Vrach Frankenshteyn")]
    [InlineData("Harry Potter Collection (2001-2011) 1080p BluRay", false, "Harry Potter Collection")]
    [InlineData("James Bond [1962-2015] BDRemux", false, "James Bond")]
    // A bar between the titles, as well as a slash.
    [InlineData(
        "Янгол по сусідству мене розбещує (2 сезон) | Otonari no Tenshi-sama ni Itsunomanika Dame Ningen ni Sareteita Ken 2 (2 season)(10 із 12 серій) WEBDL-Rip 1080p",
        true, "Otonari no Tenshi-sama ni Itsunomanika Dame Ningen ni Sareteita Ken 2")]
    [InlineData("Блакитна коробка (Сезон 2) | Ao no Hako (Season 2) (2026) WEBDLRip H.265 1080p Ukr/Jap | Sub Ukr", true, "Ao no Hako")]
    [InlineData("NASCAR | Сезон 2026 | Етап 32 | Bank of America 400 Charlotte | Гонка (11.10.2026) WEB-DL 1080p", true, "NASCAR")]
    // Brackets that are the title's own: one that opens it, and those without a number.
    [InlineData("(500) Days of Summer (2009) BDRip", false, "(500) Days of Summer (2009)")]
    [InlineData("(500) Days of Summer BDRip", false, "(500) Days of Summer")]
    [InlineData("[REC] 2 (2009) BDRip", false, "[REC] 2 (2009)")]
    [InlineData("Birdman or (The Unexpected Virtue of Ignorance) (2014) BDRip", false, "Birdman or (The Unexpected Virtue of Ignorance) (2014)")]
    public void For_a_name_that_says_which_part_it_holds_is_the_works_title_alone(string title, bool isTv, string expected)
    {
        //Arrange

        //Act
        var text = ReleaseSearchText.For(title, null, isTv);

        //Assert
        Assert.Equal(expected, text);
    }

    [Theory]
    [InlineData("Interstellar BDRip 1080p", "Interstellar")]
    [InlineData("Interstellar.1080p.BluRay.x264-GROUP", "Interstellar")]
    [InlineData("Інтерстеллар / Interstellar [1080p]", "Interstellar")]
    [InlineData("Charlotte's Web DVDRip", "Charlotte's Web")]
    [InlineData("Interstellar", "Interstellar")]
    // Nothing before the quality: the name itself, never an empty search.
    [InlineData("1080p BluRay", "1080p BluRay")]
    public void For_a_name_without_a_year_is_what_stands_before_its_quality(string title, string expected)
    {
        //Arrange

        //Act
        var text = ReleaseSearchText.For(title, null, isTv: false);

        //Assert
        Assert.Equal(expected, text);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void For_a_longer_name_than_a_search_takes_is_cut_between_words(bool withYear)
    {
        //Arrange
        var name = string.Join(' ', Enumerable.Repeat("word", 60));

        //Act
        var text = ReleaseSearchText.For(withYear ? $"{name} (2014) BDRip" : name, null, isTv: false);

        //Assert
        // 40 words and the spaces between them are 199 characters: the 41st would not fit whole.
        var fitted = string.Join(' ', Enumerable.Repeat("word", 40));
        Assert.Equal(withYear ? $"{fitted} (2014)" : fitted, text);
        Assert.Null(ReleaseSearchRules.ValidateText(fitted));
    }
}
