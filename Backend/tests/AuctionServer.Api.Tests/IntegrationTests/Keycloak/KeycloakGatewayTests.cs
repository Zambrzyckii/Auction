using System.IdentityModel.Tokens.Jwt;
using System.Net;

namespace AuctionServer.Api.Tests.IntegrationTests.Keycloak;

[Collection(KeycloakCollection.Name)]
public sealed class KeycloakGatewayTests(KeycloakFixture fixture)
{
    private const string Password = "Password1!";

    [Fact]
    public async Task PasswordGrant_WhenRequestsGoThroughTheGateway_ShouldIssueTokensOfThePublicIssuer()
    {
        var publicUserId = Guid.NewGuid();
        var email = $"player-{publicUserId:N}@players.test";
        await fixture.CreateUserAsync(publicUserId, email, "User", new { type = "password", value = Password, temporary = false });

        var response = await fixture.RequestPlayerTokenAsync(email, Password, fixture.GatewayAddress);

        var token = new JwtSecurityTokenHandler().ReadJwtToken(response.GetProperty("access_token").GetString()!);
        Assert.Equal(fixture.PublicIssuer, token.Issuer);
        Assert.True(response.TryGetProperty("refresh_token", out _));
    }

    [Fact]
    public async Task DiscoveryDocument_WhenRequestedThroughTheGateway_ShouldNotBeRouted()
    {
        using var client = new HttpClient { BaseAddress = fixture.GatewayAddress };

        var response = await client.GetAsync($"realms/{KeycloakFixture.Realm}/.well-known/openid-configuration");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }
}
