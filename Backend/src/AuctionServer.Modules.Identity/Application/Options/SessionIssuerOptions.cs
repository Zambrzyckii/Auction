namespace AuctionServer.Modules.Identity.Application.Options;

public sealed record SessionIssuerOptions(
    bool Enabled,
    string TokenAddress,
    string RevocationAddress,
    string ClientId,
    string ClientSecret);
