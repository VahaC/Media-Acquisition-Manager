using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using MediaAcquisitionManager.Api.Contracts;
using MediaAcquisitionManager.Api.Services.Downloads;
using MediaAcquisitionManager.Core.Entities;
using MediaAcquisitionManager.Core.Enums;
using MediaAcquisitionManager.Core.Texts;
using MediaAcquisitionManager.Infrastructure.Persistence;
using MediaAcquisitionManager.TestInfrastructure.Auth;
using MediaAcquisitionManager.TestInfrastructure.Data;
using MediaAcquisitionManager.TestInfrastructure.Http;
using MediaAcquisitionManager.TestInfrastructure.Integrations;
using MediaAcquisitionManager.TestInfrastructure.Seeders;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace MediaAcquisitionManager.Api.Tests.Downloads;

// A failed download waits for its sender (Needs you) until they move it to Finished: POST /api/downloads/{id}/settle is 200
// with the job, still Failed with its error, and the time it was filed away; its row and one audit row, and nothing sent to
// the client. Again, it is the same 200 with the first time and no second row. A job that didn't fail is 409 with why;
// another user's — the installation owner's reach included — and one that never was are a bare 404. And what the job page's
// Find another release searches for is on a failed job alone.
public sealed class DownloadsSettleHttpTests : IClassFixture<MediaAcquisitionManagerApiFactory>, IAsyncLifetime
{
    private const string BaseUrl = "/api/downloads";
    private const string TolokaAddress = "http://prowlarr.test:9696/1/api";
    private const string ReleaseTitle = "Interstellar (2014) BDRip 1080p";

    // Spelled out rather than read from the product code: this is what the Jobs page shows.
    private const string NotFailedError = "This download didn't fail, so there's nothing to move to Finished.";

    private readonly MediaAcquisitionManagerApiFactory _factory;
    private IReleaseSeeder _releases = null!;
    private AuthorizedUser _owner = null!;
    private AuthorizedUser _member = null!;
    private IntegrationConnectionEntity _toloka = null!;
    private IntegrationConnectionEntity _client = null!;
    private DestinationMappingEntity _movies = null!;

    public DownloadsSettleHttpTests(MediaAcquisitionManagerApiFactory factory) => _factory = factory;

    public async ValueTask InitializeAsync()
    {
        await _factory.ResetAsync();
        var integrations = new IntegrationConnectionSeeder(_factory.Scope);
        _releases = new ReleaseSeeder(_factory.Scope);
        var users = new UserSeeder(_factory.Scope);
        _owner = await users.CreateAuthorizedOwner("owner");
        _member = await users.CreateAuthorized("member");
        _toloka = await integrations.Create("torznab", "Toloka", TolokaAddress, apiKey: "planted-torznab-key-0001");
        // Nothing answers it: filing a job away never asks the client.
        _client = await integrations.Create(
            "qbittorrent", "qBittorrent", FakeQBittorrentServer.DefaultBaseUrl, userName: FakeQBittorrentServer.DefaultUserName, password: "secret");
        _movies = await new DestinationMappingSeeder(_factory.Scope).Create(_client, "Movies", "Movies", isDefault: true);
    }

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;

    [Fact]
    public async Task Settle_is_200_with_the_job_still_failed_filed_away_its_row_and_its_audit_row()
    {
        //Arrange
        var cancellationToken = TestContext.Current.CancellationToken;
        var job = await PlantAsync(_member, DownloadJobStatus.Failed);
        await _factory.WithDbAsync(async db => await db.DownloadJobs.ExecuteUpdateAsync(
            setters => setters.SetProperty(row => row.Error, Message.Of("downloads.follow.missing", ("client", "qBittorrent"))), cancellationToken));
        var before = await ReadAsync(_member, job.Id, cancellationToken);
        _factory.Time.Advance(TimeSpan.FromMinutes(3));
        var settledUtc = _factory.Time.GetUtcNow().UtcDateTime;
        _factory.Logs.Clear();

        //Act
        var response = await SettleAsync(_member, job.Id);

        //Assert
        // The job as it was: Failed since it failed, with why.
        var settled = await ReadJobAsync(response, cancellationToken);
        Assert.NotNull(before.Error);
        Assert.Null(before.FailureSettledUtc);
        Assert.Equivalent(before with { FailureSettledUtc = settledUtc }, settled, strict: true);
        Assert.Equivalent(settled, await ReadAsync(_member, job.Id, cancellationToken), strict: true);
        await _factory.WithDbAsync(async db =>
        {
            var row = await db.DownloadJobs.AsNoTracking().SingleAsync(cancellationToken);
            Assert.Equal((DownloadJobStatus.Failed, (DateTime?)settledUtc, job.StatusChangedUtc), (row.Status, row.FailureSettledUtc, row.StatusChangedUtc));
            var audit = await db.AuditEvents.AsNoTracking().SingleAsync(cancellationToken);
            Assert.Equal(
                (AuditAction.DownloadFailureSettled, (Guid?)_member.User.Id, "member", (AuditTargetKind?)AuditTargetKind.DownloadJob, (Guid?)job.Id, ReleaseTitle, settledUtc),
                (audit.Action, audit.ActorUserId, audit.ActorUserName, audit.TargetKind, audit.TargetId, audit.TargetName, audit.CreatedUtc));
        });
        Assert.Empty(_factory.QBittorrentHttp.Requests);
        var logged = Assert.Single(_factory.Logs.Entries, entry => entry.Category == typeof(DownloadService).FullName);
        Assert.Equal((LogLevel.Information, $"member filed away failed download job {job.Id}."), (logged.Level, logged.Message));
    }

    [Fact]
    public async Task Settle_moves_the_job_from_needs_you_to_finished()
    {
        //Arrange
        var cancellationToken = TestContext.Current.CancellationToken;
        var job = await PlantAsync(_member, DownloadJobStatus.Failed);
        var before = await ListAsync(_member, "NeedsYou", cancellationToken);

        //Act
        await SettleAsync(_member, job.Id);

        //Assert
        Assert.Equal((job.Id, 1), (Assert.Single(before.Items).Id, before.NeedsYouCount));
        var needsYou = await ListAsync(_member, "NeedsYou", cancellationToken);
        Assert.Empty(needsYou.Items);
        Assert.Equal((0, 0), (needsYou.NeedsYouCount, needsYou.InProgressCount));
        Assert.Equal(job.Id, Assert.Single((await ListAsync(_member, "Finished", cancellationToken)).Items).Id);
    }

    [Fact]
    public async Task Settle_twice_is_the_same_200_with_the_first_time_and_one_audit_row()
    {
        //Arrange
        var cancellationToken = TestContext.Current.CancellationToken;
        var job = await PlantAsync(_member, DownloadJobStatus.Failed);
        var first = await ReadJobAsync(await SettleAsync(_member, job.Id), cancellationToken);
        // Later, but within the access token's life.
        _factory.Time.Advance(TimeSpan.FromMinutes(1));

        //Act
        var again = await SettleAsync(_member, job.Id);

        //Assert
        Assert.Equivalent(first, await ReadJobAsync(again, cancellationToken), strict: true);
        await _factory.WithDbAsync(async db => Assert.Equal(1, await db.AuditEvents.CountAsync(cancellationToken)));
    }

    [Theory]
    [InlineData(DownloadJobStatus.Created)]
    [InlineData(DownloadJobStatus.Submitted)]
    [InlineData(DownloadJobStatus.Downloading)]
    [InlineData(DownloadJobStatus.Paused)]
    [InlineData(DownloadJobStatus.Downloaded)]
    [InlineData(DownloadJobStatus.NeedsLinking)]
    [InlineData(DownloadJobStatus.Cancelled)]
    public async Task Settle_of_a_job_that_did_not_fail_is_409_with_why_and_changes_nothing(DownloadJobStatus status)
    {
        //Arrange
        var cancellationToken = TestContext.Current.CancellationToken;
        var job = await PlantAsync(_member, status);
        var before = await RowAsync(job.Id, cancellationToken);

        //Act
        var response = await SettleAsync(_member, job.Id);

        //Assert
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal(NotFailedError, await response.ReadErrorAsync(cancellationToken));
        await AssertUnchangedAsync(before, cancellationToken);
    }

    [Fact]
    public async Task Settle_refused_for_a_reader_of_ukrainian_says_why_in_it()
    {
        //Arrange
        var cancellationToken = TestContext.Current.CancellationToken;
        var job = await PlantAsync(_member, DownloadJobStatus.Downloaded);
        using var request = new HttpRequestMessage(HttpMethod.Post, $"{BaseUrl}/{job.Id}/settle");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _member.AccessToken);
        request.Headers.AcceptLanguage.ParseAdd("uk");

        //Act
        var response = await _factory.SendHttpRequest(request);

        //Assert
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal(
            "Це завантаження не завершилося помилкою, тому переміщувати його на вкладку «Завершені» не потрібно.",
            await response.ReadErrorAsync(cancellationToken));
    }

    [Fact]
    public async Task Settle_of_another_users_job_is_a_bare_404_even_for_the_installation_owner()
    {
        //Arrange
        var cancellationToken = TestContext.Current.CancellationToken;
        var job = await PlantAsync(_member, DownloadJobStatus.Failed);
        var before = await RowAsync(job.Id, cancellationToken);
        var other = await new UserSeeder(_factory.Scope).CreateAuthorized("other");

        //Act
        var forOwner = await SettleAsync(_owner, job.Id);
        var forOther = await SettleAsync(other, job.Id);

        //Assert
        await AssertBare404Async(forOwner, cancellationToken);
        await AssertBare404Async(forOther, cancellationToken);
        await AssertUnchangedAsync(before, cancellationToken);
    }

    [Fact]
    public async Task Settle_of_a_job_that_never_was_is_a_bare_404()
    {
        //Arrange
        var cancellationToken = TestContext.Current.CancellationToken;

        //Act
        var response = await SettleAsync(_member, Guid.NewGuid());

        //Assert
        await AssertBare404Async(response, cancellationToken);
    }

    [Fact]
    public async Task Settle_without_a_token_is_401()
    {
        //Arrange
        var cancellationToken = TestContext.Current.CancellationToken;
        var job = await PlantAsync(_member, DownloadJobStatus.Failed);
        var before = await RowAsync(job.Id, cancellationToken);

        //Act
        var response = await _factory.PostHttpRequest($"{BaseUrl}/{job.Id}/settle");

        //Assert
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        await AssertUnchangedAsync(before, cancellationToken);
    }

    // ── what another release is searched for by ─────────────────────────────────────────────────

    [Fact]
    public async Task Failed_job_says_what_searches_for_another_release_of_its_work_from_the_listings_whole_title()
    {
        //Arrange
        var cancellationToken = TestContext.Current.CancellationToken;
        var film = await PlantAsync(_member, DownloadJobStatus.Failed, description: "Інтерстеллар / Interstellar (2014) BDRip 1080p Ukr/Eng");
        var show = await _releases.Create(_toloka, "Yellowstone (S5) (2022-2024) WEB-DL", ReleaseKind.Tv);
        var showJob = await Jobs().Create(show.Id, _client.Id, _client.Name, _movies.Id, DownloadJobStatus.Failed, _member.User.Id);

        //Act
        var answeredFilm = await ReadAsync(_member, film.Id, cancellationToken);
        var answeredShow = await ReadAsync(_member, showJob.Id, cancellationToken);

        //Assert
        Assert.Equal("Interstellar (2014)", answeredFilm.SearchText);
        // The series, not its season's year.
        Assert.Equal("Yellowstone", answeredShow.SearchText);
    }

    [Theory]
    [InlineData(DownloadJobStatus.Downloading)]
    [InlineData(DownloadJobStatus.Downloaded)]
    [InlineData(DownloadJobStatus.Cancelled)]
    public async Task Job_that_did_not_fail_carries_no_search(DownloadJobStatus status)
    {
        //Arrange
        var cancellationToken = TestContext.Current.CancellationToken;
        var job = await PlantAsync(_member, status);

        //Act
        var answered = await ReadAsync(_member, job.Id, cancellationToken);

        //Assert
        Assert.Null(answered.SearchText);
    }

    // ── helpers ─────────────────────────────────────────────────────────────────────────────────

    private Task<HttpResponseMessage> SettleAsync(AuthorizedUser user, Guid jobId) =>
        _factory.PostHttpRequest($"{BaseUrl}/{jobId}/settle", user.AccessToken);

    /// <summary>A job of <paramref name="user"/>'s left <paramref name="status"/>.</summary>
    private async Task<DownloadJobEntity> PlantAsync(AuthorizedUser user, DownloadJobStatus status, string? description = null)
    {
        var release = await _releases.CreateFound(user.User, _toloka, ReleaseTitle, description: description);
        return await Jobs().Create(release.Id, _client.Id, _client.Name, _movies.Id, status, user.User.Id);
    }

    private DownloadJobDataFactory Jobs() => new(_factory.Scope.GetRequiredService<ApplicationDbContext>(), _factory.Time);

    private async Task<DownloadJobEntity> RowAsync(Guid jobId, CancellationToken cancellationToken)
    {
        DownloadJobEntity? row = null;
        await _factory.WithDbAsync(async db => row = await db.DownloadJobs.AsNoTracking().SingleAsync(job => job.Id == jobId, cancellationToken));
        return row!;
    }

    /// <summary>The job's row as it was, and no audit row.</summary>
    private async Task AssertUnchangedAsync(DownloadJobEntity before, CancellationToken cancellationToken)
    {
        Assert.Equivalent(before, await RowAsync(before.Id, cancellationToken), strict: true);
        await _factory.WithDbAsync(async db => Assert.Equal(0, await db.AuditEvents.CountAsync(cancellationToken)));
    }

    private async Task<DownloadJobDto> ReadAsync(AuthorizedUser user, Guid jobId, CancellationToken cancellationToken) =>
        await ReadJobAsync(await _factory.GetHttpRequest($"{BaseUrl}/{jobId}", user.AccessToken), cancellationToken);

    private static async Task<DownloadJobDto> ReadJobAsync(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<DownloadJobDto>(MediaAcquisitionManagerApiFactory.JsonOptions, cancellationToken))!;
    }

    private async Task<DownloadJobListResponse> ListAsync(AuthorizedUser user, string view, CancellationToken cancellationToken)
    {
        var response = await _factory.GetHttpRequest($"{BaseUrl}?view={view}", user.AccessToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<DownloadJobListResponse>(MediaAcquisitionManagerApiFactory.JsonOptions, cancellationToken))!;
    }

    /// <summary>A 404 with nothing in it: the same answer a job that never was gets (house rule 6).</summary>
    private static async Task AssertBare404Async(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("", await response.Content.ReadAsStringAsync(cancellationToken));
    }
}
