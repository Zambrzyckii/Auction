namespace AuctionServer.Modules.Identity.Infrastructure.SessionIssuer.Request;

public sealed class KeycloakTokenError
{
    public string Error { get; init; } = string.Empty;
}
