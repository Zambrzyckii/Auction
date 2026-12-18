using System.Net;
using System.Net.Http.Json;

namespace AuctionServer.Api.Tests.IntegrationTests.Smoke;

[Collection(SmokeCollection.Name)]
public class WalletsSmokeTests(SmokeStageFixture stage)
{
    [Fact]
    public async Task GetWallet_AfterRegistration_ShouldReturnStartingFunds()
    {
        var player = await stage.RegisterPlayerAsync();

        var wallet = await SmokeStageFixture.PollAsync(player.Client, $"/api/wallets/{player.UserId}", _ => true);

        Assert.Equal(300m, wallet.GetProperty("availableFunds").GetDecimal());
        Assert.Equal(0m, wallet.GetProperty("lifetimeTurnover").GetDecimal());
    }

    [Fact]
    public async Task AddFunds_WhenCallerIsBot_ShouldCreditTurnover()
    {
        var bot = await stage.RegisterBotAsync();
        await SmokeStageFixture.PollAsync(bot.Client, $"/api/wallets/{bot.UserId}", _ => true);

        var response = await bot.Client.PostAsJsonAsync("/api/wallets/funds", new { Amount = 200m });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var wallet = await SmokeStageFixture.PollAsync(bot.Client, $"/api/wallets/{bot.UserId}", _ => true);
        Assert.Equal(200m, wallet.GetProperty("lifetimeTurnover").GetDecimal());
    }
}
