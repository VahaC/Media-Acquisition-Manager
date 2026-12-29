using MediaAcquisitionManager.Api.Contracts;
using MediaAcquisitionManager.Core.Texts;

namespace MediaAcquisitionManager.Api.Services.Downloads;

/// <summary>What a request to file a failed download away answered.</summary>
/// <param name="Status">How it went.</param>
/// <param name="Job">The job, filed away, when <see cref="DownloadSettleStatus.Settled"/>.</param>
/// <param name="Error">The sentence saying why not, when <see cref="DownloadSettleStatus.NotFailed"/>.</param>
public sealed record DownloadSettleResult(DownloadSettleStatus Status, DownloadJobDto? Job, Message? Error)
{
    public static DownloadSettleResult NotFound { get; } = new(DownloadSettleStatus.NotFound, null, null);

    public static DownloadSettleResult Settled(DownloadJobDto job) => new(DownloadSettleStatus.Settled, job, null);

    public static DownloadSettleResult NotFailed(Message error) => new(DownloadSettleStatus.NotFailed, null, error);
}
