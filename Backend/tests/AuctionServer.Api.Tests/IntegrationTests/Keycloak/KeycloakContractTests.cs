using System.IdentityModel.Tokens.Jwt;
using System.Net.Http.Json;
using System.Text.Json;

namespace AuctionServer.Api.Tests.IntegrationTests.Keycloak;

[Collection(KeycloakCollection.Name)]
public sealed class KeycloakContractTests(KeycloakFixture fixture)
{
    private const string Password = "Password1!";

    [Fact]
    public async Task DiscoveryDocument_WhenFetchedOverTheInternalAddress_ShouldKeepThePublicIssuer()
    {
        using var client = fixture.CreateClient();

        var document = await client.GetFromJsonAsync<JsonElement>(
            $"realms/{KeycloakFixture.Realm}/.well-known/openid-configuration");

        Assert.Equal(fixture.PublicIssuer, document.GetProperty("issuer").GetString());
        Assert.StartsWith(fixture.BaseAddress.ToString(), document.GetProperty("jwks_uri").GetString());
    }

    [Fact]
    public async Task PasswordGrant_WhenUserIsABot_ShouldIssueTheGameClaims()
    {
        var publicUserId = Guid.NewGuid();
        var email = $"bot-{publicUserId:N}@bots.test";
        await fixture.CreateUserAsync(publicUserId, email, "Bot", new { type = "password", value = Password, temporary = false });

        var response = await fixture.RequestBotTokenAsync(email, Password);

        var token = new JwtSecurityTokenHandler().ReadJwtToken(response.GetProperty("access_token").GetString()!);
        Assert.Equal(fixture.PublicIssuer, token.Issuer);
        Assert.Equal("AuctionServer.Client", Assert.Single(token.Audiences));
        Assert.Equal(publicUserId.ToString(), Claim(token, "nameid"));
        Assert.Equal(email, Claim(token, "unique_name"));
        Assert.Equal("Bot", Claim(token, "role"));
        Assert.NotEqual(publicUserId.ToString(), token.Subject);
        Assert.Equal(token.IssuedAt.AddHours(24), token.ValidTo, TimeSpan.FromSeconds(5));
        Assert.False(response.TryGetProperty("refresh_token", out _));
    }

    private static string Claim(JwtSecurityToken token, string name) => Assert.IsType<string>(token.Payload[name]);
}
