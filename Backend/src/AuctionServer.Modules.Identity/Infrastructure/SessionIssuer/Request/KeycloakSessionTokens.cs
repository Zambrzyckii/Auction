using System.Text.Json.Serialization;

namespace AuctionServer.Modules.Identity.Infrastructure.SessionIssuer.Request;

public sealed class KeycloakSessionTokens
{
    [JsonPropertyName("access_token")]
    public string AccessToken { get; init; } = string.Empty;

    [JsonPropertyName("refresh_token")]
    public string? RefreshToken { get; init; }
}
