namespace AuctionServer.Api.Tests.IntegrationTests.Smoke;

[Collection(SmokeCollection.Name)]
public class WarehousesSmokeTests(SmokeStageFixture stage)
{
    private static readonly string[] ConfiguredTiers = ["Small", "Medium", "Large"];

    [Fact]
    public async Task GetWarehouses_AfterKeeperStocksThePool_ShouldListOpenWarehouses()
    {
        var player = await stage.RegisterPlayerAsync();

        var warehouses = await SmokeStageFixture.PollAsync(player.Client, "/api/warehouses?limit=10",
            json => json.GetArrayLength() > 0);

        Assert.All(warehouses.EnumerateArray(), warehouse =>
        {
            Assert.Contains(warehouse.GetProperty("tier").GetString(), ConfiguredTiers);
            Assert.Equal(5, warehouse.GetProperty("maxPlayers").GetInt32());
            Assert.True(warehouse.GetProperty("itemCount").GetInt32() > 0);
        });
    }

    [Fact]
    public async Task GetMyWarehouses_WhenPlayerJoinedNone_ShouldReturnEmptyList()
    {
        var player = await stage.RegisterPlayerAsync();

        var mine = await SmokeStageFixture.PollAsync(player.Client, "/api/warehouses/mine", _ => true);

        Assert.Equal(0, mine.GetArrayLength());
    }
}
