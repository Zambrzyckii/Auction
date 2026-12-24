namespace AuctionServer.Modules.Identity.Infrastructure.UserDirectory.Request;

public sealed class KeycloakUser
{
    public string? Id { get; init; }
    public string Username { get; init; } = string.Empty;
    public string Email { get; init; } = string.Empty;
    public bool Enabled { get; init; }
    public KeycloakUserAttributes Attributes { get; init; } = new();
    public string[] Groups { get; init; } = [];
    public KeycloakCredential[] Credentials { get; init; } = [];
}
