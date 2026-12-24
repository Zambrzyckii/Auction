namespace AuctionServer.Modules.Identity.Application.Options;

public sealed record UserDirectoryOptions(
    bool Enabled,
    string AdminAddress,
    string TokenAddress,
    string ClientId,
    string ClientSecret);
