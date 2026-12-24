using System.Text.Json.Serialization;

namespace AuctionServer.Modules.Identity.Infrastructure.UserDirectory.Request;

public sealed class KeycloakServiceToken
{
    [JsonPropertyName("access_token")]
    public string AccessToken { get; init; } = string.Empty;
}
