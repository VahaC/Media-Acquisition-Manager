using System.Globalization;
using System.Security.Cryptography;
using MediaAcquisitionManager.Core.Abstractions;
using MediaAcquisitionManager.Core.Enums;
using MediaAcquisitionManager.Core.Options;
using MediaAcquisitionManager.Infrastructure.Security;
using MediaAcquisitionManager.TestInfrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.Options;

namespace MediaAcquisitionManager.Infrastructure.Tests.Persistence;

// The AddDownloadFailureSettledUtc upgrade: a failed download now waits for its sender until they move it to Finished, and
// one that had failed before the upgrade was among the finished jobs, so it comes through filed away — and every other job
// with no time, as nothing of it failed. By EF's own operations — a column added in place and UpdateData by the status
// column —, with no statement written by hand (R22). The test migrates a fresh database to the migration before with the
// app's own migrator, writes jobs the way that schema stores them (raw SQL: today's model has the column the old table
// hasn't), then upgrades it as the app's start does.
public sealed class AddDownloadFailureSettledUtcMigrationTests : DatabaseTestBase
{
    private const string PreviousMigration = "20261228161548_AddSearchTmdbTvId";
    private const string ThisMigration = "20261229115939_AddDownloadFailureSettledUtc";

    private static readonly DateTime SentUtc = new DateTime(2026, 12, 20, 18, 0, 0, DateTimeKind.Utc).AddTicks(1_234_567);

    private static readonly IEncryptionService Encryption = new AesGcmEncryptionService(
        Options.Create(new EncryptionOptions { Key = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)) }));

    [Fact]
    public async Task Upgrade_files_every_failed_job_away_and_leaves_every_other_with_no_time()
    {
        //Arrange
        var cancellationToken = TestContext.Current.CancellationToken;
        var jobs = Enum.GetValues<DownloadJobStatus>().Append(DownloadJobStatus.Failed).Select(status => (Id: Guid.NewGuid(), Status: status)).ToList();
        await using (var db = CreateContext())
        {
            await db.GetService<IMigrator>().MigrateAsync(PreviousMigration, cancellationToken);
            // The release this upgrade leaves as it is: its factory writes it.
            var release = await new ReleaseDataFactory(db, Encryption, TimeProvider.System).Create(sourceConnectionId: null);
            foreach (var (id, status) in jobs)
            {
                await db.Database.ExecuteSqlRawAsync(
                    """
                    INSERT INTO "DownloadJobs" ("Id", "RequestId", "ReleaseId", "DownloadClientName", "DestinationName", "ClientDestinationKey", "Status",
                        "StatusChangedUtc", "CreatedUtc")
                    VALUES ({0}, {1}, {2}, 'qBittorrent', 'Movies', 'Movies', {3}, {4}, {4})
                    """,
                    [Text(id), Text(Guid.NewGuid()), Text(release.Id), status.ToString(), Text(SentUtc)],
                    cancellationToken);
            }
        }

        //Act
        await using (var db = CreateContext())
            await db.Database.MigrateAsync(cancellationToken);

        //Assert
        await using var check = CreateContext();
        var upgraded = await check.DownloadJobs.AsNoTracking().ToDictionaryAsync(job => job.Id, cancellationToken);
        Assert.Equal(jobs.Count, upgraded.Count);
        Assert.All(jobs, planted =>
        {
            var job = upgraded[planted.Id];
            // Whole otherwise: the status and when it last changed as they were.
            Assert.Equal((planted.Status, SentUtc), (job.Status, job.StatusChangedUtc));
            Assert.Equal(
                planted.Status == DownloadJobStatus.Failed ? new DateTime(2026, 12, 29, 0, 0, 0, DateTimeKind.Utc) : null,
                job.FailureSettledUtc);
        });
    }

    [Fact]
    public void Upgrade_adds_the_one_nullable_column_in_place_and_updates_the_failed_rows_by_their_status()
    {
        //Arrange
        using var db = CreateContext();

        //Act
        var script = db.GetService<IMigrator>().GenerateScript(PreviousMigration, ThisMigration);

        //Assert
        // A rebuild is EF's copy into an "ef_temp_" table with foreign keys off between transactions (warning 20410,
        // ADR 0009); this upgrade adds one nullable column in place and changes rows by one UPDATE EF wrote from UpdateData.
        Assert.DoesNotContain("ef_temp_", script, StringComparison.Ordinal);
        Assert.DoesNotContain("PRAGMA foreign_keys = 0", script, StringComparison.Ordinal);
        Assert.DoesNotContain("DROP ", script, StringComparison.Ordinal);
        Assert.DoesNotContain("CREATE ", script, StringComparison.Ordinal);
        var lines = script.Split('\n').Select(line => line.Trim()).ToList();
        Assert.Equal(
            ["ALTER TABLE \"DownloadJobs\" ADD \"FailureSettledUtc\" TEXT NULL;"],
            lines.Where(line => line.StartsWith("ALTER TABLE", StringComparison.Ordinal)));
        Assert.Equal(
            ["UPDATE \"DownloadJobs\" SET \"FailureSettledUtc\" = '2026-12-29 00:00:00'"],
            lines.Where(line => line.StartsWith("UPDATE", StringComparison.Ordinal)));
        Assert.Contains("WHERE \"Status\" = 'Failed';", script, StringComparison.Ordinal);
    }

    private static string Text(Guid value) => value.ToString().ToUpperInvariant();

    private static string Text(DateTime value) => value.ToString("yyyy-MM-dd HH:mm:ss.FFFFFFF", CultureInfo.InvariantCulture);
}
