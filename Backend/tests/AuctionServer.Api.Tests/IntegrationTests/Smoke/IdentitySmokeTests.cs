using System.Net;

namespace AuctionServer.Api.Tests.IntegrationTests.Smoke;

[Collection(SmokeCollection.Name)]
public class IdentitySmokeTests(SmokeStageFixture stage)
{
    [Fact]
    public async Task RegisterBot_WithApiKey_ShouldCreateBot()
    {
        var bot = await stage.RegisterBotAsync();

        Assert.NotEqual(Guid.Empty, bot.UserId);
    }

    [Fact]
    public async Task ProtectedEndpoint_WhenAnonymous_ShouldReturnUnauthorized()
    {
        var response = await stage.CreateClient().GetAsync($"/api/wallets/{Guid.NewGuid()}");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }
}
