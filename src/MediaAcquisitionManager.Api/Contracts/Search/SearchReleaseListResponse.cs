namespace MediaAcquisitionManager.Api.Contracts;

/// <summary>One page of a stored search's releases (MAM-12).</summary>
/// <param name="Items">The releases on this page, in the order asked for.</param>
/// <param name="TotalCount">Every release matching the filters, across all pages.</param>
/// <param name="Page">The page, counted from 1, as asked for.</param>
/// <param name="PageSize">The page size, as asked for.</param>
/// <param name="OtherWorksCount">How many of the releases matching the filters aren't of the work the search
/// names by an id: left out of <paramref name="Items"/> and <paramref name="TotalCount"/> unless the request asked
/// for them (<see cref="SearchReleaseListRequest.OtherWorks"/>). 0 for a search that gives no id.</param>
public sealed record SearchReleaseListResponse(
    IReadOnlyList<SearchReleaseDto> Items, int TotalCount, int Page, int PageSize, int OtherWorksCount);
