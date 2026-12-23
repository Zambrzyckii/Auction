namespace AuctionServer.Modules.Identity.Infrastructure.UserDirectory;

public sealed class UserDirectoryOptions
{
    public bool Enabled { get; init; }
    public string AdminAddress { get; init; } = string.Empty;
    public string TokenAddress { get; init; } = string.Empty;
    public string ClientId { get; init; } = string.Empty;
    public string ClientSecret { get; init; } = string.Empty;
}
