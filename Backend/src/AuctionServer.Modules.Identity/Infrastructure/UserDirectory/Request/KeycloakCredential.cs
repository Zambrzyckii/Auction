namespace AuctionServer.Modules.Identity.Infrastructure.UserDirectory.Request;

public sealed class KeycloakCredential
{
    public string Type { get; init; } = string.Empty;
    public string? Value { get; init; }
    public bool Temporary { get; init; }
    public string? SecretData { get; init; }
    public string? CredentialData { get; init; }
}
