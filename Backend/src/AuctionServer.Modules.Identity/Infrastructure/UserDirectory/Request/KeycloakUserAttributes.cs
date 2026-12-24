using System.Text.Json.Serialization;

namespace AuctionServer.Modules.Identity.Infrastructure.UserDirectory.Request;

public sealed class KeycloakUserAttributes
{
    public const string PublicUserIdName = "publicUserId";

    [JsonPropertyName(PublicUserIdName)]
    public string[] PublicUserId { get; init; } = [];
}
