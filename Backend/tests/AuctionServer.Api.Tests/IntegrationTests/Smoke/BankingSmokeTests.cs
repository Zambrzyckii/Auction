using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace AuctionServer.Api.Tests.IntegrationTests.Smoke;

[Collection(SmokeCollection.Name)]
public class BankingSmokeTests(SmokeStageFixture stage)
{
    [Fact]
    public async Task GetOffers_ShouldReturnConfiguredLoanOffers()
    {
        var player = await stage.RegisterPlayerAsync();

        var offers = await SmokeStageFixture.PollAsync(player.Client, "/api/bank/offers", _ => true);

        Assert.Equal(3, offers.GetArrayLength());
        Assert.Contains(offers.EnumerateArray(), offer => offer.GetProperty("name").GetString() == "Standard");
    }

    [Fact]
    public async Task CreateLoan_WhenTurnoverMeetsTheOffer_ShouldBecomeActive()
    {
        var bot = await stage.RegisterBotAsync();
        await SmokeStageFixture.PollAsync(bot.Client, $"/api/wallets/{bot.UserId}", _ => true);
        var funded = await bot.Client.PostAsJsonAsync("/api/wallets/funds", new { Amount = 2000m });
        Assert.Equal(HttpStatusCode.OK, funded.StatusCode);

        var response = await bot.Client.PostAsJsonAsync("/api/bank/loans", new { OfferName = "Standard" });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var loanId = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("publicLoanId").GetGuid();
        var loans = await SmokeStageFixture.PollAsync(bot.Client, "/api/bank/loans",
            json => json.EnumerateArray().Any(loan => loan.GetProperty("status").GetString() != "PendingApproval"));
        var loan = Assert.Single(loans.EnumerateArray());
        Assert.Equal(loanId, loan.GetProperty("publicLoanId").GetGuid());
        Assert.Equal("Active", loan.GetProperty("status").GetString());
        Assert.Equal(1000m, loan.GetProperty("principal").GetDecimal());
    }
}
