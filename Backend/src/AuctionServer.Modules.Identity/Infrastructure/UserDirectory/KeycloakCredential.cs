namespace AuctionServer.Modules.Identity.Infrastructure.UserDirectory;

public sealed class KeycloakCredential
{
    public string Type { get; init; } = string.Empty;
    public string Value { get; init; } = string.Empty;
    public bool Temporary { get; init; }
}
