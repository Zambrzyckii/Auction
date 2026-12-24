namespace AuctionServer.Modules.Identity.Infrastructure.UserDirectory.Request;

public sealed class KeycloakCredentialData
{
    public string Algorithm { get; init; } = string.Empty;
    public int HashIterations { get; init; }
}
