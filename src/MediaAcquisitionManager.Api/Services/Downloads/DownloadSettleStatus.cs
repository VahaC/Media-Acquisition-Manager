namespace MediaAcquisitionManager.Api.Services.Downloads;

/// <summary>How a request to file a failed download away went.</summary>
public enum DownloadSettleStatus
{
    /// <summary>The job is among the finished ones now, or was already.</summary>
    Settled = 1,

    /// <summary>The caller has no such job: there is none, or it is another user's.</summary>
    NotFound = 2,

    /// <summary>The job didn't fail, so there is no failure to file away; nothing changed.</summary>
    NotFailed = 3,
}
