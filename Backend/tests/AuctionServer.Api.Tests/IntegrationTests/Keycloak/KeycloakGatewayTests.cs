using System.Net.Http.Json;
using System.Text.Json;

namespace AuctionServer.Api.Tests.IntegrationTests.Keycloak;

[Collection(KeycloakCollection.Name)]
public sealed class KeycloakGatewayTests(KeycloakFixture fixture)
{
    private const string Password = "Password1!";

    [Fact]
    public async Task AuthorizationCode_WhenRequestsGoThroughTheGateway_ShouldIssueTokens()
    {
        var publicUserId = Guid.NewGuid();
        var email = $"player-{publicUserId:N}@players.test";
        await fixture.CreateUserAsync(publicUserId, email, "User", new { type = "password", value = Password, temporary = false });

        var response = await fixture.RequestPlayerTokenAsync(email, Password, fixture.GatewayAddress);

        Assert.True(response.TryGetProperty("access_token", out _));
        Assert.True(response.TryGetProperty("refresh_token", out _));
    }

    [Fact]
    public async Task DiscoveryDocument_WhenFetchedThroughTheGateway_ShouldKeepTheGatewayPort()
    {
        using var client = new HttpClient { BaseAddress = fixture.GatewayAddress };

        var document = await client.GetFromJsonAsync<JsonElement>(
            $"realms/{KeycloakFixture.Realm}/.well-known/openid-configuration");

        Assert.Equal(fixture.PublicIssuer, document.GetProperty("issuer").GetString());
        Assert.StartsWith(fixture.GatewayAddress.ToString(), document.GetProperty("token_endpoint").GetString());
    }
}
