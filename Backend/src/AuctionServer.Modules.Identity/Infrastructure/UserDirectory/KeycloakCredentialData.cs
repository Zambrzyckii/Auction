namespace AuctionServer.Modules.Identity.Infrastructure.UserDirectory;

public sealed class KeycloakCredentialData
{
    public string Algorithm { get; init; } = string.Empty;
    public int HashIterations { get; init; }
}
