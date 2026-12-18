using System.Net;
using System.Net.Http.Json;

namespace AuctionServer.Api.Tests.IntegrationTests.Smoke;

[Collection(SmokeCollection.Name)]
public class CasinoSmokeTests(SmokeStageFixture stage)
{
    [Fact]
    public async Task GetCasino_WhenPlayerBoughtNoChips_ShouldReturnZeroBalanceAndTableLimits()
    {
        var player = await stage.RegisterPlayerAsync();

        var casino = await SmokeStageFixture.PollAsync(player.Client, "/api/casino", _ => true);

        Assert.Equal(0m, casino.GetProperty("balance").GetDecimal());
        Assert.Equal(20, casino.GetProperty("roulette").GetProperty("maxBetsPerSpin").GetInt32());
    }

    [Fact]
    public async Task PurchaseChips_WithWalletFunds_ShouldCreditChipBalance()
    {
        var player = await stage.RegisterPlayerAsync();
        await SmokeStageFixture.PollAsync(player.Client, $"/api/wallets/{player.UserId}", _ => true);

        var response = await player.Client.PostAsJsonAsync("/api/casino/chips/purchases", new { Amount = 100m });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var casino = await SmokeStageFixture.PollAsync(player.Client, "/api/casino",
            json => json.GetProperty("latestPurchase").GetProperty("status").GetString() != "Pending");
        Assert.Equal("Completed", casino.GetProperty("latestPurchase").GetProperty("status").GetString());
        Assert.Equal(100m, casino.GetProperty("balance").GetDecimal());
    }
}
