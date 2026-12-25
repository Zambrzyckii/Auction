using System.IdentityModel.Tokens.Jwt;
using System.Net;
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

        var token = AccessToken(response);
        Assert.Equal(fixture.PublicIssuer, token.Issuer);
        Assert.Equal("AuctionServer.Client", Assert.Single(token.Audiences));
        Assert.Equal(publicUserId.ToString(), Claim(token, "nameid"));
        Assert.Equal(email, Claim(token, "unique_name"));
        Assert.Equal("Bot", Claim(token, "role"));
        Assert.NotEqual(publicUserId.ToString(), token.Subject);
        Assert.Equal(token.IssuedAt.AddHours(24), token.ValidTo, TimeSpan.FromSeconds(5));
        Assert.False(response.TryGetProperty("refresh_token", out _));
    }

    [Fact]
    public async Task PasswordGrant_WhenPasswordWasImportedAsBcryptHash_ShouldAcceptTheOldPassword()
    {
        var publicUserId = Guid.NewGuid();
        var email = $"bot-{publicUserId:N}@bots.test";
        var hash = BCrypt.Net.BCrypt.HashPassword(Password);
        await fixture.CreateUserAsync(publicUserId, email, "Bot", new
        {
            type = "password",
            secretData = JsonSerializer.Serialize(new { value = hash }),
            credentialData = JsonSerializer.Serialize(new { hashIterations = int.Parse(hash.Split('$')[2]), algorithm = "bcrypt" })
        });

        var first = await fixture.RequestBotTokenAsync(email, Password);
        var second = await fixture.RequestBotTokenAsync(email, Password);

        Assert.Equal(publicUserId.ToString(), Claim(AccessToken(first), "nameid"));
        Assert.Equal(publicUserId.ToString(), Claim(AccessToken(second), "nameid"));
    }

    [Theory]
    [InlineData("admin-cli")]
    [InlineData("account")]
    [InlineData("account-console")]
    [InlineData("security-admin-console")]
    [InlineData("game-spa")]
    [InlineData("game-login")]
    public async Task PasswordGrant_WhenClientHasNoSecret_ShouldBeRejected(string clientId)
    {
        var publicUserId = Guid.NewGuid();
        var email = $"player-{publicUserId:N}@players.test";
        await fixture.CreateUserAsync(publicUserId, email, "User", new { type = "password", value = Password, temporary = false });

        var response = await fixture.RequestPublicPasswordGrantAsync(clientId, email, Password);

        Assert.Contains(response.StatusCode, new[] { HttpStatusCode.BadRequest, HttpStatusCode.Unauthorized });
        Assert.False((await response.Content.ReadFromJsonAsync<JsonElement>()).TryGetProperty("access_token", out _));
    }

    [Fact]
    public async Task PasswordGrant_WhenClientIsGameLogin_ShouldIssueTheGameClaims()
    {
        var publicUserId = Guid.NewGuid();
        var email = $"player-{publicUserId:N}@players.test";
        await fixture.CreateUserAsync(publicUserId, email, "User", new { type = "password", value = Password, temporary = false });

        var response = await fixture.RequestLoginTokenAsync(email, Password);

        var token = AccessToken(response);
        Assert.Equal(fixture.PublicIssuer, token.Issuer);
        Assert.Equal("AuctionServer.Client", Assert.Single(token.Audiences));
        Assert.Equal(publicUserId.ToString(), Claim(token, "nameid"));
        Assert.Equal(email, Claim(token, "unique_name"));
        Assert.Equal("User", Claim(token, "role"));
        Assert.Equal(token.IssuedAt.AddMinutes(15), token.ValidTo, TimeSpan.FromSeconds(5));
    }

    [Fact]
    public async Task PasswordGrant_WhenClientIsGameLogin_ShouldIssueARefreshTokenThatFitsTheValidators()
    {
        var publicUserId = Guid.NewGuid();
        var email = $"player-{publicUserId:N}@players.test";
        await fixture.CreateUserAsync(publicUserId, email, "User", new { type = "password", value = Password, temporary = false });

        var response = await fixture.RequestLoginTokenAsync(email, Password);

        Assert.InRange(response.GetProperty("refresh_token").GetString()!.Length, 1, 4096);
    }

    [Fact]
    public async Task AuthorizationCode_WhenUserIsAPlayer_ShouldIssueTheGameClaims()
    {
        var publicUserId = Guid.NewGuid();
        var email = $"player-{publicUserId:N}@players.test";
        await fixture.CreateUserAsync(publicUserId, email, "User", new { type = "password", value = Password, temporary = false });

        var response = await fixture.RequestPlayerTokenAsync(email, Password);

        var token = AccessToken(response);
        Assert.Equal(fixture.PublicIssuer, token.Issuer);
        Assert.Equal("AuctionServer.Client", Assert.Single(token.Audiences));
        Assert.Equal(publicUserId.ToString(), Claim(token, "nameid"));
        Assert.Equal(email, Claim(token, "unique_name"));
        Assert.Equal("User", Claim(token, "role"));
        Assert.Equal(token.IssuedAt.AddMinutes(15), token.ValidTo, TimeSpan.FromSeconds(5));
        Assert.True(response.TryGetProperty("refresh_token", out _));
    }

    [Fact]
    public async Task RefreshToken_WhenUsedASecondTime_ShouldBeRejected()
    {
        var publicUserId = Guid.NewGuid();
        var email = $"player-{publicUserId:N}@players.test";
        await fixture.CreateUserAsync(publicUserId, email, "User", new { type = "password", value = Password, temporary = false });
        var login = await fixture.RequestPlayerTokenAsync(email, Password);
        var refreshToken = login.GetProperty("refresh_token").GetString()!;

        var rotated = await fixture.RefreshPlayerTokenAsync(refreshToken);
        var replayed = await fixture.RefreshPlayerTokenAsync(refreshToken);

        Assert.Equal(HttpStatusCode.OK, rotated.StatusCode);
        Assert.NotEqual(refreshToken, (await rotated.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("refresh_token").GetString());
        Assert.Equal(HttpStatusCode.BadRequest, replayed.StatusCode);
        Assert.Equal("invalid_grant", (await replayed.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString());
    }

    [Fact]
    public void Startup_WhenRealmIsImported_ShouldFitTheComposeStartPeriod()
    {
        Assert.InRange(fixture.StartupTime, TimeSpan.Zero, fixture.HealthStartPeriod);
    }

    private static JwtSecurityToken AccessToken(JsonElement response) =>
        new JwtSecurityTokenHandler().ReadJwtToken(response.GetProperty("access_token").GetString()!);

    private static string Claim(JwtSecurityToken token, string name) => Assert.IsType<string>(token.Payload[name]);
}
