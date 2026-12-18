using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace AuctionServer.Api.Tests.IntegrationTests.Smoke;

[Collection(SmokeCollection.Name)]
public class PawnshopSmokeTests(SmokeStageFixture stage)
{
    [Fact]
    public async Task GetPawnshop_WhenPlayerOwnsNone_ShouldReturnNotFound()
    {
        var player = await stage.RegisterPlayerAsync();

        var response = await player.Client.GetAsync("/api/pawnshop");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Pawnshop was not found", body.GetProperty("error").GetString());
    }

    [Fact]
    public async Task OpenPawnshop_WhenTurnoverMeetsThreshold_ShouldBecomeActive()
    {
        var bot = await stage.RegisterBotAsync();
        await SmokeStageFixture.PollAsync(bot.Client, $"/api/wallets/{bot.UserId}", _ => true);
        var funded = await bot.Client.PostAsJsonAsync("/api/wallets/funds", new { Amount = 1_000_000m });
        Assert.Equal(HttpStatusCode.OK, funded.StatusCode);

        var response = await bot.Client.PostAsync("/api/pawnshop", null);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var pawnshopId = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("publicPawnshopId").GetGuid();
        var pawnshop = await SmokeStageFixture.PollAsync(bot.Client, "/api/pawnshop",
            json => json.GetProperty("status").GetString() != "PendingPayment");
        Assert.Equal(pawnshopId, pawnshop.GetProperty("publicPawnshopId").GetGuid());
        Assert.Equal("Active", pawnshop.GetProperty("status").GetString());
    }
}
