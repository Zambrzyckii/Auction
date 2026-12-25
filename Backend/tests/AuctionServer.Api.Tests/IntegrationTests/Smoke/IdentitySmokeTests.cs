using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace AuctionServer.Api.Tests.IntegrationTests.Smoke;

[Collection(SmokeCollection.Name)]
public class IdentitySmokeTests(SmokeStageFixture stage)
{
    [Fact]
    public async Task Login_WhenPlayerIsRegistered_ShouldReturnJwtAndRefreshToken()
    {
        var registered = await stage.RegisterPlayerAsync();

        var player = await stage.LoginAsync(registered.Email, registered.Username);

        Assert.Equal(registered.UserId, player.UserId);
        Assert.False(string.IsNullOrEmpty(player.RefreshToken));
    }

    [Fact]
    public async Task Refresh_WithIssuedRefreshToken_ShouldRotateTheSession()
    {
        var registered = await stage.RegisterPlayerAsync();
        var player = await stage.LoginAsync(registered.Email, registered.Username);

        var response = await stage.CreateClient().PostAsJsonAsync("/api/users/refresh", new { player.RefreshToken });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var session = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.False(string.IsNullOrEmpty(session.GetProperty("token").GetString()));
        Assert.NotEqual(player.RefreshToken, session.GetProperty("refreshToken").GetString());
    }

    [Fact]
    public async Task RegisterBot_WithApiKey_ShouldCreateBotWithoutRefreshToken()
    {
        var registered = await stage.RegisterBotAsync();

        var bot = await stage.LoginAsync(registered.Email, registered.Username);

        Assert.Equal(registered.UserId, bot.UserId);
        Assert.Null(bot.RefreshToken);
    }

    [Fact]
    public async Task ProtectedEndpoint_WhenAnonymous_ShouldReturnUnauthorized()
    {
        var response = await stage.CreateClient().GetAsync($"/api/wallets/{Guid.NewGuid()}");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }
}
