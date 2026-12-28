using System.Net;
using System.Net.Http.Json;
using System.Security;
using MediaAcquisitionManager.Api.Contracts;
using MediaAcquisitionManager.Core.Enums;
using MediaAcquisitionManager.TestInfrastructure.Auth;
using MediaAcquisitionManager.TestInfrastructure.Http;
using MediaAcquisitionManager.TestInfrastructure.Integrations;
using MediaAcquisitionManager.TestInfrastructure.Seeders;
using Microsoft.EntityFrameworkCore;

namespace MediaAcquisitionManager.Api.Tests.Search;

// ADR 0012 (0.5.1) — a search that gives an id names one work, and its release list is that work's. Vasyl's report of
// 2026-12-28: a recommendation's Releases for "The Kid" (1921, TMDb 10098) listed "Ghost in the Shell / Koukaku
// Kidoutai" twice, "Billy the Kid" and two more before the film's own release, sixth: Toloka finds "kid" anywhere in a
// name, "Kidoutai" too. Read against what Toloka answered him. The others are counted, and listed when asked for; a
// recommended series names itself by its TMDb TV id, and a search without an id lists everything, as before.
public sealed class SearchReleasesOfOneWorkHttpTests : IClassFixture<MediaAcquisitionManagerApiFactory>, IAsyncLifetime
{
    private const string BaseUrl = "/api/searches";
    private const string TolokaAddress = "http://prowlarr.test:9696/1/api";
    private const string ApiKey = "planted-torznab-key-0001";

    private const string Ghost = "Ghost in the Shell / Koukaku Kidoutai (1995) BDRip 1080p Ukr/Jap";
    private const string Ghost2 = "Ghost in the Shell 2: Innocence (2004) BDRip 1080p Ukr/Jap";
    private const string TheKid = "The Kid (1921) BDRip 1080p H.265 Ukr/Zxx | Sub Ukr/Eng";

    /// <summary>The film as a gateway writes a Ukrainian-only release: its title is in the description alone.</summary>
    private const string TheKidInUkrainian = "(1921) DVDRip Ukr";

    /// <summary>A release named by neither title nor year, which the listing's own id tells.</summary>
    private const string TheKidById = "Charlie Chaplin Collection DVD5";

    private const string TheKidOf2019 = "The Kid (2019) BDRip 720p Ukr/Eng";
    private const string BillyOfSeason1 = "Billy the Kid (S1) (2022) WEB-DL 1080p Ukr/Eng";
    private const string BillyOfSeason2 = "Billy the Kid (S2) (2023) WEB-DL 1080p Ukr/Eng";

    private readonly MediaAcquisitionManagerApiFactory _factory;
    private AuthorizedUser _member = null!;
    private FakeTorznabServer _toloka = null!;

    public SearchReleasesOfOneWorkHttpTests(MediaAcquisitionManagerApiFactory factory) => _factory = factory;

    public async ValueTask InitializeAsync()
    {
        await _factory.ResetAsync();
        var users = new UserSeeder(_factory.Scope);
        await users.CreateAuthorizedOwner("owner");
        _member = await users.CreateAuthorized("member");

        _toloka = new FakeTorznabServer(TolokaAddress, ApiKey)
        {
            SearchXml = TorznabSamples.Feed(
                Item(Ghost, "k1", "2000", 60, "Привид у броні / Ghost in the Shell / Koukaku Kidoutai (1995) BDRip 1080p Ukr/Jap"),
                Item(Ghost2, "k2", "2000", 30),
                Item(TheKidOf2019, "k3", "2000", 20, "Малюк / The Kid (2019) BDRip 720p Ukr/Eng"),
                Item(TheKid, "k4", "2000", 9, "Малюк / The Kid (1921) BDRip 1080p H.265 Ukr/Zxx | Sub Ukr/Eng"),
                Item(TheKidInUkrainian, "k5", "2000", 5, "Малюк (1921) DVDRip Ukr"),
                Item(TheKidById, "k6", "2000", 1, extra: """<torznab:attr name="tmdbid" value="10098" />""")),
            TvSearchXml = TorznabSamples.Feed(
                Item(BillyOfSeason1, "k7", "5000", 40, "Біллі Кід / Біллі Малюк (Сезон 1) / Billy the Kid (Season 1) (2022) WEB-DL 1080p Ukr/Eng"),
                Item(BillyOfSeason2, "k8", "5000", 35, "Біллі Кід / Біллі Малюк (Сезон 2) / Billy the Kid (Season 2) (2023) WEB-DL 1080p Ukr/Eng")),
        };
        _toloka.Arm(_factory.TorznabHttp);
        await new IntegrationConnectionSeeder(_factory.Scope).Create("torznab", "Toloka", TolokaAddress, apiKey: ApiKey);
    }

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;

    [Fact]
    public async Task Releases_of_a_search_by_a_films_id_lists_that_films_releases_alone_and_counts_the_others()
    {
        //Arrange
        var cancellationToken = TestContext.Current.CancellationToken;
        // As the card's run stored it: the Ukrainian title is the catalog's, not the search's.
        await new CatalogWorkSeeder(_factory.Scope).Create(MediaWorkKind.Movie, "10098", "Малюк", new DateOnly(1921, 1, 21), originalTitle: "The Kid");
        var search = await CreateSearchAsync(new SearchRequest("The Kid", "1921", TmdbId: "10098"), cancellationToken);

        //Act
        var list = await ReleasesAsync(search, "", cancellationToken);

        //Assert
        Assert.Equal([TheKid, TheKidInUkrainian, TheKidById], list.Items.Select(release => release.Title));
        Assert.Equal((3, 5), (list.TotalCount, list.OtherWorksCount));
        // The source still says all it answered: what is left out is counted, never hidden in silence.
        Assert.Equal(8, Assert.Single(search.Sources).ReleaseCount);
    }

    [Fact]
    public async Task Releases_of_a_film_the_catalog_does_not_know_go_by_the_title_and_the_year_searched_for()
    {
        //Arrange
        var cancellationToken = TestContext.Current.CancellationToken;
        var search = await CreateSearchAsync(new SearchRequest("The Kid", "1921", TmdbId: "10098"), cancellationToken);

        //Act
        var list = await ReleasesAsync(search, "", cancellationToken);

        //Assert
        // "Малюк" alone: nothing the search knows says it is this film.
        Assert.Equal([TheKid, TheKidById], list.Items.Select(release => release.Title));
        Assert.Equal(6, list.OtherWorksCount);
    }

    [Theory]
    [InlineData("true")]
    [InlineData(" TRUE ")]
    public async Task Releases_lists_the_other_works_too_when_asked_for_them(string otherWorks)
    {
        //Arrange
        var cancellationToken = TestContext.Current.CancellationToken;
        var search = await CreateSearchAsync(new SearchRequest("The Kid", "1921", TmdbId: "10098"), cancellationToken);

        //Act
        var list = await ReleasesAsync(search, $"&otherWorks={Uri.EscapeDataString(otherWorks)}", cancellationToken);

        //Assert
        // One list in the order asked for, the film's own not put first.
        Assert.Equal(
            [Ghost, BillyOfSeason1, BillyOfSeason2, Ghost2, TheKidOf2019, TheKid, TheKidInUkrainian, TheKidById],
            list.Items.Select(release => release.Title));
        Assert.Equal((8, 6), (list.TotalCount, list.OtherWorksCount));
    }

    [Theory]
    [InlineData("&kind=Tv", 0, 2)]
    [InlineData("&quality=720", 0, 1)]
    [InlineData("&quality=1080", 1, 4)]
    [InlineData("&otherWorks=", 2, 6)]
    [InlineData("&otherWorks=false", 2, 6)]
    public async Task Releases_counts_the_other_works_among_those_the_filters_keep(string query, int total, int others)
    {
        //Arrange
        var cancellationToken = TestContext.Current.CancellationToken;
        var search = await CreateSearchAsync(new SearchRequest("The Kid", "1921", TmdbId: "10098"), cancellationToken);

        //Act
        var list = await ReleasesAsync(search, query, cancellationToken);

        //Assert
        Assert.Equal((total, others), (list.TotalCount, list.OtherWorksCount));
        Assert.Equal(total, list.Items.Count);
    }

    [Fact]
    public async Task Releases_of_a_search_by_a_shows_id_lists_every_season_of_that_show_alone()
    {
        //Arrange
        var cancellationToken = TestContext.Current.CancellationToken;
        await new CatalogWorkSeeder(_factory.Scope).Create(MediaWorkKind.Series, "155226", "Біллі Кід", new DateOnly(2022, 4, 24), originalTitle: "Billy the Kid");

        //Act
        var search = await CreateSearchAsync(new SearchRequest("Billy the Kid", "2022", TmdbTvId: " 155226 "), cancellationToken);
        var list = await ReleasesAsync(search, "", cancellationToken);

        //Assert
        Assert.Equal(("155226", null), (search.TmdbTvId, search.TmdbId));
        Assert.Equal([BillyOfSeason1, BillyOfSeason2], list.Items.Select(release => release.Title));
        Assert.Equal((2, 6), (list.TotalCount, list.OtherWorksCount));
        await _factory.WithDbAsync(async db =>
            Assert.Equal("155226", (await db.Searches.AsNoTracking().SingleAsync(cancellationToken)).TmdbTvId));
    }

    [Fact]
    public async Task Releases_of_a_shows_search_keep_those_that_name_no_season_or_no_year()
    {
        //Arrange
        var cancellationToken = TestContext.Current.CancellationToken;
        // Toloka's own answer for the show: its documentaries (5080) hold whole series named like films.
        const string miniSeries = "Planet Earth (Mini Series) (2006) BDRip 720p Ukr/Eng";
        const string wholeSeries = "Planet Earth (2006) DVDRip Ukr";
        const string sceneName = "Planet.Earth.S01E01.1080p.BluRay.x264";
        _toloka.SearchXml = TorznabSamples.Feed(
            Item(miniSeries, "p1", "5080", 50, "Планета Земля (міні серіал) / Planet Earth (Mini Series) (2006) BDRip 720p Ukr/Eng"),
            Item("Planet Earth II (2016) BDRip 1080p Ukr/Eng", "p2", "5080", 40, "Планета Земля 2 / Planet Earth II (2016) BDRip 1080p Ukr/Eng"),
            Item(wholeSeries, "p3", "5080", 30),
            Item("Planet Earth (2011) BDRip", "p4", "2000", 20));
        _toloka.TvSearchXml = TorznabSamples.Feed(
            Item(sceneName, "p5", "5000", 10),
            Item("Planet Earth III (S1) (2023) WEB-DL 1080p", "p6", "5000", 5));
        await new CatalogWorkSeeder(_factory.Scope).Create(MediaWorkKind.Series, "1044", "Планета Земля", new DateOnly(2006, 3, 5), originalTitle: "Planet Earth");
        var search = await CreateSearchAsync(new SearchRequest("Planet Earth", "2006", TmdbTvId: "1044"), cancellationToken);

        //Act
        var list = await ReleasesAsync(search, "", cancellationToken);

        //Assert
        Assert.Equal([miniSeries, wholeSeries, sceneName], list.Items.Select(release => release.Title));
        Assert.Equal(3, list.OtherWorksCount);
    }

    [Fact]
    public async Task Releases_of_a_films_search_leave_out_a_show_of_its_title_and_year()
    {
        //Arrange
        var cancellationToken = TestContext.Current.CancellationToken;
        const string film = "Fargo (1996) BDRip 1080p";
        _toloka.SearchXml = TorznabSamples.Feed(Item(film, "f1", "2000", 5));
        _toloka.TvSearchXml = TorznabSamples.Feed(Item("Fargo (S1) (1996) WEB-DL 1080p", "f2", "5000", 9), Item("Fargo.S01E01.1080p.WEB", "f3", "5000", 8));
        await new CatalogWorkSeeder(_factory.Scope).Create(MediaWorkKind.Movie, "275", "Фарґо", new DateOnly(1996, 3, 8), originalTitle: "Fargo");
        var search = await CreateSearchAsync(new SearchRequest("Fargo", "1996", TmdbId: "275"), cancellationToken);

        //Act
        var list = await ReleasesAsync(search, "", cancellationToken);

        //Assert
        Assert.Equal([film], list.Items.Select(release => release.Title));
        Assert.Equal(2, list.OtherWorksCount);
    }

    [Fact]
    public async Task Releases_of_a_search_without_an_id_lists_everything_the_sources_found()
    {
        //Arrange
        var cancellationToken = TestContext.Current.CancellationToken;
        var search = await CreateSearchAsync(new SearchRequest("The Kid", "1921"), cancellationToken);

        //Act
        var list = await ReleasesAsync(search, "", cancellationToken);

        //Assert
        Assert.Equal((8, 0), (list.TotalCount, list.OtherWorksCount));
    }

    [Fact]
    public async Task Releases_go_by_the_title_alone_when_no_year_of_the_work_is_known()
    {
        //Arrange
        var cancellationToken = TestContext.Current.CancellationToken;
        var search = await CreateSearchAsync(new SearchRequest("The Kid", ImdbId: "tt0012349"), cancellationToken);

        //Act
        var list = await ReleasesAsync(search, "", cancellationToken);

        //Assert
        // Nothing tells the film of 1921 from the one of 2019: both stay, for the person to tell apart.
        Assert.Equal([TheKidOf2019, TheKid], list.Items.Select(release => release.Title));
        Assert.Equal(6, list.OtherWorksCount);
    }

    [Fact]
    public async Task Releases_of_a_search_by_an_imdb_id_go_by_what_the_catalog_knows_of_it()
    {
        //Arrange
        var cancellationToken = TestContext.Current.CancellationToken;
        await new CatalogWorkSeeder(_factory.Scope).Create(
            MediaWorkKind.Movie, "10098", "Малюк", new DateOnly(1921, 1, 21), imdbId: "tt0012349", originalTitle: "The Kid");
        var search = await CreateSearchAsync(new SearchRequest("kid", ImdbId: "tt0012349"), cancellationToken);

        //Act
        var list = await ReleasesAsync(search, "", cancellationToken);

        //Assert
        // Its titles, its year and, for the release that gives nothing else, its TMDb id.
        Assert.Equal([TheKid, TheKidInUkrainian, TheKidById], list.Items.Select(release => release.Title));
    }

    [Fact]
    public async Task Releases_keep_a_shows_when_its_number_is_typed_into_the_films_id_field()
    {
        //Arrange
        var cancellationToken = TestContext.Current.CancellationToken;
        var search = await CreateSearchAsync(new SearchRequest("Billy the Kid", "2022", TmdbId: "155226"), cancellationToken);

        //Act
        var list = await ReleasesAsync(search, "", cancellationToken);

        //Assert
        // The page has one TMDb id field, and no film of that number is known.
        Assert.Equal([BillyOfSeason1, BillyOfSeason2], list.Items.Select(release => release.Title));
    }

    [Fact]
    public async Task Releases_refuses_a_flag_that_is_neither_true_nor_false()
    {
        //Arrange
        var cancellationToken = TestContext.Current.CancellationToken;
        var search = await CreateSearchAsync(new SearchRequest("The Kid", "1921", TmdbId: "10098"), cancellationToken);

        //Act
        var response = await _factory.GetHttpRequest($"{BaseUrl}/{search.Id}/releases?otherWorks=yes", _member.AccessToken);

        //Assert
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("“yes” is neither true nor false.", await response.ReadErrorAsync(cancellationToken));
    }

    [Fact]
    public async Task Create_refuses_a_shows_id_that_is_not_a_number_and_stores_nothing()
    {
        //Arrange
        var cancellationToken = TestContext.Current.CancellationToken;

        //Act
        var response = await _factory.PostHttpRequest(BaseUrl, _member.AccessToken, new SearchRequest("Billy the Kid", TmdbTvId: "tt0012349"));

        //Assert
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(
            "“tt0012349” is not a TMDb id, which is a number such as 157336.",
            await response.ReadErrorAsync(cancellationToken));
        await _factory.WithDbAsync(async db => Assert.Empty(await db.Searches.AsNoTracking().ToListAsync(cancellationToken)));
    }

    // ── helpers ─────────────────────────────────────────────────────────────────────────────────

    /// <summary>One release Toloka lists in <paramref name="category"/>, its page under <paramref name="topic"/>, with
    /// <paramref name="description"/> — the topic's whole title — when given and <paramref name="extra"/>'s attrs.</summary>
    private static string Item(string title, string topic, string category, int seeders, string? description = null, string extra = "") =>
        TorznabSamples.Item(
            title,
            $"{TorznabSamples.DownloadBaseFor(TolokaAddress)}download?apikey={ApiKey}&file={topic}",
            comments: $"https://toloka.to/{topic}",
            extra: $"""<category>{category}</category><torznab:attr name="seeders" value="{seeders}" />"""
                + (description is null ? "" : $"<description>{SecurityElement.Escape(description)}</description>")
                + extra);

    /// <summary>A search by the member; throws unless it was created.</summary>
    private async Task<SearchResponse> CreateSearchAsync(SearchRequest request, CancellationToken cancellationToken)
    {
        var response = await _factory.PostHttpRequest(BaseUrl, _member.AccessToken, request);
        if (response.StatusCode != HttpStatusCode.Created)
            throw new InvalidOperationException($"The search answered {(int)response.StatusCode}: {await response.Content.ReadAsStringAsync(cancellationToken)}");
        return (await response.Content.ReadFromJsonAsync<SearchResponse>(MediaAcquisitionManagerApiFactory.JsonOptions, cancellationToken))!;
    }

    /// <summary>The releases of <paramref name="search"/> with <paramref name="query"/> ("&amp;kind=Tv"), on one page;
    /// throws unless they were listed.</summary>
    private async Task<SearchReleaseListResponse> ReleasesAsync(SearchResponse search, string query, CancellationToken cancellationToken)
    {
        var response = await _factory.GetHttpRequest($"{BaseUrl}/{search.Id}/releases?pageSize=100{query}", _member.AccessToken);
        if (response.StatusCode != HttpStatusCode.OK)
            throw new InvalidOperationException($"The list answered {(int)response.StatusCode}: {await response.Content.ReadAsStringAsync(cancellationToken)}");
        return (await response.Content.ReadFromJsonAsync<SearchReleaseListResponse>(MediaAcquisitionManagerApiFactory.JsonOptions, cancellationToken))!;
    }
}
