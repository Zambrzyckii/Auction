using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace AuctionServer.Api.Tests.IntegrationTests.Smoke;

[Collection(SmokeCollection.Name)]
public class AuctionsSmokeTests(SmokeStageFixture stage)
{
    [Fact]
    public async Task CreateAuction_WithStarterItem_ShouldActivateAndAppearInTheList()
    {
        var seller = await stage.RegisterPlayerAsync();

        var (auctionId, itemName) = await CreateActiveAuctionAsync(seller);

        var auction = await SmokeStageFixture.PollAsync(seller.Client, $"/api/auctions/{auctionId}", _ => true);
        Assert.Equal(itemName, auction.GetProperty("itemName").GetString());
        Assert.Equal(seller.UserId, auction.GetProperty("sellerUserId").GetGuid());
        var list = await SmokeStageFixture.PollAsync(stage.CreateClient(), "/api/auctions?limit=100",
            json => json.EnumerateArray().Any(a => a.GetProperty("publicAuctionId").GetGuid() == auctionId));
        Assert.Contains(list.EnumerateArray(), a => a.GetProperty("status").GetString() == "Active");
    }

    [Fact]
    public async Task PlaceBid_OnActiveAuction_ShouldMakeBidderTheLeader()
    {
        var seller = await stage.RegisterPlayerAsync();
        var bidder = await stage.RegisterPlayerAsync();
        var (auctionId, _) = await CreateActiveAuctionAsync(seller);
        await SmokeStageFixture.PollAsync(bidder.Client, $"/api/wallets/{bidder.UserId}", _ => true);

        var response = await bidder.Client.PostAsJsonAsync($"/api/auctions/{auctionId}/bid", new { Amount = 50m });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var auction = await SmokeStageFixture.PollAsync(bidder.Client, $"/api/auctions/{auctionId}",
            json => json.GetProperty("currentWinningUserId").ValueKind == JsonValueKind.String);
        Assert.Equal(bidder.UserId, auction.GetProperty("currentWinningUserId").GetGuid());
        Assert.Equal(50m, auction.GetProperty("currentPrice").GetDecimal());
    }

    private static async Task<(Guid AuctionId, string ItemName)> CreateActiveAuctionAsync(SmokePlayer seller)
    {
        var items = await SmokeStageFixture.PollAsync(seller.Client, "/api/inventory", json => json.GetArrayLength() > 0);
        var item = items[0];

        var response = await seller.Client.PostAsJsonAsync("/api/auctions", new
        {
            ItemId = item.GetProperty("publicItemId").GetGuid(),
            StartingPrice = 10m,
            EndsOn = DateTimeOffset.UtcNow.AddMinutes(10)
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var auctionId = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("publicAuctionId").GetGuid();
        await SmokeStageFixture.PollAsync(seller.Client, $"/api/auctions/{auctionId}",
            json => json.GetProperty("status").GetString() == "Active");
        return (auctionId, item.GetProperty("name").GetString()!);
    }
}
